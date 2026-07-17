import type { FC } from 'react';

export type FileLoadStatus = 'pending' | 'loading' | 'done' | 'error';

export interface BootstrapFile {
  label: string;
  status: FileLoadStatus;
}

interface BootstrapLoaderProps {
  files: BootstrapFile[];
  isDarkMode: boolean;
}

/** Returns the display string shown next to the emoji for a given file label. */
function getLoadingLabel(label: string): string {
  return `Loading ${label}`;
}

const FileRow: FC<{ file: BootstrapFile; isDarkMode: boolean }> = ({ file, isDarkMode }) => {
  const emoji =
    file.status === 'loading' ? '🔄' :
    file.status === 'done'    ? '✅' :
    file.status === 'error'   ? '❌' :
                                '⏳';

  const textColor =
    file.status === 'done'  ? (isDarkMode ? 'text-emerald-400' : 'text-emerald-600') :
    file.status === 'error' ? (isDarkMode ? 'text-rose-400'    : 'text-rose-500')    :
                              (isDarkMode ? 'text-sky-300'      : 'text-sky-700');

  const rowBg = isDarkMode ? 'bg-slate-800' : 'bg-white/70';
  const activeRing = file.status === 'loading'
    ? (isDarkMode ? 'ring-1 ring-sky-500' : 'ring-1 ring-sky-300')
    : '';

  let suffix = '';
  if (file.status === 'loading') suffix = '...';
  if (file.status === 'done')    suffix = ' ✓';
  if (file.status === 'error')   suffix = ' (failed)';

  return (
    <li
      className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${rowBg} ${activeRing}`}>
      <span role="img" aria-label={file.status} className="select-none text-base">
        {emoji}
      </span>
      <span className={`font-mono ${textColor} transition-colors`}>
        {getLoadingLabel(file.label)}{suffix}
      </span>
    </li>
  );
};

const BootstrapLoader: FC<BootstrapLoaderProps> = ({ files, isDarkMode }) => {
  const allDone = files.length > 0 && files.every(f => f.status === 'done' || f.status === 'error');

  return (
    <div className={`flex flex-1 flex-col overflow-y-auto p-3 ${
      isDarkMode ? 'bg-slate-900/80' : ''
    }`}>
      {/* Rendered as a system message bubble — sits in the chat stream */}
      <div className={`rounded-xl p-4 ${
        isDarkMode ? 'bg-slate-800 text-sky-200' : 'bg-sky-50 text-sky-800'
      }`}>
        <p className="mb-3 text-sm font-semibold">🔄 Reading project context...</p>

        {files.length > 0 && (
          <ul className="space-y-2">
            {files.map(file => (
              <FileRow key={file.label} file={file} isDarkMode={isDarkMode} />
            ))}
          </ul>
        )}

        {allDone && (
          <p className={`mt-3 text-xs font-medium ${
            isDarkMode ? 'text-emerald-400' : 'text-emerald-600'
          }`}>
            ✅ Context ready — starting chat...
          </p>
        )}
      </div>
    </div>
  );
};

export default BootstrapLoader;
