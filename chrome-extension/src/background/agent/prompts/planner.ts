/* eslint-disable @typescript-eslint/no-unused-vars */
import { BasePrompt } from './base';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { AgentContext } from '@src/background/agent/types';
import { plannerSystemPromptTemplate } from './templates/planner';

export class PlannerPrompt extends BasePrompt {
  private runtimeContextStr: string | null = null;

  /**
   * Inject the serialised runtime context (guard rails, skills, available APIs)
   * that was loaded at bootstrap. The context is prepended to every system
   * message so the Planner is always scope-aware.
   */
  setRuntimeContext(contextStr: string): void {
    this.runtimeContextStr = contextStr;
  }

  getSystemMessage(): SystemMessage {
    const content = this.runtimeContextStr
      ? `${this.runtimeContextStr}\n\n---\n\n${plannerSystemPromptTemplate}`
      : plannerSystemPromptTemplate;
    return new SystemMessage(content);
  }

  async getUserMessage(context: AgentContext): Promise<HumanMessage> {
    return new HumanMessage('');
  }
}
