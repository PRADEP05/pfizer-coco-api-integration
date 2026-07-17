import { createLogger } from '../log';

const logger = createLogger('FastApiGraphService');

type RawRecord = Record<string, unknown>;

interface FastApiGraphServiceConfig {
  baseUrl?: string;
  dataEndpoint?: string;
  apiKey?: string;
}

/**
 * Thin data-fetching layer. No aggregation or chart classification —
 * that is handled by the frontend chartAgent after records reach the side-panel.
 */
export class FastApiGraphService {
  private readonly baseUrl: string;
  private readonly dataEndpoint: string;
  private readonly apiKey: string;

  constructor(config?: FastApiGraphServiceConfig) {
    this.baseUrl = (config?.baseUrl || 'http://localhost:8080').replace(/\/$/, '');
    this.dataEndpoint = config?.dataEndpoint || '/sales';
    this.apiKey = config?.apiKey || '';
  }

  /**
   * Returns the raw JSON array from FastAPI.
    * Throws when FastAPI is unreachable or returns invalid data.
   */
  async fetchRaw(): Promise<RawRecord[]> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
    };

    try {
      const response = await fetch(`${this.baseUrl}${this.dataEndpoint}`, { headers });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);

      const records = (await response.json()) as RawRecord[];
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('FastAPI returned an empty or invalid data array');
      }

      logger.info(`Fetched ${records.length} records from FastAPI`);
      return records;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`FastAPI fetch failed: ${message}`);
      throw new Error(`FastAPI fetch failed: ${message}`);
    }
  }
}
