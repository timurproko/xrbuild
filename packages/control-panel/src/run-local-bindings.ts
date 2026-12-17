// Which physical screen a Run monitor slot means on this machine. A preset or an app stores only the slot; the screen's
// identity stays here, separate per machine, and is never sent to a page or put in a package.
import { createHash, randomUUID } from 'node:crypto';
import os from 'node:os';
import { HttpError } from './http.ts';
import type { Monitor } from './monitors.ts';
import { readPortableFile, replacePortableFile, type PortableFile } from './portable-run-files.ts';
import { plainList, plainRecord } from './portable-run-plugins.ts';

/** `targetKey` is the versioned hash of the screen's active device path (`monitorTargetKey`). */
export interface MonitorBinding { slotId: string; targetKey: string; lastLabel: string }
export type MonitorPlacement = { kind: 'primary' } | { kind: 'bound'; targetKey: string };
export interface MonitorBindings { revision: string; bindings: MonitorBinding[] }
/** What a page may know of a screen: its label, a short-lived handle to choose it with, and the slots already meaning it. */
export interface MonitorOption { handle: string | null; index: number; name: string; primary: boolean; slots: string[] }

const MAX_BINDINGS = 64, MAX_MACHINES = 64, SLOT = /^slot:[a-z][a-z0-9-]{0,47}$/, HASH = /^[0-9a-f]{64}$/;
/** A workspace can be shared between machines; their screens are not. */
export const localInstallation = () => createHash('sha256').update(JSON.stringify(['xrb-installation/v1', os.hostname().toLowerCase(), os.homedir()])).digest('hex');
const fileOf = (core: string, workspace: string): PortableFile => ({ core, workspace, relative: 'config/run/local-monitors.json', label: 'The local monitor choices', limit: 256 * 1024 });
type Machines = Record<string, MonitorBinding[]>;
const labelOf = (value: string) => value.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 160) || 'Display';
function parse(file: PortableFile, bytes: Buffer | null): Machines {
  if (!bytes) return {};
  try {
    const raw = plainRecord(JSON.parse(bytes.toString('utf8')), 'Monitors', ['version', 'generation', 'machines']), machines = plainRecord(raw.machines, 'Machines'), result: Machines = {};
    if (raw.version !== 1 || typeof raw.generation !== 'string' || Object.keys(machines).length > MAX_MACHINES) throw new Error('unsupported');
    for (const [machine, list] of Object.entries(machines)) {
      if (!HASH.test(machine)) throw new Error('machine');
      const bindings = plainList(list, 'Bindings', MAX_BINDINGS).map(value => {
        const { slotId, targetKey, lastLabel } = plainRecord(value, 'Binding', ['slotId', 'targetKey', 'lastLabel']);
        if (typeof slotId !== 'string' || !SLOT.test(slotId) || typeof targetKey !== 'string' || !HASH.test(targetKey) || typeof lastLabel !== 'string' || labelOf(lastLabel) !== lastLabel) throw new Error('binding');
        return { slotId, targetKey, lastLabel };
      });
      if (new Set(bindings.map(entry => entry.slotId)).size !== bindings.length || new Set(bindings.map(entry => entry.targetKey)).size !== bindings.length) throw new Error('duplicate');
      result[machine] = bindings;
    }
    return result;
  } catch { throw new HttpError(409, `${file.label} cannot be read; review ${file.relative}`); }
}
export async function readMonitorBindings(core: string, workspace: string, machine = localInstallation()): Promise<MonitorBindings> {
  const file = fileOf(core, workspace), { bytes, revision } = await readPortableFile(file);
  return { revision, bindings: parse(file, bytes)[machine] ?? [] };
}
/** The slot that means this screen here, made on first use. An existing slot is never pointed at another screen. */
export async function bindMonitor(core: string, workspace: string, target: { targetKey: string; label: string }, machine = localInstallation()): Promise<MonitorBinding> {
  if (!HASH.test(target.targetKey)) throw new HttpError(409, 'This screen cannot be identified; choose another one');
  const file = fileOf(core, workspace);
  for (let attempt = 0; ; attempt++) {
    const { bytes, revision } = await readPortableFile(file), machines = parse(file, bytes), bindings = machines[machine] ?? [];
    const known = bindings.find(entry => entry.targetKey === target.targetKey);
    if (known) return known;
    if (bindings.length >= MAX_BINDINGS) throw new HttpError(409, `At most ${MAX_BINDINGS} screens can be remembered; review ${file.relative}`);
    const binding: MonitorBinding = { slotId: `slot:m-${randomUUID()}`, targetKey: target.targetKey, lastLabel: labelOf(target.label) };
    try {
      await replacePortableFile([{ file, revision }], () => Buffer.from(`${JSON.stringify({ version: 1, generation: randomUUID(), machines: { ...machines, [machine]: [...bindings, binding] } })}\n`));
      return binding;
    } catch (error) { if (attempt >= 2 || (error as HttpError).status !== 409) throw error; }
  }
}

/** The active screens that one physical target proves; cloned, unidentified or repeated targets are left out. */
export function identifiedMonitors(monitors: readonly Monitor[]): Array<Monitor & { targetKey: string }> {
  const counts = new Map<string, number>();
  for (const { targetKey } of monitors) if (targetKey) counts.set(targetKey, (counts.get(targetKey) ?? 0) + 1);
  return monitors.filter((entry): entry is Monitor & { targetKey: string } => !!entry.targetKey && !entry.mirrored && counts.get(entry.targetKey) === 1);
}
export const monitorUnavailable = (label: string) => new HttpError(409, `${label} (not available): the selected monitor is disconnected, changed or cannot be identified. Reconnect it or choose another one.`, { reason: 'monitor-unavailable' });

const HANDLE_MS = 10 * 60_000, MAX_HANDLES = 1024;
/** Handles for the picker: issued by this panel, short-lived, and worthless to anyone who would read a screen's identity from them. */
export class MonitorHandles {
  private readonly issued = new Map<string, { targetKey: string; expires: number }>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }
  options(monitors: readonly Monitor[], bindings: readonly MonitorBinding[]): MonitorOption[] {
    const identified = new Map(identifiedMonitors(monitors).map(entry => [entry.index, entry.targetKey]));
    for (const [handle, entry] of this.issued) if (entry.expires <= this.now() || this.issued.size > MAX_HANDLES) this.issued.delete(handle);
    return monitors.map(({ index, name, primary }) => {
      const targetKey = identified.get(index), handle = targetKey ? `monitor-${randomUUID()}` : null;
      if (targetKey && handle) this.issued.set(handle, { targetKey, expires: this.now() + HANDLE_MS });
      return { handle, index, name, primary, slots: targetKey ? bindings.filter(entry => entry.targetKey === targetKey).map(entry => entry.slotId) : [] };
    });
  }
  /** The screen a handle still means among the screens connected now. */
  resolve(handle: unknown, monitors: readonly Monitor[]): { targetKey: string; label: string } {
    const entry = typeof handle === 'string' ? this.issued.get(handle) : undefined;
    const found = entry && entry.expires > this.now() ? identifiedMonitors(monitors).find(monitor => monitor.targetKey === entry.targetKey) : undefined;
    if (!found) throw new HttpError(409, 'The list of screens changed; refresh it and choose again', { reason: 'monitor-handle' });
    return { targetKey: found.targetKey, label: found.name };
  }
}
