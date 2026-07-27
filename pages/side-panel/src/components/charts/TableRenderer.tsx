import type { FC } from 'react';
import type { GraphPayload } from '@extension/storage';

interface TableRendererProps {
  graph: GraphPayload;
  isDarkMode?: boolean;
}

/** Maximum number of rows to display before showing a "show more" footer. */
const MAX_ROWS = 50;

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') {
    // Format large numbers with commas, small decimals to 2dp
    if (Number.isInteger(value)) return value.toLocaleString();
    return parseFloat(value.toFixed(4)).toString();
  }
  const str = String(value);
  // Truncate very long strings
  return str.length > 80 ? `${str.slice(0, 77)}…` : str;
}

/** Derive a human-readable column header from a field name. */
function headerLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, c => c.toUpperCase());
}

const TableRenderer: FC<TableRendererProps> = ({ graph, isDarkMode }) => {
  const rows = graph.tableRows ?? [];
  const columns = graph.tableColumns ?? (rows.length ? Object.keys(rows[0]) : []);
  const displayRows = rows.slice(0, MAX_ROWS);
  const overflow = rows.length - displayRows.length;

  if (!rows.length || !columns.length) {
    return (
      <p className={`text-xs italic ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
        No data to display.
      </p>
    );
  }

  return (
    <div className="my-2 max-w-full overflow-x-auto rounded-lg border border-sky-200 shadow-sm">
      {/* Title */}
      {graph.title && (
        <div
          className={`px-4 py-2 text-xs font-semibold tracking-wide ${
            isDarkMode ? 'bg-slate-800 text-sky-300' : 'bg-sky-50 text-sky-800'
          } border-b border-sky-200`}>
          {graph.title}
        </div>
      )}

      <table className="w-full border-collapse text-xs">
        {/* Header */}
        <thead>
          <tr className={isDarkMode ? 'bg-slate-700' : 'bg-sky-100'}>
            {columns.map(col => (
              <th
                key={col}
                className={`whitespace-nowrap px-3 py-2 text-left font-semibold ${
                  isDarkMode ? 'text-sky-300' : 'text-sky-800'
                }`}>
                {headerLabel(col)}
              </th>
            ))}
          </tr>
        </thead>

        {/* Body */}
        <tbody>
          {displayRows.map((row, rowIdx) => (
            <tr
              key={rowIdx}
              className={`border-t transition-colors ${
                isDarkMode
                  ? `border-slate-700 ${rowIdx % 2 === 0 ? 'bg-slate-900' : 'bg-slate-800'} hover:bg-slate-700`
                  : `border-sky-100 ${rowIdx % 2 === 0 ? 'bg-white' : 'bg-sky-50/40'} hover:bg-sky-100`
              }`}>
              {columns.map(col => (
                <td
                  key={col}
                  className={`px-3 py-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                  {formatCell(row[col])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Footer */}
      <div
        className={`px-4 py-1.5 text-xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-sky-50 text-slate-500'}`}>
        {overflow > 0
          ? `Showing ${displayRows.length} of ${rows.length} rows (+${overflow} more)`
          : `${rows.length} row${rows.length !== 1 ? 's' : ''}`}
      </div>
    </div>
  );
};

export default TableRenderer;
