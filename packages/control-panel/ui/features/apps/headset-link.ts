// The Quest a Headset Run starts the app on: which connection the person chose, and what the panel last read from adb.
// The connection is saved in this browser like Dev server, never in a preset or the app.
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../shared/storage.ts';
import type { HeadsetStatus } from '../../../src/headset-adb.ts';

export type HeadsetConnection = 'cable' | 'wifi';
export type { HeadsetStatus } from '../../../src/headset-adb.ts';

export const CONNECTION_KEY = 'xrb.headset.connection';
const POLL_MS = 3_000;

export const headsetConnection = (): HeadsetConnection => (readStored(CONNECTION_KEY) === 'wifi' ? 'wifi' : 'cable');

let status: HeadsetStatus | null = null, reading: Promise<void> | null = null, timer: ReturnType<typeof setInterval> | undefined;
let installing = false;
let toolsAvailable = true;
let lastRuntime: HeadsetStatus | null = null;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of [...listeners]) listener(); };

/**
 * Reads the device again; a read in progress is shared. A failed read shows its message as the reason Run is off, in the
 * tooltip only: a read fails while the panel restarts, and that must not flash a warning.
 */
export function refreshHeadsetStatus(): Promise<void> {
  const connection = headsetConnection();
  if (reading) return reading;
  return reading = fetch(`/api/headset/device?connection=${connection}`).then(async response => {
    if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? `The panel answered ${response.status}`);
    return await response.json() as HeadsetStatus;
  }).then((next: HeadsetStatus) => {
    if (connection !== headsetConnection()) return;
    if (!next.servicesAbsent) lastRuntime = next.deviceId ? next : null;
    else if (next.deviceId !== lastRuntime?.deviceId) lastRuntime = null;
    toolsAvailable = next.tools;
    status = next;
  }, (error: Error) => {
    if (connection === headsetConnection()) status = { tools: true, quest: null, reason: error.message, problem: false };
  }).finally(() => { reading = null; notify(); });
}

export function setHeadsetConnection(connection: HeadsetConnection): void {
  writeStored(CONNECTION_KEY, connection);
  status = lastRuntime = null; notify();
  void refreshHeadsetStatus();
}

export const headsetStatus = (): HeadsetStatus | null => status;

/** While the Run tab's install of the adb runs, its Install stays busy, also once its progress dialog is closed. */
export function markHeadsetToolsInstalling(running: boolean): void { installing = running; notify(); }
const headsetToolsInstalling = () => installing;

/** Watches the device while someone looks at a Headset Run; the first watcher reads at once, the last one stops the polling. */
export function watchHeadset(onChange: () => void): () => void {
  listeners.add(onChange);
  if (listeners.size === 1) { void refreshHeadsetStatus(); timer = setInterval(() => void refreshHeadsetStatus(), POLL_MS); }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) { clearInterval(timer); timer = undefined; }
  };
}

const subscribe = (listener: () => void) => watchHeadset(listener);
const noHeadset = () => () => {};
/** Keep the last toolbar shape during a new connection read or a failed poll. */
export const useHeadsetToolsAvailable = (headset: boolean) => useSyncExternalStore(headset ? subscribe : noHeadset, () => !headset || toolsAvailable, () => true);
export function useHeadset(): { status: HeadsetStatus | null; lastRuntime: HeadsetStatus | null; connection: HeadsetConnection; installing: boolean } {
  const current = useSyncExternalStore(subscribe, headsetStatus, () => null);
  useSyncExternalStore(subscribe, () => readStored(CONNECTION_KEY), () => null);
  return { status: current, lastRuntime, connection: headsetConnection(), installing: useSyncExternalStore(subscribe, headsetToolsInstalling, () => false) };
}

/** Why Run cannot start on the headset right now, or null. Unread counts as not ready, so Run never starts on a guess. */
export function headsetBlocker(): string | null {
  if (!status) return 'Looking for a Quest…';
  return status.reason ?? (status.quest ? null : 'No Quest connected');
}
