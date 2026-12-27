// The Quest a Headset Run starts the app on: which connection the person chose, and what the panel last read from adb.
// The connection is saved in this browser like Dev server, never in a preset or the app.
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../shared/storage.ts';
import type { HeadsetStatus } from '../../../src/headset-adb.ts';

export type HeadsetConnection = 'cable' | 'wifi';
export type { HeadsetStatus } from '../../../src/headset-adb.ts';

export const CONNECTION_KEY = 'xrb.headset.connection';
const POLL_MS = 3_000;
const CHECKING_NOTICE_DELAY_MS = 300;
// The panel shares device readings for one second; a confirming read must not reuse that answer.
const CONFIRM_AFTER_MS = 1_050;

export const headsetConnection = (): HeadsetConnection => (readStored(CONNECTION_KEY) === 'wifi' ? 'wifi' : 'cable');

let status: HeadsetStatus | null = null, epoch = 0, timer: ReturnType<typeof setInterval> | undefined;
let reading: { epoch: number; work: Promise<void> } | undefined;
let installation: { deviceId?: string; checking: boolean; success: boolean; confirmAt: number } | null = null;
let installTicket: symbol | undefined;
let removalCheck: { deviceId?: string; confirmAt: number } | null = null;
let toolsAvailable = true;
let lastRuntime: HeadsetStatus | null = null;
let reportChecking = false, checkingTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of [...listeners]) listener(); };
function updateCheckingNotice() {
  const unknown = listeners.size > 0 && (!status || (status.servicesAbsent && status.servicesRecovery !== 'restart' && !lastRuntime));
  if (!unknown) { clearTimeout(checkingTimer); checkingTimer = undefined; reportChecking = false; }
  else if (!checkingTimer && !reportChecking) checkingTimer = setTimeout(() => { checkingTimer = undefined; reportChecking = true; notify(); }, CHECKING_NOTICE_DELAY_MS);
}

/**
 * Reads the device again; a read in progress is shared. A failed read shows its message as the reason Run is off, in the
 * tooltip only: a read fails while the panel restarts, and that must not flash a warning.
 */
export function refreshHeadsetStatus(): Promise<void> {
  const connection = headsetConnection(), started = epoch;
  if (reading?.epoch === started) return reading.work;
  updateCheckingNotice();
  const current = () => started === epoch && connection === headsetConnection();
  const work = fetch(`/api/headset/device?connection=${connection}`).then(async response => {
    if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? `The panel answered ${response.status}`);
    return await response.json() as HeadsetStatus;
  }).then((next: HeadsetStatus) => {
    if (!current()) return;
    const wasInstalling = !!installation;
    if (installation) {
      if (installation.deviceId && installation.deviceId !== next.deviceId && !next.servicesAbsent) installation = null;
      else if (!installation.checking) return;
      else if (installation.success && !next.servicesAbsent && (installation.deviceId ? !!next.setup?.deviceRuntime : !next.tools)) {
        if (!installation.confirmAt) { installation.confirmAt = Date.now() + CONFIRM_AFTER_MS; return; }
        if (Date.now() < installation.confirmAt) return;
        installation = null;
      } else if (installation.success && next.servicesAbsent && next.servicesRecovery !== 'restart') return;
      else installation = null;
    }
    // A runtime removed outside the panel (or removed adb tools) should show Install only once, not on one stray lookup.
    const removed = !wasInstalling && !next.servicesAbsent && !!status && !status.problem && (
      !next.tools && status.tools || !!next.setup?.deviceRuntime && next.deviceId === status.deviceId);
    if (removed) {
      if (!removalCheck || removalCheck.deviceId !== next.deviceId) {
        removalCheck = { deviceId: next.deviceId, confirmAt: Date.now() + CONFIRM_AFTER_MS };
        return;
      }
      if (Date.now() < removalCheck.confirmAt) return;
    }
    removalCheck = null;
    if (!next.servicesAbsent) lastRuntime = next.deviceId ? next : null;
    else if (next.deviceId !== lastRuntime?.deviceId) lastRuntime = null;
    toolsAvailable = next.tools;
    status = next;
  }, (error: Error) => {
    if (!current()) return;
    if (installation) {
      if (installation.checking && !installation.success) installation = null;
      return; // A transport failure does not say whether an install succeeded.
    }
    status = { tools: true, quest: null, reason: error.message, problem: false };
  }).finally(() => {
    if (reading?.work === work) reading = undefined;
    if (current()) { updateCheckingNotice(); notify(); }
  });
  reading = { epoch: started, work };
  return work;
}

export function setHeadsetConnection(connection: HeadsetConnection): void {
  writeStored(CONNECTION_KEY, connection);
  epoch++; installation = null; removalCheck = null;
  status = lastRuntime = null; clearTimeout(checkingTimer); checkingTimer = undefined; reportChecking = false;
  updateCheckingNotice(); notify();
  void refreshHeadsetStatus();
}

export const headsetStatus = (): HeadsetStatus | null => status;

/** Keep the initial Install row until a read started after a terminal job state can replace it. */
export function markHeadsetToolsInstalling(running: true): symbol;
export function markHeadsetToolsInstalling(running: false, success: boolean, ticket: symbol): Promise<void>;
export function markHeadsetToolsInstalling(running: boolean, success = false, ticket?: symbol): symbol | Promise<void> {
  if (!running) return finishInstall(success, ticket);
  epoch++; removalCheck = null;
  installation = { deviceId: status?.setup?.deviceRuntime, checking: false, success: false, confirmAt: 0 };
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

/** Watches the device while someone looks at a Headset Run; the first watcher reads at once, the last one stops the polling. */
export function watchHeadset(onChange: () => void): () => void {
  listeners.add(onChange);
  if (listeners.size === 1) { void refreshHeadsetStatus(); timer = setInterval(() => void refreshHeadsetStatus(), POLL_MS); }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) { clearInterval(timer); timer = undefined; updateCheckingNotice(); }
  };
}

const subscribe = (listener: () => void) => watchHeadset(listener);
const noHeadset = () => () => {};
/** Keep the last toolbar shape during a new connection read or a failed poll. */
export const useHeadsetToolsAvailable = (headset: boolean) => useSyncExternalStore(headset ? subscribe : noHeadset, () => !headset || toolsAvailable, () => true);
const showingHeadsetCheck = () => reportChecking;
export function useHeadset(): { status: HeadsetStatus | null; lastRuntime: HeadsetStatus | null; connection: HeadsetConnection; installing: boolean; showChecking: boolean } {
  const current = useSyncExternalStore(subscribe, headsetStatus, () => null);
  useSyncExternalStore(subscribe, () => readStored(CONNECTION_KEY), () => null);
  return { status: current, lastRuntime, connection: headsetConnection(), installing: useSyncExternalStore(subscribe, headsetToolsInstalling, () => false),
    showChecking: useSyncExternalStore(subscribe, showingHeadsetCheck, () => false) };
}

/** Why Run cannot start on the headset right now, or null. Unread counts as not ready, so Run never starts on a guess. */
export function headsetBlocker(): string | null {
  if (!status) return 'Looking for a Quest…';
  return status.reason ?? (status.quest ? null : 'No Quest connected');
}
