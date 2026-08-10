import type { VisualizationFieldSchema, VisualizationFieldType } from '@extension/storage';

export interface NormalizedTable {
  records: Record<string, unknown>[];
  schema: VisualizationFieldSchema[];
  warnings: string[];
}

/**
 * Expected tabular API shape: { columns: string[], rows: any[][] }.
 */
export interface TabularData {
  columns: string[];
  rows: unknown[][];
}

/**
 * Normalize API data into JSON records plus inferred schema for the renderer.
 *
 * Accepted shapes:
 * 1) Record array: [{...}, {...}] (preferred; already JSON)
 * 2) Wrapped array: { data: [{...}, {...}] }
 * 3) Tabular fallback: { columns: string[], rows: any[][] }
 * 4) Single object with leaf values: { summary: "...", score: 4.2 } → wrapped as [{...}]
 */
export function normalizeTabularData(raw: unknown): NormalizedTable {
  const directRecords = getDirectJsonRecords(raw);
  if (directRecords) {
    const columns = collectColumns(directRecords);
    return { records: directRecords, schema: inferSchema(columns, directRecords), warnings: [] };
  }

  if (!isTabularData(raw)) {
    // Last resort: any JSON object gets flattened into a single record.
    // This handles flat metric objects like {brand_name, total_hcps, reach_pct, ...}
    // AND nested objects like {metrics: {reach: {...}, engagement: {...}}}.
    // The hasLeafValues guard was removed because it only checked top-level values —
    // objects whose top-level values are nested objects (not scalars) were incorrectly
    // dropped even though flattenToRecord can fully expand them.
    if (isRecord(raw)) {
      const flatRecord = flattenToRecord(raw);
      if (Object.keys(flatRecord).length > 0) {
        const columns = Object.keys(flatRecord);
        return { records: [flatRecord], schema: inferSchema(columns, [flatRecord]), warnings: [] };
      }
    }
    return {
      records: [],
      schema: [],
      warnings: ['API data was not in a supported JSON format (array, {data: array}, or {columns, rows}).'],
    };
  }

  const { columns, rows } = raw;
  const records = rows.map(row => {
    const record: Record<string, unknown> = {};
    columns.forEach((name, idx) => {
      record[name] = row[idx] ?? null;
    });
    return record;
  });

  return { records, schema: inferSchema(columns, records), warnings: [] };
}

function getDirectJsonRecords(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value) && value.every(isRecord)) {
    return value as Record<string, unknown>[];
  }

  if (isRecord(value)) {
    // Narrative response guard: if the object has a top-level `summary` string
    // (e.g. /api/v1/ao-ai-summary, /api/v1/co-ai-summary), do NOT descend into
    // nested arrays like `sections` — those are document structure, not tabular
    // records. Treat the whole response as one flat record instead.
    if (typeof value.summary === 'string' && value.summary.length > 30) {
      const flat = flattenToRecord(value as Record<string, unknown>);
      return [flat];
    }

    const commonKeys = ['data', 'records', 'items', 'item', 'results', 'result', 'rows', 'brands', 'metrics', 'snapshots', 'entries', 'list'];
    for (const key of commonKeys) {
      const candidate = value[key];
      if (Array.isArray(candidate) && candidate.length > 0 && candidate.every(isRecord)) {
        return candidate as Record<string, unknown>[];
      }
    }

    // UUID-keyed dictionary: { "uuid1": {...}, "uuid2": {...} }
    // e.g. /api/v1/performance-metrics/all-metrics response shape.
    // Detect when every top-level value is a non-null object and convert to an array.
    const topLevelValues = Object.values(value);
    if (topLevelValues.length > 0 && topLevelValues.every(isRecord)) {
      return topLevelValues as Record<string, unknown>[];
    }

    const nested = findFirstRecordArray(value, 0, 3);
    if (nested) return nested;
  }

  return null;
}

function findFirstRecordArray(
  value: Record<string, unknown>,
  depth: number,
  maxDepth: number,
): Record<string, unknown>[] | null {
  if (depth >= maxDepth) return null;

  for (const child of Object.values(value)) {
    if (Array.isArray(child) && child.length > 0 && child.every(isRecord)) {
      return child as Record<string, unknown>[];
    }

    if (isRecord(child)) {
      const nested = findFirstRecordArray(child, depth + 1, maxDepth);
      if (nested) return nested;
    }
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Flatten a nested object into a single-level record with dot-notation keys.
 * Used for single-entity API responses (AI summaries, config objects, etc.).
 * Only includes scalar leaf values (string, number, boolean).
 * Arrays of `{text}` bullet objects are joined as readable bullet points.
 * Arrays of `{heading, bullets}` section objects are formatted as narrative.
 */
function flattenToRecord(
  obj: Record<string, unknown>,
  prefix = '',
  depth = 0,
): Record<string, unknown> {
  const MAX_DEPTH = 3;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      result[fullKey] = value;
    } else if (isRecord(value) && depth < MAX_DEPTH) {
      Object.assign(result, flattenToRecord(value, fullKey, depth + 1));
    } else if (Array.isArray(value) && value.length > 0) {
      if (value.every(v => isRecord(v) && 'heading' in v)) {
        // Sections array: [{heading, bullets:[{text}]}] → multi-section narrative
        result[fullKey] = (value as Array<Record<string, unknown>>)
          .map(section => {
            const heading = String(section.heading ?? '');
            const bulletsRaw = section.bullets;
            let bullets = '';
            if (Array.isArray(bulletsRaw)) {
              bullets = bulletsRaw
                .map(b => isRecord(b) ? `  • ${String(b.text ?? b)}` : `  • ${String(b)}`)
                .join('\n');
            }
            return heading ? `**${heading}**\n${bullets}` : bullets;
          })
          .join('\n\n');
      } else if (value.every(v => isRecord(v) && 'text' in v)) {
        // Bullets array: [{text: "..."}] → bullet list
        result[fullKey] = (value as Array<Record<string, unknown>>)
          .map(b => `• ${String(b.text ?? b)}`)
          .join('\n');
      } else if (value.every(v => typeof v !== 'object')) {
        result[fullKey] = value.join(', ');
      }
    }
  }
  return result;
}

function collectColumns(records: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const record of records) {
    Object.keys(record).forEach(key => seen.add(key));
  }
  return Array.from(seen);
}

function isTabularData(value: unknown): value is TabularData {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as TabularData).columns) &&
    (value as TabularData).columns.every(col => typeof col === 'string') &&
    Array.isArray((value as TabularData).rows) &&
    (value as TabularData).rows.every(Array.isArray)
  );
}

function inferSchema(columns: string[], records: Record<string, unknown>[]): VisualizationFieldSchema[] {
  return columns.map(name => {
    const types = new Set<VisualizationFieldType>();
    for (const record of records) {
      const value = record[name];
      if (value === null || value === undefined) continue;
      types.add(inferValueType(value));
    }

    let type: VisualizationFieldType;
    if (types.size === 0) {
      type = 'null';
    } else if (types.size === 1) {
      type = [...types][0];
    } else {
      type = 'mixed';
    }

    return { name, type };
  });
}

function inferValueType(value: unknown): VisualizationFieldType {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'string';
  return 'mixed';
}
