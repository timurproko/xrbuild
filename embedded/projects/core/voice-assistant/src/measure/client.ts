import { managedSettingsEndpoint } from '@app/runtime';
import type { Reading } from './measure.ts';

/** The answer of the panel to a page's report: the run a Debug Test asked it to measure, and whether the wearer is released. */
export interface Ask { run: string | null; go: boolean }

/**
 * The page's side of a Debug Test's measurement. The panel holds a request only while a test asked for this app, so a
 * page that is not being measured gets `run: null` and does nothing else.
 */
export class MeasureClient {
  private constructor(private readonly endpoint: URL, private readonly send: typeof fetch) {}

  static forPage(href = location.href, send: typeof fetch = (...args) => fetch(...args)): MeasureClient | null {
    const endpoint = managedSettingsEndpoint(href, '/api/app-measurements');
    return endpoint ? new MeasureClient(endpoint, send) : null;
  }

  private async post(body: unknown): Promise<Ask | null> {
    try {
      const response = await this.send(this.endpoint, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(3000), body: JSON.stringify(body) });
      return response.ok ? await response.json() as Ask : null;
    } catch { return null; }
  }

  /** The run the panel wants measured, if any. */
  async ask(): Promise<Ask> { return await this.post({ readings: [] }) ?? { run: null, go: false }; }
  async report(run: string, readings: Reading[]): Promise<void> { await this.post({ run, readings }); }
}
