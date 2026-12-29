import { isPanelNetworkError } from './models/panel-availability.ts';

// A server reports retirement separately from a plugin's own 404 (such as a deleted key).
export class ExtensionGap extends Error {
  status = 503;
  constructor(method, recovery = null) {
    super(method === 'GET' ? 'Reconnecting.' : 'Not saved. Try again.');
    this.recovery = recovery === 'restart' ? 'restart' : null;
  }
}

const gaps = new Map(), listeners = new Set();
const notify = () => { for (const listener of listeners) listener(); };
export const extensionGap = owner => gaps.get(owner) ?? null;
export function watchExtensionGaps(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function extensionAnswered(owner) { if (gaps.delete(owner)) notify(); }
export function extensionFailed(owner, method, error) {
  const gap = error instanceof ExtensionGap ? error : isPanelNetworkError(error) ? new ExtensionGap(method) : null;
  if (!gap) return error;
  const before = gaps.get(owner), recovery = gap.recovery ?? before?.recovery ?? null;
  if (!before || before.recovery !== recovery) { gaps.set(owner, { since: before?.since ?? Date.now(), recovery }); notify(); }
  return gap;
}

export function extensionResponseError(method, status, data) {
  if (data?.details?.code === 'panel-extension-unavailable' || status === 503 && data?.details?.code !== 'panel-extension-operation') {
    return new ExtensionGap(method, data?.details?.recovery);
  }
  const error = new Error(typeof data?.error === 'string' && data.error ? data.error : `The plugin answered ${status}`);
  error.status = status;
  return error;
}