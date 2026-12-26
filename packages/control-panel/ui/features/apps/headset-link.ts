// The Quest a Headset Run starts the app on: which connection the person chose, and what the panel last read from adb.
// The connection is saved in this browser like Dev server, never in a preset or the app.
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../shared/storage.ts';

export type HeadsetConnection = 'cable' | 'wifi';
/**
 * `problem`: the reason is something to fix before any Quest can be found or used, shown in the open under Platform.
 * `setup`: Headset setup's platform-tools step, which the Run tab offers to install while no adb is installed.
 */
export interface HeadsetStatus { tools: boolean; quest: { name: string; transport: 'usb' | 'wifi' } | null; reason: string | null; problem: boolean; setup?: HeadsetToolsSetup }
export interface HeadsetToolsSetup { label: string; detail?: string; termsUrl?: string; deviceRuntime?: string }

export const CONNECTION_KEY = 'xrb.headset.connection';
const POLL_MS = 3_000;

export const headsetConnection = (): HeadsetConnection => (readStored(CONNECTION_KEY) === 'wifi' ? 'wifi' : 'cable');

let status: HeadsetStatus | null = null, reading: Promise<void> | null = null, timer: ReturnType<typeof setInterval> | undefined;
let installing = false;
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
    if (connection === headsetConnection()) status = next;
  }, (error: Error) => {
    if (connection === headsetConnection()) status = { tools: true, quest: null, reason: error.message, problem: false };
  }).finally(() => { reading = null; notify(); });
}

export function setHeadsetConnection(connection: HeadsetConnection): void {
  writeStored(CONNECTION_KEY, connection);
  status = null; notify();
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
export function useHeadset(): { status: HeadsetStatus | null; connection: HeadsetConnection; installing: boolean } {
  const current = useSyncExternalStore(subscribe, headsetStatus, () => null);
  useSyncExternalStore(subscribe, () => readStored(CONNECTION_KEY), () => null);
  return { status: current, connection: headsetConnection(), installing: useSyncExternalStore(subscribe, headsetToolsInstalling, () => false) };
}

/** Why Run cannot start on the headset right now, or null. Unread counts as not ready, so Run never starts on a guess. */
export function headsetBlocker(): string | null {
  if (!status) return 'Looking for a Quest…';
  return status.reason ?? (status.quest ? null : 'No Quest connected');
}
