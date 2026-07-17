export function generateNewTaskId(): string {
  /**
   * Generate a new task id based on the current timestamp and a random number.
   */
  return `${Date.now()}-${Math.floor(Math.random() * (999999 - 100000 + 1) + 100000)}`;
}

/**
 * Integration boundary for the frontend visualization renderer.
 *
 * The teammate's D3 renderer should register a function on
 * `window.__nanoRenderVisualization`. When a visualization payload arrives from
 * the background worker, we hand it off here. If no renderer is registered yet,
 * we also dispatch a DOM CustomEvent (`nano:visualization`) as a fallback so the
 * renderer can listen for it however it prefers.
 */
export function deliverVisualizationPayload(payload: unknown): void {
  const globalRenderer = (window as unknown as { __nanoRenderVisualization?: (p: unknown) => void })
    .__nanoRenderVisualization;

  if (typeof globalRenderer === 'function') {
    try {
      globalRenderer(payload);
    } catch (error) {
      console.error('Visualization renderer threw an error:', error);
    }
  }

  window.dispatchEvent(new CustomEvent('nano:visualization', { detail: payload }));
}

export function getCurrentTimestampStr(): string {
  /**
   * Get the current timestamp as a string in the format yyyy-MM-dd HH:mm:ss
   * using local timezone.
   *
   * @returns Formatted datetime string in local time
   */
  return new Date()
    .toLocaleString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    .replace(',', '');
}
