import { useEffect, useState } from 'react';
import {
  type VisualizationApiConfig,
  visualizationApiStore,
  DEFAULT_VISUALIZATION_API_CONFIG,
} from '@extension/storage';

interface VisualizationApiSettingsProps {
  isDarkMode?: boolean;
}

export const VisualizationApiSettings = ({ isDarkMode = false }: VisualizationApiSettingsProps) => {
  const [config, setConfig] = useState<VisualizationApiConfig>(DEFAULT_VISUALIZATION_API_CONFIG);
  const [showApiKey, setShowApiKey] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    visualizationApiStore.getConfig().then(setConfig);
  }, []);

  const updateField = <K extends keyof VisualizationApiConfig>(key: K, value: VisualizationApiConfig[K]) => {
    setConfig(prev => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = async () => {
    await visualizationApiStore.updateConfig(config);
    setSaved(true);
  };

  const cardClass = `rounded-lg border ${
    isDarkMode ? 'border-slate-700 bg-slate-800' : 'border-blue-100 bg-white'
  } p-6 text-left shadow-sm`;
  const labelClass = `text-base font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`;
  const descClass = `text-sm font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`;
  const inputClass = `w-full rounded-md border ${
    isDarkMode ? 'border-slate-600 bg-slate-700 text-gray-200' : 'border-gray-300 bg-white text-gray-700'
  } px-3 py-2`;

  return (
    <section className="mt-6 space-y-6">
      <div className={cardClass}>
        <h2 className={`mb-4 text-left text-xl font-semibold ${isDarkMode ? 'text-gray-200' : 'text-gray-800'}`}>
          Visualization Data API
        </h2>
        <p className={`mb-4 ${descClass}`}>
          Configure the backend API used to fetch data for visualizations. The endpoint and key are stored locally in
          your browser only, and are used exclusively by the background worker.
        </p>
        <p className={`mb-4 ${descClass}`}>
          For a local API, use a base URL like http://127.0.0.1:8000 and a data path like /api/data. If your local
          endpoint has no auth, leave API Key empty.
        </p>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className={labelClass}>Enable Visualization API</h3>
              <p className={descClass}>Allow the Visualizer agent to call this API when a chart or table is needed.</p>
            </div>
            <div className="relative inline-flex cursor-pointer items-center">
              <input
                id="viz-enabled"
                type="checkbox"
                checked={config.enabled}
                onChange={e => updateField('enabled', e.target.checked)}
                className="peer sr-only"
              />
              <label
                htmlFor="viz-enabled"
                className={`peer h-6 w-11 rounded-full ${isDarkMode ? 'bg-slate-600' : 'bg-gray-200'} after:absolute after:left-[2px] after:top-[2px] after:size-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300`}>
                <span className="sr-only">Enable Visualization API</span>
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="viz-base-url" className={labelClass}>
              Base URL
            </label>
            <input
              id="viz-base-url"
              type="text"
              placeholder="http://127.0.0.1:8000"
              value={config.baseUrl}
              onChange={e => updateField('baseUrl', e.target.value)}
              className={`mt-1 ${inputClass}`}
            />
          </div>

          <div>
            <label htmlFor="viz-data-path" className={labelClass}>
              Data Path
            </label>
            <input
              id="viz-data-path"
              type="text"
              placeholder="/api/data"
              value={config.dataPath}
              onChange={e => updateField('dataPath', e.target.value)}
              className={`mt-1 ${inputClass}`}
            />
          </div>

          <div>
            <label htmlFor="viz-api-key" className={labelClass}>
              API Key (optional)
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="viz-api-key"
                type={showApiKey ? 'text' : 'password'}
                placeholder="Sent as a Bearer token"
                value={config.apiKey}
                onChange={e => updateField('apiKey', e.target.value)}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShowApiKey(prev => !prev)}
                className={`shrink-0 rounded-md border px-3 py-2 text-sm ${
                  isDarkMode ? 'border-slate-600 text-gray-300' : 'border-gray-300 text-gray-700'
                }`}>
                {showApiKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="viz-timeout" className={labelClass}>
              Timeout (ms)
            </label>
            <input
              id="viz-timeout"
              type="number"
              min={1000}
              max={60000}
              step={500}
              value={config.timeoutMs}
              onChange={e => updateField('timeoutMs', Number.parseInt(e.target.value, 10))}
              className={`mt-1 w-32 rounded-md border ${
                isDarkMode ? 'border-slate-600 bg-slate-700 text-gray-200' : 'border-gray-300 bg-white text-gray-700'
              } px-3 py-2`}
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              className="rounded-md bg-[#19C2FF] px-4 py-2 text-white transition-colors hover:bg-[#0073DC]">
              Save
            </button>
            {saved && <span className="text-sm text-green-500">Saved</span>}
          </div>
        </div>
      </div>
    </section>
  );
};
