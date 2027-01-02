import { renderDetail } from '../workflow.js';

/**
 * The microphones of the computer this page runs on, for a library setting of kind `device` with source `audio-input`.
 * Names are read from the browser and kept in memory only: they are never sent to the server, logged or stored here.
 * A browser hides names until a page has been allowed to use the microphone, so `named` is false until it was. The person's
 * own opening of the dropdown asks the browser (askOnOpening), and so does the dropdown's Refresh (refreshAudioInputs);
 * loading the page never does.
 */

export interface AudioInputs {
  /** Loading until the first reading and while Refresh runs: any other reading keeps the last list drawn and the dropdown open. */
  state: 'idle' | 'loading' | 'ready';
  names: string[];
  named: boolean;
  /** Why names stay hidden: the person refused the browser's question, or closed it and is asked again at the next opening. */
  refusal: 'refused' | 'closed' | null;
}
let inputs: AudioInputs = { state: 'idle', names: [], named: true, refusal: null };
let asking = false;

/** Microphone permission as the browser tells it without asking; null where it cannot be told. */
async function permission(): Promise<PermissionStatus | null> {
  try { return await navigator.permissions.query({ name: 'microphone' as PermissionName }); } catch { return null; }
}

async function read() {
  try {
    const found = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId !== 'default' && device.deviceId !== 'communications');
    const named = found.filter(device => device.label);
    const shown = !found.length || !!named.length;
    inputs = { state: 'ready', names: [...new Set(named.map(device => device.label))], named: shown, refusal: shown ? null : inputs.refusal };
  } catch { inputs = { state: 'ready', names: [], named: true, refusal: null }; }
  renderDetail();
}

/** The current list; the first call, and every change of the computer's devices or of the page's permission, reads it again. */
export function audioInputs(): AudioInputs {
  if (inputs.state === 'idle') {
    inputs = { ...inputs, state: 'loading' };
    navigator.mediaDevices?.addEventListener?.('devicechange', () => { void read(); });
    void permission().then(status => {
      if (status?.state === 'denied') inputs = { ...inputs, refusal: 'refused' };
      status?.addEventListener('change', () => { inputs = { ...inputs, refusal: status.state === 'denied' ? 'refused' : null }; void read(); });
      return read();
    });
  }
  return inputs;
}

/** Opens the microphone, reads the names it lets the browser show, and closes it at once. */
async function askForNames() {
  if (asking || inputs.named || inputs.refusal === 'refused') return;
  asking = true;
  inputs = { ...inputs, refusal: null };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try { await read(); } finally { stream.getTracks().forEach(track => track.stop()); }
  } catch {
    // A refused question leaves the permission denied; one the person only closed is asked again at the next opening.
    inputs = { ...inputs, state: 'ready', refusal: (await permission())?.state === 'denied' ? 'refused' : 'closed' };
    renderDetail();
  } finally { asking = false; }
}

/**
 * The dropdown's Refresh: while the names are hidden and the browser may still ask, also after the person closed its
 * question, it asks for the microphone and then reads the list; otherwise it only reads the list again. After a refusal the
 * browser asks no more, so the line under the dropdown keeps saying how to allow it. The dropdown shows Refreshing meanwhile.
 */
export async function refreshAudioInputs() {
  if (asking) return;
  inputs = { ...inputs, state: 'loading' };
  renderDetail();
  if (!inputs.named && inputs.refusal !== 'refused') await askForNames(); else await read();
}

const OPENING_KEYS = ['ArrowDown', 'ArrowUp', 'Enter', ' '];

/**
 * The dropdown's handler for a click or key that opens it: while names are hidden, the browser asks the person at that
 * moment, and the open list fills with the names once they allow it.
 */
export function askOnOpening(event: { type: string; key?: string; target: EventTarget | null }) {
  const button = (event.target as Element | null)?.closest?.('.dropdown-btn');
  if (!button || button.getAttribute('aria-expanded') === 'true' || event.type === 'keydown' && !OPENING_KEYS.includes(event.key ?? '')) return;
  void askForNames();
}

/** Why the list holds no names and how to show them, as the line under the dropdown says it. */
export const REFUSAL_HINTS = {
  refused: 'No names: the microphone is blocked. Allow it from the address bar.',
  closed: 'No names until the microphone is allowed. Open the list to allow it.',
} as const;
