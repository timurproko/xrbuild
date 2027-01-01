// The Quest a Headset Run starts the app on: which connection the person chose, and what the panel last read from adb.
// The connection is saved in this browser like Dev server, never in a preset or the app.
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../shared/storage.ts';
import { HEADSET_USB_UNREAD } from '../../shared/models/headset-notices.ts';
import type { HeadsetStatus } from '../../../src/headset-adb.ts';

export type HeadsetConnection = 'cable' | 'wifi';
export type { HeadsetStatus } from '../../../src/headset-adb.ts';

export const CONNECTION_KEY = 'xrb.headset.connection';
const POLL_MS = 3_000;
const READ_TIMEOUT_MS = 15_000;
// The Disconnected press may restart adb's server or the Quest's adb and wait for the Quest to come back.
const PRESS_TIMEOUT_MS = 35_000;
// The panel shares device readings for one second; a confirming read must not reuse that answer.
const CONFIRM_AFTER_MS = 1_050;

export const headsetConnection = (): HeadsetConnection => (readStored(CONNECTION_KEY) === 'wifi' ? 'wifi' : 'cable');

let status: HeadsetStatus | null = null, epoch = 0, timer: ReturnType<typeof setInterval> | undefined;
let reading: { epoch: number; work: Promise<void> } | undefined;
let installation: { checking: boolean; success: boolean; confirmAt: number } | null = null;
let installTicket: symbol | undefined, runtimeTicket: symbol | undefined;
let removalCheckAt = 0;
let missedCablePoll = false;
let toolsAvailable = true;
let cableRefreshing = false;
let cableRefreshNotice: string | null = null;
let cableRefreshWork: Promise<void> | undefined;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of [...listeners]) listener(); };

/** Bound the entire read, including the response body, so one stalled request cannot block later polls. */
async function readDevice(connection: HeadsetConnection, fresh = false, manual = false): Promise<HeadsetStatus> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The headset connection check timed out'));
      controller.abort();
    }, manual ? PRESS_TIMEOUT_MS : READ_TIMEOUT_MS);
  });
  const request = fetch(manual ? '/api/headset/device/refresh' : `/api/headset/device?connection=${connection}${fresh ? '&fresh=1' : ''}`, { signal: controller.signal, ...(manual ? { method: 'POST' } : {}) }).then(async response => {
    if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? `The panel answered ${response.status}`);
    return await response.json() as HeadsetStatus;
  });
  try { return await Promise.race([request, timeout]); }
  finally { clearTimeout(timer!); }
}

/**
 * A failed panel request is not an ADB inventory. Give an already confirmed cable link one poll to answer before
 * treating repeated request failures as unavailable; a completed ADB diagnosis still takes effect immediately.
 */
export function refreshHeadsetStatus(fresh = false): Promise<void> {
  const connection = headsetConnection(), started = epoch;
  if (connection === 'cable' && cableRefreshing && cableRefreshWork) return cableRefreshWork;
  if (reading?.epoch === started) return reading.work;
  const current = () => started === epoch && connection === headsetConnection();
  const work = readDevice(connection, fresh).then(next => {
    if (!current()) return;
    missedCablePoll = false;
    const wasInstalling = !!installation;
    if (installation) {
      if (!installation.checking) return;
      if (installation.success && !next.tools) {
        if (!installation.confirmAt) { installation.confirmAt = Date.now() + CONFIRM_AFTER_MS; return; }
        if (Date.now() < installation.confirmAt) return;
      }
      installation = null;
    }
    // Removed PC tools should show Install again, but not on one stray reading.
    if (!wasInstalling && status?.tools && !status.problem && !next.tools) {
      if (!removalCheckAt) { removalCheckAt = Date.now() + CONFIRM_AFTER_MS; return; }
      if (Date.now() < removalCheckAt) return;
    }
    removalCheckAt = 0;
    toolsAvailable = next.tools;
    if (connection === 'cable' && next.reason?.startsWith('adb could not list devices:')) {
      status = { ...next, quest: status?.quest ?? null, reason: 'Could not check the USB connection. Try again.' };
    } else {
      status = next;
      if (next.quest) cableRefreshNotice = null;
    }
  }, (error: Error) => {
    if (!current()) return;
    if (installation) {
      if (installation.checking && !installation.success) installation = null;
      return; // A transport failure does not say whether an install succeeded.
    }
    if (connection === 'cable' && status?.quest && !status.problem && !missedCablePoll) {
      missedCablePoll = true;
      return;
    }
    status = { tools: true, quest: connection === 'cable' ? status?.quest ?? null : null, reason: error.message, problem: true };
  }).finally(() => {
    if (reading?.work === work) reading = undefined;
    if (current()) notify();
  });
  reading = { epoch: started, work };
  return work;
}

export function refreshCableConnection(): Promise<void> {
  if (cableRefreshWork) return cableRefreshWork;
  if (headsetConnection() !== 'cable') return Promise.resolve();
  const started = ++epoch;
  cableRefreshing = true; cableRefreshNotice = null; notify();
  const current = () => started === epoch && headsetConnection() === 'cable';
  const work = readDevice('cable', false, true).then(next => {
    if (!current()) return;
    status = next;
    toolsAvailable = next.tools;
    if (!next.quest && !next.problem) cableRefreshNotice = next.usbNotice ?? HEADSET_USB_UNREAD;
    else if (!next.quest && next.reason?.startsWith('adb could not list devices:')) {
      status = { ...next, problem: false };
      cableRefreshNotice = 'Could not check the USB connection. Try again.';
    }
  }, () => {
    if (current()) cableRefreshNotice = 'Could not check the USB connection. Try again.';
  }).finally(() => {
    if (cableRefreshWork === work) cableRefreshWork = undefined;
    if (current()) { cableRefreshing = false; notify(); }
  });
  cableRefreshWork = work;
  return work;
}

export function setHeadsetConnection(connection: HeadsetConnection): void {
  writeStored(CONNECTION_KEY, connection);
  epoch++; installation = null; removalCheckAt = 0; missedCablePoll = false; cableRefreshing = false; cableRefreshNotice = null; cableRefreshWork = undefined;
  status = null;
  notify();
  void refreshHeadsetStatus(connection === 'cable');
}

export const headsetStatus = (): HeadsetStatus | null => status;

/** Keep the initial Install row until a read started after a terminal job state can replace it. */
export function markHeadsetToolsInstalling(running: true): symbol;
export function markHeadsetToolsInstalling(running: false, success: boolean, ticket: symbol): Promise<void>;
export function markHeadsetToolsInstalling(running: boolean, success = false, ticket?: symbol): symbol | Promise<void> {
  if (!running) return finishInstall(success, ticket);
  epoch++; removalCheckAt = 0;
  installation = { checking: false, success: false, confirmAt: 0 };
  installTicket = Symbol('headset install');
  notify(); return installTicket;
}
async function finishInstall(success: boolean, ticket?: symbol) {
  if (ticket !== installTicket) return;
  installTicket = undefined;
  const pending = installation;
  if (pending) { pending.checking = true; pending.success = success; }
  // Reads that were underway when the job ended must not decide what to show next.
  epoch++;
  await refreshHeadsetStatus();
  if (pending && installation === pending && pending.confirmAt) {
    await new Promise(resolve => setTimeout(resolve, Math.max(0, pending.confirmAt - Date.now())));
    if (installation === pending) await refreshHeadsetStatus();
  }
}
const headsetToolsInstalling = () => !!installation;
export const headsetRuntimeInstalling = () => !!runtimeTicket;
export function beginHeadsetRuntimeInstall(): symbol | undefined {
  if (runtimeTicket) return undefined;
  runtimeTicket = Symbol('headset runtime install');
  notify(); return runtimeTicket;
}
export async function finishHeadsetRuntimeInstall(ticket: symbol): Promise<void> {
  if (runtimeTicket !== ticket) return;
  epoch++; // do not let an older read restore the missing-runtime row
  await refreshHeadsetStatus();
  runtimeTicket = undefined; notify();
}

/** Watches the device while someone looks at a Headset Run; the first watcher reads at once, the last one stops the polling. */
export function watchHeadset(onChange: () => void): () => void {
  listeners.add(onChange);
  if (listeners.size === 1) { void refreshHeadsetStatus(); timer = setInterval(() => void refreshHeadsetStatus(), POLL_MS); }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) {
      clearInterval(timer); timer = undefined;
      // Selecting Headset again needs a fresh result, not a reading from before polling stopped.
      if (!installation) { epoch++; status = null; removalCheckAt = 0; missedCablePoll = false; }
    }
  };
}

const subscribe = (listener: () => void) => watchHeadset(listener);
const noHeadset = () => () => {};
/** Keep the last toolbar shape during a new connection read or a failed poll. */
export const useHeadsetToolsAvailable = (headset: boolean) => useSyncExternalStore(headset ? subscribe : noHeadset, () => !headset || toolsAvailable, () => true);
export function useHeadset(): { status: HeadsetStatus | null; connection: HeadsetConnection; installing: boolean; runtimeInstalling: boolean; cableRefreshing: boolean; cableRefreshNotice: string | null } {
  const current = useSyncExternalStore(subscribe, headsetStatus, () => null);
  useSyncExternalStore(subscribe, () => readStored(CONNECTION_KEY), () => null);
  return { status: current, connection: headsetConnection(), installing: useSyncExternalStore(subscribe, headsetToolsInstalling, () => false),
    runtimeInstalling: useSyncExternalStore(subscribe, headsetRuntimeInstalling, () => false),
    cableRefreshing: useSyncExternalStore(subscribe, () => cableRefreshing, () => false),
    cableRefreshNotice: useSyncExternalStore(subscribe, () => cableRefreshNotice, () => null) };
}

/**
 * Why Run cannot start on the headset right now, or null. Unread counts as not ready, so Run never starts on a guess. A
 * remembered Wi-Fi Quest that is not answering does not block: Play waits for it.
 */
export function headsetBlocker(): string | null {
  if (!status) return 'Looking for a Quest…';
  if (status.waiting) return null;
  return status.reason ?? (status.quest ? null : 'No Quest connected');
}
