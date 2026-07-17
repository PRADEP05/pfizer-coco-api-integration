import type { VisualizationFieldSchema } from '@extension/storage';

/**
 * Deterministic text-answer engine.
 *
 * Given a natural-language data query and the JSON records returned by the API,
 * this computes an exact answer (sum / average / count / min / max / group-by /
 * filter) using pure arithmetic — NO LLM, so numbers are never hallucinated.
 *
 * This mirrors the field-scoring logic used by the frontend chart mapper so that
 * text answers and charts pick the same fields for the same query.
 */

export interface TextAnswerResult {
  /** The computed, user-facing answer sentence. */
  answer: string;
  /** The supporting rows the answer was derived from (already filtered). */
  rows: Record<string, unknown>[];
  /** Whether the engine found relevant numeric data to answer with. */
  hasResult: boolean;
}

type AggOp = 'sum' | 'average' | 'count' | 'min' | 'max' | 'list';

// --- Number parsing (mirrors the frontend parseNumericValue) ---
function parseNumericValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const accountingNormalized = /^\(.*\)$/.test(trimmed) ? `-${trimmed.slice(1, -1)}` : trimmed;
  const compact = accountingNormalized.replace(/[$,%\s]/g, '').replace(/,/g, '');

  const unitMatch = compact.match(/^(-?\d+(?:\.\d+)?)([kKmMbBtT])$/);
  if (unitMatch) {
    const base = Number(unitMatch[1]);
    if (!Number.isFinite(base)) return null;
    const unit = unitMatch[2].toLowerCase();
    const multiplier = unit === 'k' ? 1e3 : unit === 'm' ? 1e6 : unit === 'b' ? 1e9 : 1e12;
    return base * multiplier;
  }

  const parsed = Number(compact);
  return Number.isFinite(parsed) ? parsed : null;
}

// --- Field-name tokenization + scoring (mirrors the frontend) ---
function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function splitCamelCase(s: string): string {
  return s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}

function scoreFieldByContext(fieldName: string, context: string): number {
  const normalizedField = normalizeToken(splitCamelCase(fieldName));
  if (!normalizedField) return 0;

  const fieldTokens = normalizedField.split(/\s+/).filter(Boolean);
  const normalizedContext = normalizeToken(context);
  let score = 0;

  for (const token of fieldTokens) {
    if (token.length < 2) continue;
    if (normalizedContext.includes(token)) {
      score += token.length;
    } else {
      score -= Math.round(token.length * 0.5);
    }
  }

  return Math.max(0, score);
}

function getNumericFields(records: Record<string, unknown>[], schema: VisualizationFieldSchema[]): string[] {
  const schemaNumeric = schema.filter(s => s.type === 'number').map(s => s.name);
  if (schemaNumeric.length) return schemaNumeric;

  const keys = Object.keys(records[0] || {});
  return keys.filter(key => records.some(row => parseNumericValue(row[key]) !== null));
}

function getStringFields(records: Record<string, unknown>[], schema: VisualizationFieldSchema[]): string[] {
  const schemaString = schema.filter(s => s.type === 'string').map(s => s.name);
  if (schemaString.length) return schemaString;

  const keys = Object.keys(records[0] || {});
  return keys.filter(key => records.some(row => typeof row[key] === 'string'));
}

function pickField(fields: string[], context: string): string | null {
  if (!fields.length) return null;
  const scored = fields.map(name => ({ name, score: scoreFieldByContext(name, context) })).sort((a, b) => b.score - a.score);
  return scored[0].name;
}

// --- Query intent detection ---
function detectOperation(query: string): AggOp {
  const q = query.toLowerCase();
  if (/\b(how many|count|number of)\b/.test(q)) return 'count';
  if (/\b(average|avg|mean)\b/.test(q)) return 'average';
  if (/\b(max|maximum|highest|most|top|largest|greatest|best)\b/.test(q)) return 'max';
  if (/\b(min|minimum|lowest|least|smallest|bottom|worst)\b/.test(q)) return 'min';
  if (/\b(sum|total|combined|overall)\b/.test(q)) return 'sum';
  return 'list';
}

/** Detect a "by <field>" grouping request and map it to a real string field. */
function detectGroupField(query: string, stringFields: string[]): string | null {
  const match = query.toLowerCase().match(/\bby\s+([a-z]+)/);
  if (match) {
    const target = match[1];
    for (const field of stringFields) {
      const tokens = normalizeToken(splitCamelCase(field)).split(/\s+/);
      if (tokens.includes(target) || normalizeToken(splitCamelCase(field)).includes(target)) {
        return field;
      }
    }
  }
  return null;
}

/**
 * For count queries, detect whether the user is asking for the count of DISTINCT
 * values of a specific categorical field (e.g. "number of channels" → distinct
 * SalesChannel values = 3) rather than the total row count.
 */
function detectCountTargetField(query: string, stringFields: string[]): string | null {
  const match = query
    .toLowerCase()
    .match(/\b(?:number of|how many|count of|count the|distinct|unique|different)\s+([a-z]+)/);
  if (!match) return null;

  const target = match[1].replace(/s$/, ''); // simple singularize: channels → channel

  for (const field of stringFields) {
    const tokens = normalizeToken(splitCamelCase(field)).split(/\s+/);
    if (tokens.some(t => t.replace(/s$/, '') === target)) return field;
    if (normalizeToken(splitCamelCase(field)).includes(target)) return field;
  }
  return null;
}

/** Detect value-based filters by matching query words against distinct column values. */
function detectFilters(
  query: string,
  records: Record<string, unknown>[],
  stringFields: string[],
): Array<{ field: string; value: string }> {
  const filters: Array<{ field: string; value: string }> = [];
  const q = query.toLowerCase();

  for (const field of stringFields) {
    const distinct = new Set(records.map(r => String(r[field] ?? '')).filter(Boolean));
    for (const val of distinct) {
      // Match whole-word occurrences of the value in the query (e.g. "Electronics", "North").
      const pattern = new RegExp(`\\b${val.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (pattern.test(q)) {
        filters.push({ field, value: val });
      }
    }
  }
  return filters;
}

function applyFilters(
  records: Record<string, unknown>[],
  filters: Array<{ field: string; value: string }>,
): Record<string, unknown>[] {
  return records.filter(r =>
    filters.every(f => String(r[f.field] ?? '').toLowerCase() === f.value.toLowerCase()),
  );
}

function aggregate(vals: number[], op: Exclude<AggOp, 'count' | 'list'>): number {
  if (!vals.length) return 0;
  switch (op) {
    case 'sum':
      return vals.reduce((a, b) => a + b, 0);
    case 'average':
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    case 'min':
      return Math.min(...vals);
    case 'max':
      return Math.max(...vals);
  }
}

function fmtNum(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Compute a deterministic text answer from API records for a data query.
 */
export function computeTextAnswer(
  query: string,
  records: Record<string, unknown>[],
  schema: VisualizationFieldSchema[],
): TextAnswerResult {
  if (!records.length) {
    return { answer: 'No data was returned by the API for this query.', rows: [], hasResult: false };
  }

  const numericFields = getNumericFields(records, schema);
  const stringFields = getStringFields(records, schema);

  const op = detectOperation(query);
  const valueField = pickField(numericFields, query) ?? numericFields[0] ?? null;
  const groupField = detectGroupField(query, stringFields);
  const filters = detectFilters(query, records, stringFields);
  const filtered = filters.length ? applyFilters(records, filters) : records;
  const filterDesc = filters.length ? ` for ${filters.map(f => f.value).join(', ')}` : '';

  // COUNT — no numeric field needed
  if (op === 'count') {
    // "number of channels" / "how many regions" → count DISTINCT values of that field
    const countField = detectCountTargetField(query, stringFields);
    if (countField) {
      const distinct = new Set(filtered.map(r => String(r[countField] ?? '')).filter(v => v.length > 0));
      return {
        answer: `Number of distinct ${countField}${filterDesc}: ${distinct.size}`,
        rows: Array.from(distinct)
          .slice(0, 20)
          .map(v => ({ [countField]: v })),
        hasResult: true,
      };
    }

    // Otherwise, count matching rows
    return {
      answer: `Count${filterDesc}: ${filtered.length}`,
      rows: filtered.slice(0, 20),
      hasResult: true,
    };
  }

  if (!valueField) {
    return {
      answer: `Found ${filtered.length} matching record${filtered.length !== 1 ? 's' : ''}${filterDesc}.`,
      rows: filtered.slice(0, 20),
      hasResult: filtered.length > 0,
    };
  }

  // GROUP BY <field>
  if (groupField) {
    const groups = new Map<string, number[]>();
    for (const r of filtered) {
      const key = String(r[groupField] ?? '');
      const v = parseNumericValue(r[valueField]);
      if (v === null) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(v);
    }

    const effectiveOp = op === 'list' ? 'sum' : op;
    const parts: string[] = [];
    for (const [key, vals] of groups) {
      parts.push(`${key}: ${fmtNum(aggregate(vals, effectiveOp))}`);
    }

    return {
      answer: `${capitalize(effectiveOp)} ${valueField} by ${groupField}${filterDesc}:\n${parts.join('\n')}`,
      rows: filtered.slice(0, 20),
      hasResult: parts.length > 0,
    };
  }

  // MIN / MAX — return the winning row
  if (op === 'max' || op === 'min') {
    let best: Record<string, unknown> | null = null;
    let bestVal = op === 'max' ? -Infinity : Infinity;
    for (const r of filtered) {
      const v = parseNumericValue(r[valueField]);
      if (v === null) continue;
      if ((op === 'max' && v > bestVal) || (op === 'min' && v < bestVal)) {
        bestVal = v;
        best = r;
      }
    }
    if (!best) {
      return { answer: `No numeric ${valueField} values found${filterDesc}.`, rows: [], hasResult: false };
    }
    const labelField = stringFields[0];
    const label = labelField ? String(best[labelField] ?? '') : '';
    return {
      answer: `${op === 'max' ? 'Highest' : 'Lowest'} ${valueField}${filterDesc}: ${label ? label + ' ' : ''}(${fmtNum(bestVal)})`,
      rows: [best],
      hasResult: true,
    };
  }

  // SUM / AVERAGE (and default 'list' → sum)
  const vals = filtered
    .map(r => parseNumericValue(r[valueField]))
    .filter((v): v is number => v !== null);
  const effectiveOp = op === 'list' ? 'sum' : op;
  return {
    answer: `${capitalize(effectiveOp)} ${valueField}${filterDesc}: ${fmtNum(aggregate(vals, effectiveOp))}`,
    rows: filtered.slice(0, 20),
    hasResult: vals.length > 0,
  };
}
