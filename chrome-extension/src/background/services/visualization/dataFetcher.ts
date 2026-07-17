import { visualizationApiStore } from '@extension/storage';
import type { VisualizationFieldSchema } from '@extension/storage';
import { ApiClient } from '../api/client';
import { normalizeTabularData } from './normalizer';
import { resolveEndpointPath } from '../cocoEntityResolver';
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

  const client = new ApiClient({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey || undefined,
    timeoutMs: config.timeoutMs,
  });

  // Use the Planner-selected endpoint when provided; fall back to configured default.
  const rawPath = apiEndpoint?.trim() || config.dataPath;

  // Entity resolution: if the path contains a brand name where a UUID is expected
  // (e.g. /api/v1/brand-funnel/Paxlovid/summary), substitute the correct brand_id.
  const resolvedPath = config.apiKey
    ? await resolveEndpointPath(rawPath, config.baseUrl, config.apiKey)
    : rawPath;

  try {
    const raw = await client.callJson<unknown>({
      path: resolvedPath,
      method: 'GET',
      // Do NOT send internal NanoBrowser params (q, requirements) to external REST APIs.
      // The CoCo and other third-party APIs do not accept these and may reject the request.
    });

    // Normalize supported API shapes into records + schema for renderer
    const normalized = normalizeTabularData(raw);
    return { data: normalized.records, schema: normalized.schema, warnings: normalized.warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Failed to fetch visualization data:', message);
    return { data: [], schema: [], warnings: [`Failed to fetch visualization data: ${message}`] };
  }
}
