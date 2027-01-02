/** One number or word a running app measured on itself, for the Debug Test that asked for the measurement. */
export interface AppReading { name: string; value: string | number; unit?: string; at: number }

const MAX_READINGS = 400;
const text = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max ? value : null;

/**
 * What a Debug Test asks a running app to measure, and what the app answers. The test asks for one run of one app
 * (`ask`); the app's page learns of it (`pending`) and reports each reading as it takes it (`report`); the test reads them back.
 * Nothing is kept for an app no test asked about, so an ordinary run reports nothing.
 */
export class AppMeasurements {
  private asked: { projects: ReadonlySet<string>; run: string; go: boolean } | null = null;
  private readings: AppReading[] = [];

  /** `projects` are the ids the run's page may give itself: the app as listed and the test copy it runs from. */
  ask(projects: readonly string[], run: string): void { this.asked = { projects: new Set(projects), run, go: false }; this.readings = []; }
  /** Says the wearer has the headset on, for the part of the measurement that needs one. */
  release(): void { if (this.asked) this.asked.go = true; }
  clear(): void { this.asked = null; this.readings = []; }
  /** The run the test asked this app to measure, or null. */
  pending(project: string): { run: string; go: boolean } | null { return this.asked?.projects.has(project) ? { run: this.asked.run, go: this.asked.go } : null; }
  /** Adds the valid readings of a report for the asked run; the number added. */
  report(project: string, body: unknown): number {
    const asked = this.asked;
    if (!asked || !asked.projects.has(project) || !body || typeof body !== 'object') return 0;
    const { run, readings } = body as { run?: unknown; readings?: unknown };
    if (run !== asked.run || !Array.isArray(readings)) return 0;
    let added = 0;
    for (const item of readings.slice(0, 50)) {
      const { name, value, unit } = (item ?? {}) as Record<string, unknown>;
      const label = text(name, 80);
      const good = typeof value === 'number' ? Number.isFinite(value) : text(value, 400) !== null;
      if (!label || !good) continue;
      this.readings.push({ name: label, value: value as string | number, ...(text(unit, 12) ? { unit: unit as string } : {}), at: Date.now() });
      added++;
    }
    if (this.readings.length > MAX_READINGS) this.readings.splice(0, this.readings.length - MAX_READINGS);
    return added;
  }
  read(project: string): AppReading[] { return this.asked?.projects.has(project) ? [...this.readings] : []; }
}
