/**
 * CoCo Entity Resolver
 *
 * Many CoCo API endpoints require a backend brand_id UUID, but the user
 * (and Planner) only know human-readable brand names like "Paxlovid".
 *
 * This module:
 *  1. Bootstraps with the known brand_id map so it works immediately.
 *  2. Refreshes the map from GET /api/v1/brands in the background (TTL 30 min).
 *  3. Exposes `resolveEndpointPath(path, apiKey)` which the dataFetcher calls
 *     before every API request. If the path contains a brand name where a UUID
 *     is expected, it is substituted automatically.
 *
 * The Planner never needs to know about brand_id — it always uses brand names.
 */

// ---------------------------------------------------------------------------
// Bootstrap cache — populated from the GET /api/v1/brands call we ran earlier.
// Keys are lowercase brand names.
// ---------------------------------------------------------------------------
const BRAND_ID_CACHE: Map<string, string> = new Map([
  ['paxlovid', 'e8c396e8-5c7e-4c92-bd9d-664808b38a98'],
  ['vyndamax', '0fa6abfd-f56a-49d8-bfa3-f3ee63f3fb0d'],
  ['nurtec',   '8e289ce9-a75b-47cb-86b0-6b5de466deaf'],
  ['padcev',   '2c5bf367-965c-4f7d-867b-33bd7be9d4d9'],
  ['prevnar',  'f2f1d703-1203-43aa-b812-09affc9860b6'],
]);

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
let brandCacheTimestamp = Date.now(); // bootstrap is fresh

// ---------------------------------------------------------------------------
// Cache refresh
// ---------------------------------------------------------------------------
async function refreshBrandCache(baseUrl: string, apiKey: string): Promise<void> {
  try {
    const response = await fetch(`${baseUrl}/api/v1/brands`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!response.ok) return; // keep existing cache on failure

    const data = await response.json();
    const brands: Array<{ name: string; brand_id: string }> =
      data.items ?? data.brands ?? (Array.isArray(data) ? data : []);

    for (const brand of brands) {
      if (brand.name && brand.brand_id) {
        BRAND_ID_CACHE.set(brand.name.toLowerCase(), brand.brand_id);
      }
    }
    brandCacheTimestamp = Date.now();
  } catch {
    // Keep existing cache on error
  }
}

// ---------------------------------------------------------------------------
// Brand name → brand_id lookup
// ---------------------------------------------------------------------------
export async function resolveBrandId(
  brandName: string,
  baseUrl: string,
  apiKey: string,
): Promise<string | null> {
  if (Date.now() - brandCacheTimestamp > CACHE_TTL_MS) {
    await refreshBrandCache(baseUrl, apiKey);
  }
  return BRAND_ID_CACHE.get(brandName.toLowerCase()) ?? null;
}

// ---------------------------------------------------------------------------
// Endpoint patterns where the Planner passes a brand name but the API needs
// a brand_id UUID.  The pattern captures the brand-name segment.
// ---------------------------------------------------------------------------
const BRAND_ID_PATH_PATTERNS: RegExp[] = [
  /^(\/api\/v1\/brand-funnel\/)([^/]+)(\/.*)?$/,
  /^(\/api\/v1\/performance-metrics\/all-metrics\/)([^/]+)(\/.*)?$/,
  /^(\/api\/v1\/advanced-insights\/)([^/]+)(\/.*)?$/,
  /^(\/api\/v1\/daily-briefing\/)([^/]+)(\/.*)?$/,
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve brand names in an endpoint path to their backend UUIDs.
 *
 * Example:
 *   "/api/v1/brand-funnel/Paxlovid/summary"
 *     → "/api/v1/brand-funnel/e8c396e8-5c7e-4c92-bd9d-664808b38a98/summary"
 *
 * If the path doesn't match any known brand_id pattern, it is returned unchanged.
 */
export async function resolveEndpointPath(
  path: string,
  baseUrl: string,
  apiKey: string,
): Promise<string> {
  for (const pattern of BRAND_ID_PATH_PATTERNS) {
    const match = path.match(pattern);
    if (!match) continue;

    const prefix = match[1];             // e.g. "/api/v1/brand-funnel/"
    const candidate = match[2];          // e.g. "Paxlovid"
    const suffix = match[3] ?? '';       // e.g. "/summary"

    // Already a UUID — nothing to do
    if (UUID_RE.test(candidate)) return path;

    const brandId = await resolveBrandId(candidate, baseUrl, apiKey);
    if (brandId) {
      return `${prefix}${brandId}${suffix}`;
    }
    // Brand not found — return path as-is; the API will respond with 404
    return path;
  }
  return path; ///api/v1/brand-funnel/e8c396e8-.../summary
}
