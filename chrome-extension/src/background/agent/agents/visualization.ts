import type { VisualizationType } from '@src/background/services/visualization/types';

// Keep VisualizationType re-exported so other files that import from here still work.
export type { VisualizationType };

/**
 * Heuristic safety-net: detect scatter intent from query keywords even when the
 * Planner has not explicitly set visualization_type to 'scatter'.
 * Applied only as a fallback override when Planner returns 'none'.
 */
export function shouldPreferScatterFromQuery(query: string): boolean {
  const lower = query.toLowerCase();
  return (
    lower.includes('relationship') ||
    lower.includes('correlation') ||
    lower.includes('versus') ||
    /\bvs\b/.test(lower) ||
    /\bbetween\b[\s\S]{0,120}\band\b/.test(lower)
  );
}

/**
 * Deterministic safety-net that infers a chart type from analytical phrasing when
 * the Planner returns 'none'. Catches implicit visual intent like:
 *   "Compare Sales across Regions"          → bar
 *   "Show average Satisfaction by Region"   → bar
 *   "Sales distribution by channel"         → pie
 *   "Profit trend over months"              → line
 *   "Relationship between Sales and Profit" → scatter
 * Returns 'none' when the query has no visual intent (e.g. "what is total sales").
 */
export function inferVisualizationTypeFromQuery(query: string): VisualizationType {
  const q = query.toLowerCase();

  // Relationship / correlation → scatter
  if (shouldPreferScatterFromQuery(query)) return 'scatter';

  // Proportion / distribution → pie
  if (/\b(distribution|proportion|percentage|percent|share|split|breakdown)\b/.test(q)) return 'pie';

  // Trend over time → line
  if (/\b(trend|trends|over time|over the months|over months|monthly|growth|time series|timeline)\b/.test(q)) {
    return 'line';
  }

  // Comparison / grouping → bar
  if (/\b(compare|comparison|across)\b/.test(q)) return 'bar';
  if (/\bby\s+(region|regions|channel|channels|product|products|category|categories|month|months|quarter|year|segment|group|type|department)\b/.test(q)) {
    return 'bar';
  }

  // Explicit chart request words → generic bar
  if (/\b(chart|graph|plot|visuali[sz]e|bar chart|bar graph|histogram)\b/.test(q)) return 'bar';

  return 'none';
}
