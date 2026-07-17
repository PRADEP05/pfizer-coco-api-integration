import { StorageEnum } from '../base/enums';
import { createStorage } from '../base/base';
import type { BaseStorage } from '../base/types';

// The set of visualization output types the frontend renderer supports.
// Kept in sync with the D3 ChartRenderer's supported chart types.
export type VisualizationType = 'bar' | 'line' | 'pie' | 'area' | 'scatter' | 'none';

// Inferred type of a single column/field in the visualization data
export type VisualizationFieldType = 'string' | 'number' | 'boolean' | 'date' | 'null' | 'mixed';

/**
 * Describes a single field/column in the normalized JSON data so the frontend
 * renderer knows how to map columns to axes, series, labels, etc.
 */
export interface VisualizationFieldSchema {
  name: string;
  type: VisualizationFieldType;
}

/**
 * Normalized visualization payload delivered from the background worker to the
 * side panel. This is the single contract the frontend D3 renderer consumes.
 */
export interface VisualizationPayload {
  version: string;
  taskId: string;
  type: VisualizationType;
  title: string;
  reason: string;
  confidence: number;
  // Normalized JSON records (array of row objects) converted from the API's tabular data.
  data: Record<string, unknown>[];
  // JSON schema describing each field/column in `data`.
  schema: VisualizationFieldSchema[];
  warnings: string[];
}

/**
 * Configuration for the backend data API used to power visualizations.
 * Secrets are stored in the browser's local extension storage only and are
 * never hardcoded in source or committed to the repository.
 */
export interface VisualizationApiConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  dataPath: string;
  timeoutMs: number;
}

export type VisualizationApiStorage = BaseStorage<VisualizationApiConfig> & {
  getConfig: () => Promise<VisualizationApiConfig>;
  updateConfig: (config: Partial<VisualizationApiConfig>) => Promise<void>;
  resetToDefaults: () => Promise<void>;
};

export const DEFAULT_VISUALIZATION_API_CONFIG: VisualizationApiConfig = {
  enabled: true,
  baseUrl: 'https://marketing-ai-test.cmo.digitalpfizer.com',
  apiKey: '',
  dataPath: '/api/v1/brands',
  timeoutMs: 30000,
};

/** Previous defaults that may be sitting in existing Chrome storage — auto-migrate both. */
const LEGACY_BASE_URLS = ['http://127.0.0.1:8000', 'http://localhost:8080'];

const storage = createStorage<VisualizationApiConfig>(
  'visualization-api-settings',
  DEFAULT_VISUALIZATION_API_CONFIG,
  {
    storageEnum: StorageEnum.Local,
    liveUpdate: true,
  },
);

export const visualizationApiStore: VisualizationApiStorage = {
  ...storage,
  async getConfig() {
    const config = await storage.get();
    const merged: VisualizationApiConfig = {
      ...DEFAULT_VISUALIZATION_API_CONFIG,
      ...config,
    };
    // Auto-migrate: reset any legacy default URL to the current default so
    // users do not have to reconfigure manually after an upgrade.
    if (LEGACY_BASE_URLS.includes(merged.baseUrl)) {
      merged.baseUrl = DEFAULT_VISUALIZATION_API_CONFIG.baseUrl;
      merged.dataPath = DEFAULT_VISUALIZATION_API_CONFIG.dataPath;
    }
    return merged;
  },
  async updateConfig(config: Partial<VisualizationApiConfig>) {
    const current = (await storage.get()) || DEFAULT_VISUALIZATION_API_CONFIG;
    await storage.set({
      ...current,
      ...config,
    });
  },
  async resetToDefaults() {
    await storage.set(DEFAULT_VISUALIZATION_API_CONFIG);
  },
};
