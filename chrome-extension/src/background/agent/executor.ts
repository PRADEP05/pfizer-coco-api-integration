import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { type ActionResult, AgentContext, type AgentOptions, type AgentOutput } from './types';
import { t } from '@extension/i18n';
import { NavigatorAgent, NavigatorActionRegistry } from './agents/navigator';
import { PlannerAgent, type PlannerOutput } from './agents/planner';
import { inferVisualizationTypeFromQuery } from './agents/visualization';
import { NavigatorPrompt } from './prompts/navigator';
import { PlannerPrompt } from './prompts/planner';
import type { VisualizationPayload, VisualizationType, GeneralSettingsConfig } from '@extension/storage';
import { fetchVisualizationData, fetchMultipleVisualizationData } from '../services/visualization/dataFetcher';
import { computeTextAnswer } from '../services/visualization/textAnswer';
import { createLogger } from '@src/background/log';
import MessageManager from './messages/service';
import type BrowserContext from '../browser/context';
import { ActionBuilder } from './actions/builder';
import { EventManager } from './event/manager';
import { Actors, type EventCallback, EventType, ExecutionState } from './event/types';
import {
  ChatModelAuthError,
  ChatModelBadRequestError,
  ChatModelForbiddenError,
  ExtensionConflictError,
  RequestCancelledError,
  MaxStepsReachedError,
  MaxFailuresReachedError,
} from './agents/errors';
import { URLNotAllowedError } from '../browser/views';
import { chatHistoryStore } from '@extension/storage/lib/chat';
import type { AgentStepHistory } from './history';
import { analytics } from '../services/analytics';

const logger = createLogger('Executor');

/**
 * Format raw API records into a readable plain-text summary for the chat.
 * Shown when the Planner requests API data for a text answer (no chart).
 */
function formatDataSummary(data: Record<string, unknown>[]): string {
  const MAX_ROWS = 20;
  const records = data.slice(0, MAX_ROWS);
  if (!records.length) return '';

  const keys = Object.keys(records[0]);
  const lines: string[] = [];

  for (const record of records) {
    const parts = keys.map(k => `${k}: ${String(record[k] ?? '')}`);
    lines.push(parts.join('  |  '));
  }

  const header =
    data.length > MAX_ROWS
      ? `Data from API (showing ${MAX_ROWS} of ${data.length} records):`
      : `Data from API (${data.length} record${data.length !== 1 ? 's' : ''}):`;

  return `${header}\n${lines.join('\n')}`;
}

export interface ExecutorExtraArgs {
  plannerLLM?: BaseChatModel;
  extractorLLM?: BaseChatModel;
  agentOptions?: Partial<AgentOptions>;
  generalSettings?: GeneralSettingsConfig;
  /** Serialised runtime context string (guard rails + skills + APIs) loaded at bootstrap. */
  runtimeContext?: string;
}

export class Executor {
  private readonly navigator: NavigatorAgent;
  private readonly planner: PlannerAgent;
  private readonly context: AgentContext;
  private readonly plannerPrompt: PlannerPrompt;
  private readonly navigatorPrompt: NavigatorPrompt;
  private readonly generalSettings: GeneralSettingsConfig | undefined;
  private onVisualizationPayload?: (payload: VisualizationPayload) => void;
  private tasks: string[] = [];
  constructor(
    task: string,
    taskId: string,
    browserContext: BrowserContext,
    navigatorLLM: BaseChatModel,
    extraArgs?: Partial<ExecutorExtraArgs>,
  ) {
    const messageManager = new MessageManager();

    const plannerLLM = extraArgs?.plannerLLM ?? navigatorLLM;
    const extractorLLM = extraArgs?.extractorLLM ?? navigatorLLM;
    const eventManager = new EventManager();
    const context = new AgentContext(
      taskId,
      browserContext,
      messageManager,
      eventManager,
      extraArgs?.agentOptions ?? {},
    );

    this.generalSettings = extraArgs?.generalSettings;
    this.tasks.push(task);
    this.navigatorPrompt = new NavigatorPrompt(context.options.maxActionsPerStep);
    this.plannerPrompt = new PlannerPrompt();
    if (extraArgs?.runtimeContext) {
      this.plannerPrompt.setRuntimeContext(extraArgs.runtimeContext);
    }

    const actionBuilder = new ActionBuilder(context, extractorLLM);
    const navigatorActionRegistry = new NavigatorActionRegistry(actionBuilder.buildDefaultActions());

    // Initialize agents with their respective prompts
    this.navigator = new NavigatorAgent(navigatorActionRegistry, {
      chatLLM: navigatorLLM,
      context: context,
      prompt: this.navigatorPrompt,
    });

    this.planner = new PlannerAgent({
      chatLLM: plannerLLM,
      context: context,
      prompt: this.plannerPrompt,
    });

    this.context = context;
    // Initialize message history
    this.context.messageManager.initTaskMessages(this.navigatorPrompt.getSystemMessage(), task);
  }

  subscribeExecutionEvents(callback: EventCallback): void {
    this.context.eventManager.subscribe(EventType.EXECUTION, callback);
  }

  /**
   * Register a callback that receives the normalized visualization payload
   * (visualization type + fetched data) for delivery to the frontend renderer.
   */
  setVisualizationCallback(callback: (payload: VisualizationPayload) => void): void {
    this.onVisualizationPayload = callback;
  }

  clearExecutionEvents(): void {
    // Clear all execution event listeners
    this.context.eventManager.clearSubscribers(EventType.EXECUTION);
  }

  addFollowUpTask(task: string): void {
    // Bug fix (stale browser state): if the previous task ended at the planner step
    // (done=true), a browser-state message may still be in memory with
    // stateMessageAdded=true. If left, addStateMessageToMemory() skips capturing
    // fresh state on this follow-up, so the Planner reasons on stale tabs/page.
    // Remove the stale state message FIRST (while it is still the last message),
    // then reset the flag so fresh state is captured on the next planner run.
    if (this.context.stateMessageAdded) {
      this.context.messageManager.removeLastStateMessage();
      this.context.stateMessageAdded = false;
    }

    this.tasks.push(task);
    this.context.messageManager.addNewTask(task);

    // need to reset previous action results that are not included in memory
    this.context.actionResults = this.context.actionResults.filter(result => result.includeInMemory);
  }

  /**
   * Check if task is complete based on planner output and handle completion
   */
  private checkTaskCompletion(planOutput: AgentOutput<PlannerOutput> | null): boolean {
    if (planOutput?.result?.done) {
      logger.info('✅ Planner confirms task completion');
      if (planOutput.result.final_answer) {
        this.context.finalAnswer = planOutput.result.final_answer;
      }
      return true;
    }
    return false;
  }

  /**
   * Execute the task
   *
   * @returns {Promise<void>}
   */
  async execute(): Promise<void> {
    logger.info(`🚀 Executing task: ${this.tasks[this.tasks.length - 1]}`);
    // reset the step counter
    const context = this.context;
    context.nSteps = 0;
    const allowedMaxSteps = this.context.options.maxSteps;

    try {
      this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_START, this.context.taskId);

      // Track task start
      void analytics.trackTaskStart(this.context.taskId);

      let step = 0;
      let latestPlanOutput: AgentOutput<PlannerOutput> | null = null;
      let navigatorDone = false;
      // API-FIRST bookkeeping: try the data API before browser scraping, and
      // remember the outcome so we don't fetch twice or overwrite browser data.
      let apiFirstAttempted = false;
      let apiExhausted = false;
      let completedByApi = false;

      for (step = 0; step < allowedMaxSteps; step++) {
        context.stepInfo = {
          stepNumber: context.nSteps,
          maxSteps: context.options.maxSteps,
        };

        logger.info(`🔄 Step ${step + 1} / ${allowedMaxSteps}`);
        if (await this.shouldStop()) {
          break;
        }

        // Run planner periodically for guidance
        if (this.planner && (context.nSteps % context.options.planningInterval === 0 || navigatorDone)) {
          navigatorDone = false;
          latestPlanOutput = await this.runPlanner();

          // Check if task is complete after planner run
          if (this.checkTaskCompletion(latestPlanOutput)) {
            break;
          }

          // API-FIRST: try the external API before browser scraping.
          // If the API returns data → done, no browser needed.
          // If the API returns nothing → set apiExhausted and let the Navigator
          //   fall back to browser scraping as the secondary source.
          if (!apiFirstAttempted && latestPlanOutput?.result?.needs_api_data) {
            apiFirstAttempted = true;
            const satisfied = await this.tryApiFirst(latestPlanOutput.result);
            if (satisfied) {
              completedByApi = true;
              this.context.finalAnswer =
                this.context.finalAnswer || latestPlanOutput.result.final_answer || this.context.taskId;
              break;
            }
            // API had no usable data → fall back to browser navigation.
            // The Visualizer already emitted a user-visible warning.
            // apiExhausted = true tells the post-loop code not to re-run
            // the visualization service, so the Navigator's result is final.
            logger.warning('API returned no data — falling back to browser navigation');
            apiExhausted = true;
          }
        }

        // Execute navigator
        navigatorDone = await this.navigate();

        // If navigator indicates completion, the next periodic planner run will validate it
        if (navigatorDone) {
          logger.info('🔄 Navigator indicates completion - will be validated by next planner run');
        }
      }

      // Determine task completion status
      const isCompleted = completedByApi || latestPlanOutput?.result?.done === true;

      if (isCompleted) {
        // Only run post-task visualization if the API wasn't already used up-front.
        // If the API was tried and had no data (apiExhausted), the browser is now
        // the source of truth, so we don't overwrite its answer with an empty fetch.
        if (!completedByApi && !apiExhausted) {
          await this.runVisualizationService(latestPlanOutput?.result ?? null);
        }

        // Emit final answer if available, otherwise use task ID
        const finalMessage = this.context.finalAnswer || this.context.taskId;
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_OK, finalMessage);

        // Track task completion
        void analytics.trackTaskComplete(this.context.taskId);
      } else if (step >= allowedMaxSteps) {
        logger.error('❌ Task failed: Max steps reached');
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_FAIL, t('exec_errors_maxStepsReached'));

        // Track task failure with specific error category
        const maxStepsError = new MaxStepsReachedError(t('exec_errors_maxStepsReached'));
        const errorCategory = analytics.categorizeError(maxStepsError);
        void analytics.trackTaskFailed(this.context.taskId, errorCategory);
      } else if (this.context.stopped) {
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_CANCEL, t('exec_task_cancel'));

        // Track task cancellation
        void analytics.trackTaskCancelled(this.context.taskId);
      } else {
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_PAUSE, t('exec_task_pause'));
        // Note: We don't track pause as it's not a final state
      }
    } catch (error) {
      if (error instanceof RequestCancelledError) {
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_CANCEL, t('exec_task_cancel'));

        // Track task cancellation
        void analytics.trackTaskCancelled(this.context.taskId);
      } else {
        const errorMessage = error instanceof Error ? error.message : String(error);
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_FAIL, t('exec_task_fail', [errorMessage]));

        // Track task failure with detailed error categorization
        const errorCategory = analytics.categorizeError(error instanceof Error ? error : errorMessage);
        void analytics.trackTaskFailed(this.context.taskId, errorCategory);
      }
    } finally {
      if (import.meta.env.DEV) {
        logger.debug('Executor history', JSON.stringify(this.context.history, null, 2));
      }
      // store the history only if replay is enabled
      if (this.generalSettings?.replayHistoricalTasks) {
        const historyString = JSON.stringify(this.context.history);
        logger.info(`Executor history size: ${historyString.length}`);
        await chatHistoryStore.storeAgentStepHistory(this.context.taskId, this.tasks[0], historyString);
      } else {
        logger.info('Replay historical tasks is disabled, skipping history storage');
      }
    }
  }

  /**
   * Helper method to run planner and store its output
   */
  private async runPlanner(): Promise<AgentOutput<PlannerOutput> | null> {
    const context = this.context;
    try {
      // Add current browser state to memory
      let positionForPlan = 0;
      if (this.tasks.length > 1 || this.context.nSteps > 0) {
        await this.navigator.addStateMessageToMemory();
        positionForPlan = this.context.messageManager.length() - 1;
      } else {
        positionForPlan = this.context.messageManager.length();
      }

      // Execute planner
      const planOutput = await this.planner.execute();
      if (planOutput.result) {
        this.context.messageManager.addPlan(JSON.stringify(planOutput.result), positionForPlan);
      }
      return planOutput;
    } catch (error) {
      logger.error(`Failed to execute planner: ${error}`);
      if (
        error instanceof ChatModelAuthError ||
        error instanceof ChatModelBadRequestError ||
        error instanceof ChatModelForbiddenError ||
        error instanceof URLNotAllowedError ||
        error instanceof RequestCancelledError ||
        error instanceof ExtensionConflictError
      ) {
        throw error;
      }
      context.consecutiveFailures++;
      logger.error(`Failed to execute planner: ${error}`);
      if (context.consecutiveFailures >= context.options.maxFailures) {
        throw new MaxFailuresReachedError(t('exec_errors_maxFailuresReached'));
      }
      return null;
    }
  }

  private async navigate(): Promise<boolean> {
    const context = this.context;
    try {
      // Get and execute navigation action
      // check if the task is paused or stopped
      if (context.paused || context.stopped) {
        return false;
      }
      const navOutput = await this.navigator.execute();
      // check if the task is paused or stopped
      if (context.paused || context.stopped) {
        return false;
      }
      context.nSteps++;
      if (navOutput.error) {
        throw new Error(navOutput.error);
      }
      context.consecutiveFailures = 0;
      if (navOutput.result?.done) {
        return true;
      }
    } catch (error) {
      logger.error(`Failed to execute step: ${error}`);
      if (
        error instanceof ChatModelAuthError ||
        error instanceof ChatModelBadRequestError ||
        error instanceof ChatModelForbiddenError ||
        error instanceof URLNotAllowedError ||
        error instanceof RequestCancelledError ||
        error instanceof ExtensionConflictError
      ) {
        throw error;
      }
      context.consecutiveFailures++;
      logger.error(`Failed to execute step: ${error}`);
      if (context.consecutiveFailures >= context.options.maxFailures) {
        throw new MaxFailuresReachedError(t('exec_errors_maxFailuresReached'));
      }
    }
    return false;
  }

  /**
   * Core data/visualization handler. Fetches from the API and emits either a
   * chart payload or a computed text answer.
   *
   * @returns hadRelevantData — true when the API returned usable data. Callers
   *          use this to decide whether browser scraping fallback is needed.
   */
  private async fetchAndEmitVisualization(
    plannerResult: PlannerOutput | null,
  ): Promise<{ hadRelevantData: boolean }> {
    const query = this.tasks[this.tasks.length - 1] || '';

    let vizType = (plannerResult?.visualization_type ?? 'none') as VisualizationType;
    const vizTitle = plannerResult?.visualization_title ?? '';
    const dataRequirements = plannerResult?.api_data_requirements ?? '';
    const needsApiData = plannerResult?.needs_api_data ?? false;
    const apiEndpoint = plannerResult?.api_endpoint ?? '';
    const apiEndpoints = (plannerResult?.api_endpoints ?? []).filter(Boolean);
    const queryParams = plannerResult?.api_query_params as Record<string, string> | undefined;
    // Prefer the array (multi-source) when non-empty; fall back to singular api_endpoint for backward compat.
    const endpointsToFetch = apiEndpoints.length > 0 ? apiEndpoints : apiEndpoint ? [apiEndpoint] : [];

    // Safety-net override: if the Planner returned 'none' but the query clearly
    // implies a comparison / distribution / trend / relationship, infer the chart
    // type deterministically so implicit visual intent still produces a chart.
    if (vizType === 'none') {
      vizType = inferVisualizationTypeFromQuery(query);
    }

    // Nothing to do if neither a chart nor API data was requested
    if (vizType === 'none' && !needsApiData) {
      return { hadRelevantData: false };
    }

    this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_START, 'Fetching data from API...');

    const { data, schema, warnings } = endpointsToFetch.length > 1
      ? await fetchMultipleVisualizationData(
          query,
          dataRequirements || `Provide data relevant to: ${query}`,
          endpointsToFetch,
          queryParams,
        )
      : await fetchVisualizationData(
          query,
          dataRequirements || `Provide data relevant to: ${query}`,
          endpointsToFetch[0], // undefined when empty → uses configured default path
          queryParams,
        );

    // No usable data from the API → emit a visible message to the user
    if (data.length === 0) {
      const rawWarning = warnings.join('; ') || 'The API returned an empty response.';
      // Parse 404 "not available" into a human-friendly message
      const is404 = rawWarning.includes('404') || rawWarning.includes('not available');
      const is500 = rawWarning.includes('500');
      const userMsg = is404
        ? `The API returned no data for this request (404 Not Found). The requested information may not be available yet for this brand or endpoint. Try a different brand or endpoint.`
        : is500
        ? `The API server encountered an error (500). This endpoint may not be ready yet — try again later.`
        : `The API returned no data: ${rawWarning}`;
      logger.warning(`API returned no data: ${rawWarning}`);
      this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_FAIL, userMsg);
      return { hadRelevantData: false };
    }

    // --- Case 1: API data needed for a text answer (no chart) ---
    if (needsApiData && vizType === 'none') {
      // AI narrative response: has a top-level `summary` field → render as
      // human-readable text rather than a generic "Found N records" table.
      const firstRecord = data[0];
      if (firstRecord && typeof firstRecord.summary === 'string' && firstRecord.summary.length > 30) {
        const summaryText = String(firstRecord.summary);
        const sectionsText = typeof firstRecord.sections === 'string'
          ? `\n\n${firstRecord.sections}`
          : '';
        const brandLabel = firstRecord.brand_name ? ` — ${String(firstRecord.brand_name)}` : '';
        const output = `**CoCo AI Summary${brandLabel}**\n\n${summaryText}${sectionsText}`;
        this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_OK, output);
        this.context.finalAnswer = summaryText;
        return { hadRelevantData: true };
      }

      const { answer, rows, hasResult } = computeTextAnswer(query, data, schema);
      const rowsText = rows.length ? `\n\n${formatDataSummary(rows)}` : '';
      this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_OK, `${answer}${rowsText}`);
      // Make the computed answer the task's final answer as well
      this.context.finalAnswer = answer;
      return { hadRelevantData: hasResult };
    }

    // --- Case 2: Chart requested → build payload and emit to renderer ---
    const payload: VisualizationPayload = {
      version: '1.0.0',
      taskId: this.context.taskId,
      type: vizType,
      title: vizTitle || query,
      reason: `Planner-directed visualization: ${vizType}`,
      confidence: 1.0,
      data,
      schema,
      warnings,
    };

    this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_OK, `Visualization ready: ${payload.type}`);
    if (this.onVisualizationPayload) {
      this.onVisualizationPayload(payload);
    }

    // For analytics requests: emit a key-metrics narrative alongside the chart.
    // This surfaces the most relevant numbers in plain text so the user doesn't
    // have to read the chart alone. A richer LLM narrative requires a post-API
    // Planner re-run (future enhancement).
    if (needsApiData) {
      const { answer, hasResult } = computeTextAnswer(query, data, schema);
      if (hasResult && answer) {
        this.context.emitEvent(Actors.VISUALIZER, ExecutionState.STEP_OK, answer);
        if (!this.context.finalAnswer) {
          this.context.finalAnswer = answer;
        }
      }
    }

    return { hadRelevantData: true };
  }

  /**
   * API-FIRST attempt (before browser scraping). Called when the Planner flags a
   * data need mid-task. Returns true if the API satisfied the query (so browser
   * scraping can be skipped), false if the API had nothing (fall back to browser).
   */
  private async tryApiFirst(plannerResult: PlannerOutput | null): Promise<boolean> {
    try {
      const { hadRelevantData } = await this.fetchAndEmitVisualization(plannerResult);
      return hadRelevantData;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warning(`API-first attempt failed, will fall back to browser: ${errorMessage}`);
      return false;
    }
  }

  /**
   * Post-task visualization/data handling (fallback path when API-first was not
   * used or not applicable). Never throws — visualization is best-effort.
   */
  private async runVisualizationService(plannerResult: PlannerOutput | null): Promise<void> {
    try {
      await this.fetchAndEmitVisualization(plannerResult);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warning(`Visualization service failed but main task will continue: ${errorMessage}`);
      this.context.emitEvent(
        Actors.VISUALIZER,
        ExecutionState.STEP_FAIL,
        `Data retrieval failed: ${errorMessage}`,
      );
    }
  }

  private async shouldStop(): Promise<boolean> {
    if (this.context.stopped) {
      logger.info('Agent stopped');
      return true;
    }

    while (this.context.paused) {
      await new Promise(resolve => setTimeout(resolve, 200));
      if (this.context.stopped) {
        return true;
      }
    }

    if (this.context.consecutiveFailures >= this.context.options.maxFailures) {
      logger.error(`Stopping due to ${this.context.options.maxFailures} consecutive failures`);
      return true;
    }

    return false;
  }

  async cancel(): Promise<void> {
    this.context.stop();
  }

  async resume(): Promise<void> {
    this.context.resume();
  }

  async pause(): Promise<void> {
    this.context.pause();
  }

  async cleanup(): Promise<void> {
    try {
      await this.context.browserContext.cleanup();
    } catch (error) {
      logger.error(`Failed to cleanup browser context: ${error}`);
    }
  }

  async getCurrentTaskId(): Promise<string> {
    return this.context.taskId;
  }

  /**
   * Replays a saved history of actions with error handling and retry logic.
   *
   * @param history - The history to replay
   * @param maxRetries - Maximum number of retries per action
   * @param skipFailures - Whether to skip failed actions or stop execution
   * @param delayBetweenActions - Delay between actions in seconds
   * @returns List of action results
   */
  async replayHistory(
    sessionId: string,
    maxRetries = 3,
    skipFailures = true,
    delayBetweenActions = 2.0,
  ): Promise<ActionResult[]> {
    const results: ActionResult[] = [];
    const replayLogger = createLogger('Executor:replayHistory');

    logger.info('replay task', this.tasks[0]);

    try {
      const historyFromStorage = await chatHistoryStore.loadAgentStepHistory(sessionId);
      if (!historyFromStorage) {
        throw new Error(t('exec_replay_historyNotFound'));
      }

      const history = JSON.parse(historyFromStorage.history) as AgentStepHistory;
      if (history.history.length === 0) {
        throw new Error(t('exec_replay_historyEmpty'));
      }
      logger.debug(`🔄 Replaying history: ${JSON.stringify(history, null, 2)}`);
      this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_START, this.context.taskId);

      for (let i = 0; i < history.history.length; i++) {
        const historyItem = history.history[i];

        // Check if execution should stop
        if (this.context.stopped) {
          replayLogger.info('Replay stopped by user');
          break;
        }

        // Execute the history step with enhanced method that handles all the logic
        const stepResults = await this.navigator.executeHistoryStep(
          historyItem,
          i,
          history.history.length,
          maxRetries,
          delayBetweenActions * 1000,
          skipFailures,
        );

        results.push(...stepResults);

        // If stopped during execution, break the loop
        if (this.context.stopped) {
          break;
        }
      }

      if (this.context.stopped) {
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_CANCEL, t('exec_replay_cancel'));
      } else {
        this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_OK, t('exec_replay_ok'));
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      replayLogger.error(`Replay failed: ${errorMessage}`);
      this.context.emitEvent(Actors.SYSTEM, ExecutionState.TASK_FAIL, t('exec_replay_fail', [errorMessage]));
    }

    return results;
  }
}
