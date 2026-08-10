/**
 * CoCo API Guardrails — code-level enforcement
 *
 * These checks run on every API call regardless of what the Planner outputs.
 * They prevent: wrong-domain calls, missing-auth calls, and hallucinated endpoints.
 *
 * Per the guardrails spec:
 *   - Only https://marketing-ai-test.cmo.digitalpfizer.com is allowed
 *   - Only /api/v1/... paths from the allowlist are permitted
 *   - Full URLs from the Planner are blocked (must be paths only)
 *   - HTTP methods other than GET are blocked for normal analytics use
 */

export const COCO_API_BASE_URL = 'https://marketing-ai-test.cmo.digitalpfizer.com';

/** Patterns matching every approved GET endpoint. Planner-supplied paths must match one. */
const ALLOWED_ENDPOINT_PATTERNS: RegExp[] = [
  /^\/api\/v1\/brands$/,
  /^\/api\/v1\/metric-data-points$/,
  /^\/api\/v1\/audience-optimizer\/[^/]+\/snapshot$/,
  /^\/api\/v1\/campaign-optimizer\/metrics\/[^/]+$/,
  /^\/api\/v1\/campaign-optimizer\/details$/,
  /^\/api\/v1\/ao-ai-summary\/[^/]+$/,
  /^\/api\/v1\/co-ai-summary\/[^/]+$/,
  /^\/api\/v1\/brand-funnel\/[^/]+\/summary$/,
  /^\/api\/v1\/performance-metrics\/all-metrics\/[^/]+$/,
  /^\/api\/v1\/performance-metrics\/metric\/[^/]+$/,
  /^\/api\/v1\/performance-metrics\/dimensions\/[^/]+$/,
  /^\/api\/v1\/advanced-insights\/[^/]+$/,
  /^\/api\/v1\/daily-briefing\/[^/]+$/,
  /^\/api\/v1\/competitive-insights\/weekly-briefing$/,
  // NOTE: /api/v1/performance-metrics/all-brands-metrics is intentionally absent —
  // it is DISABLED (server returns 500). For brand comparison use individual
  // /performance-metrics/all-metrics/{brand_name} calls via api_endpoints array.
];

/**
 * Throw if `endpoint` is not on the approved allowlist.
 * Blocks hallucinated paths, wrong domains embedded as full URLs, and
 * non-/api/v1/ paths the Planner might invent.
 */
export function assertAllowedEndpoint(endpoint: string): void {
  // Block full URLs — Planner must return paths only
  if (/^https?:\/\//i.test(endpoint)) {
    throw new Error(
      `Guardrail blocked: Planner returned a full URL ("${endpoint.substring(0, 60)}"). ` +
      `Only /api/v1/... paths are allowed.`,
    );
  }

  // Must start with /api/v1/
  if (!endpoint.startsWith('/api/v1/')) {
    throw new Error(
      `Guardrail blocked: endpoint "${endpoint}" does not start with /api/v1/.`,
    );
  }

  const isAllowed = ALLOWED_ENDPOINT_PATTERNS.some(p => p.test(endpoint));
  if (!isAllowed) {
    throw new Error(
      `Guardrail blocked: endpoint "${endpoint}" is not on the approved allowlist. ` +
      `Check available-api.md for supported endpoints.`,
    );
  }
}

/**
 * Build the full CoCo API URL, enforcing the correct base domain.
 * Always uses COCO_API_BASE_URL — the Planner's baseUrl setting is overridden
 * for CoCo paths to prevent accidental calls to the wrong domain.
 */
export function buildCoCoUrl(endpoint: string): string {
  assertAllowedEndpoint(endpoint);
  return `${COCO_API_BASE_URL}${endpoint}`;
}

/**
 * Convert an HTTP error status code to a user-friendly guardrail message.
 */
export function httpStatusToUserMessage(status: number, endpoint: string): string {
  switch (status) {
    case 401:
      return (
        'The CoCo API token is missing or expired. ' +
        'Please update the JWT in Settings → Models tab → Visualization Data API → API Key.'
      );
    case 403:
      return `Access denied (403). You may not have permission to access: ${endpoint}`;
    case 404:
      return `No data found (404) for: ${endpoint}. The brand or endpoint may not have data loaded yet.`;
    case 500:
    case 502:
    case 503:
      return `The CoCo API returned a server error (${status}) for: ${endpoint}. Try again later.`;
    default:
      return `CoCo API request failed with status ${status} for: ${endpoint}`;
  }
}
