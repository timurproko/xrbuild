// Fixed checkpoint labels only. Never include an app ID, URL, device identifier, command output or receipt.
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './env.ts';

const clientLabels = ['Run press and platform selection', 'platform settle', 'Run settings read', 'settings write and panel paint',
  'platform settle for receipt', 'Build settings writes', 'Run receipt wait'] as const;
const duration = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 120_000;
type Step = { step: string; atMs: number; durationMs?: number };
type Outcome = 'first frame' | 'stopped' | 'failed';
type Summary = { startedAt: string; mode: 'built' | 'dev'; connection: 'cable' | 'wifi'; from: 'click' | 'request'; outcome: Outcome;
  totalMs: number; steps: Step[]; gateway: { requests: number; encodedBodyBytes: number; compressed: number; notModified: number } };
const writes = new Map<number, Promise<void>>();
function remember(port: number, summary: Summary): void {
  const write = async () => {
    const dir = dataDir(), file = path.join(dir, `headset-startup-timings-${port}.json`), temp = `${file}.${process.pid}.tmp`;
    await fs.mkdir(dir, { recursive: true });
    const previous: unknown = await fs.readFile(file, 'utf8').then(json => json.length < 512_000 ? JSON.parse(json) : null).catch(() => null);
    await fs.writeFile(temp, JSON.stringify([...(Array.isArray(previous) ? previous.slice(-19) : []), summary], null, 2) + '\n');
    await fs.rename(temp, file);
  };
  const pending = (writes.get(port) ?? Promise.resolve()).then(write).catch(() => {});
  writes.set(port, pending);
  void pending.then(() => { if (writes.get(port) === pending) writes.delete(port); });
}

export class HeadsetRunTiming {
  private readonly clickBeforeRequest: number | null;
  private pending: string[] = [];
  private readonly steps: Step[] = [];
  private readonly gateway = { requests: 0, encodedBodyBytes: 0, compressed: 0, notModified: 0 };
  private write?: (line: string) => void;
  private ended = false;

  private readonly received: number;
  private readonly receivedWall: number;

  constructor(clickedAt?: unknown, received = performance.now(), receivedWall = Date.now(), sentAt?: unknown, client?: unknown) {
    this.received = received;
    this.receivedWall = receivedWall;
    const delta = typeof clickedAt === 'number' ? receivedWall - clickedAt : NaN;
    this.clickBeforeRequest = duration(delta) ? delta : null;
    if (this.clickBeforeRequest !== null) {
      let at = 0;
      if (Array.isArray(client) && client.length === clientLabels.length && client.every(duration)
          && client.reduce((sum, ms) => sum + ms, 0) <= delta + 10) {
        clientLabels.forEach((step, index) => {
          const ms = client[index] as number;
          this.record(step, at += ms, ms);
        });
      }
      const transit = typeof sentAt === 'number' ? receivedWall - sentAt : NaN;
      this.record('request received', delta, duration(transit) && transit <= delta ? transit : undefined);
    }
  }

  attach(write: (line: string) => void): void {
    this.write = write;
    if (this.clickBeforeRequest !== null) write(`[Headset timing] click → request ${this.clickBeforeRequest}ms`);
    for (const line of this.pending) write(line);
    this.pending = [];
  }

  private get from() { return this.clickBeforeRequest === null ? 'request' as const : 'click' as const; }
  private total(now = performance.now()) { return Math.round(now - this.received + (this.clickBeforeRequest ?? 0)); }

  private record(label: string, atMs: number, durationMs?: number): void {
    if (this.steps.length < 96) this.steps.push({ step: label, atMs, durationMs });
    const line = `[Headset timing] ${label} +${atMs}ms from ${this.from}${durationMs === undefined ? '' : ` (${durationMs}ms)`}`;
    if (this.write) this.write(line); else if (this.pending.length < 96) this.pending.push(line);
  }
  mark(label: string, since?: number, now = performance.now()): void {
    this.record(label, this.total(now), since === undefined ? undefined : Math.round(now - since));
  }

  transfer(bytes: number, compressed: boolean, notModified: boolean): void {
    if (this.ended) return;
    this.gateway.requests++;
    this.gateway.encodedBodyBytes += bytes;
    this.gateway.compressed += +compressed;
    this.gateway.notModified += +notModified;
  }

  history(port: number, mode: Summary['mode'], connection: Summary['connection']): (outcome: Outcome) => void {
    return outcome => {
      if (this.ended) return;
      this.ended = true;
      remember(port, { startedAt: new Date(this.receivedWall - (this.clickBeforeRequest ?? 0)).toISOString(), mode, connection,
        from: this.from, outcome, totalMs: this.total(), steps: this.steps.slice(), gateway: { ...this.gateway } });
    };
  }
  finish?: (outcome: Outcome) => void;

  async step<T>(label: string, work: () => T | Promise<T>): Promise<T> {
    const start = performance.now();
    try { return await work(); }
    finally { this.mark(label, start); }
  }
}

export const headsetStep = <T>(timing: HeadsetRunTiming | undefined, label: string, work: () => T | Promise<T>): T | Promise<T> =>
  timing ? timing.step(label, work) : work();
