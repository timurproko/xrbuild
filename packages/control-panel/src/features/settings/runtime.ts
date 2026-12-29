import { HttpError } from '../../http.ts';
import type { RuntimeSettings, RuntimeSettingsPort } from './contracts.ts';

/** Keeps live values bound to the exact run that admitted them. */
export class RuntimeSettingsStore {
  private held: { projectId: string; startedMs: number; values: RuntimeSettings } | null = null;
  private readonly port: RuntimeSettingsPort;

  constructor(port: RuntimeSettingsPort) { this.port = port; }

  read(projectId: string): RuntimeSettings | null {
    const run = this.port.run(), held = this.held;
    if (!held || !this.port.running() || run.projectId !== held.projectId || run.startedMs !== held.startedMs) {
      this.held = null;
      return null;
    }
    return held.projectId === projectId ? held.values : null;
  }

  write(projectId: string, values: RuntimeSettings): RuntimeSettings {
    const run = this.port.run();
    if (!this.port.running() || run.projectId !== projectId || run.startedMs === null) {
      throw new HttpError(409, 'The app is not running; settings save normally');
    }
    const current = this.read(projectId) ?? {};
    this.held = { projectId, startedMs: run.startedMs, values: { ...current, ...values } };
    return this.held.values;
  }

  clear(): void { this.held = null; }
}
