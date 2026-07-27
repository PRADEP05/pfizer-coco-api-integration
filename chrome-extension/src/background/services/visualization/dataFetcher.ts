import { visualizationApiStore } from '@extension/storage';
import type { VisualizationFieldSchema } from '@extension/storage';
import { ApiClient } from '../api/client';
import { normalizeTabularData } from './normalizer';
import { resolveEndpointPath } from '../cocoEntityResolver';
import { assertAllowedEndpoint, httpStatusToUserMessage } from '../cocoApiGuard';
import { createLogger } from '@src/background/log';

const logger = createLogger('VisualizationDataFetcher');

export interface VisualizationDataResult {
  data: Record<string, unknown>[];
  schema: VisualizationFieldSchema[];
  warnings: string[];
}

/**
 * Fetch the data required to render a visualization from the configured backend API.
 *
 * Security model:
 * - Endpoint and API key are read from local extension storage (never hardcoded).
 * - The call runs only in the background worker, so secrets never reach page context.
 * - Auth is sent as a Bearer token in the Authorization header.
 *
 * The API can return JSON records directly, wrapped JSON records, or tabular
 * data. We normalize all supported shapes into records + inferred schema.
 *
 * @param query - The original user query
 * @param dataRequirements - The data requirement description produced by the agent
 */
export async function fetchVisualizationData(
  query: string,
  dataRequirements: string,
  apiEndpoint?: string,
): Promise<VisualizationDataResult> {
  const config = await visualizationApiStore.getConfig();

  // Skip only when no URL is configured. The enabled toggle is advisory — if a
  // URL is set the fetcher proceeds regardless, so the user doesn't need to
  // manually flip a toggle every time.
  if (!config.baseUrl.trim()) {
    return { data: [], schema: [], warnings: ['Visualization API base URL is not configured. Set it in Options → Visualization Data API.'] };
  }

  // JWT guard: require a token before attempting any CoCo API call.
  if (!config.apiKey?.trim()) {
    return {
      data: [],
      schema: [],
      warnings: [
        'Missing CoCo API token. Please configure it in Options → Models tab → Visualization Data API → API Key.',
      ],
    };
  }

  // Use the Planner-selected endpoint when provided; fall back to configured default.
  const rawPath = apiEndpoint?.trim() || config.dataPath;

  // Endpoint allowlist guard: block hallucinated paths and wrong-domain full URLs
  // before any network call is made.
  try {
    assertAllowedEndpoint(rawPath);
  } catch (guardError) {
    const msg = guardError instanceof Error ? guardError.message : String(guardError);
    logger.error('Guardrail blocked endpoint:', msg);
    return { data: [], schema: [], warnings: [msg] };
  }

  const client = new ApiClient({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: config.timeoutMs,
  });

  // Entity resolution: substitute brand names with UUIDs for brand-ID endpoints.
  const resolvedPath = await resolveEndpointPath(rawPath, config.baseUrl, config.apiKey);

  try {
    const raw = await client.callJson<unknown>({
      path: resolvedPath,
      method: 'GET',
      // Do NOT send internal NanoBrowser params to external REST APIs.
    });

    const normalized = normalizeTabularData(raw);
    return { data: normalized.records, schema: normalized.schema, warnings: normalized.warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Failed to fetch visualization data:', message);

    // Map HTTP status codes to user-friendly guardrail messages.
    const statusMatch = message.match(/\((\d{3})\)/);
    const httpStatus = statusMatch ? parseInt(statusMatch[1], 10) : 0;
    const userMessage = httpStatus >= 400
      ? httpStatusToUserMessage(httpStatus, resolvedPath)
      : `Failed to fetch data: ${message}`;

    return { data: [], schema: [], warnings: [userMessage] };
  }
}
