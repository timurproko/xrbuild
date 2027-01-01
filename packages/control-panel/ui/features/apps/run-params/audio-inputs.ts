import { renderDetail } from '../workflow.js';

/**
 * The microphones of the computer this page runs on, for a library setting of kind `device` with source `audio-input`.
 * Names are read from the browser and kept in memory only: they are never sent to the server, logged or stored here.
 * A browser hides names until a page has been allowed to use the microphone, so `named` is false until it was.
 */

/** The value that makes the dropdown ask the browser to show device names instead of choosing a device. */
export const SHOW_DEVICE_NAMES = 'show-device-names';

export interface AudioInputs { state: 'idle' | 'loading' | 'ready'; names: string[]; named: boolean }
let inputs: AudioInputs = { state: 'idle', names: [], named: true };

async function read() {
  inputs = { ...inputs, state: 'loading' };
  queueMicrotask(() => renderDetail());
  try {
    const found = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId !== 'default' && device.deviceId !== 'communications');
    const named = found.filter(device => device.label);
    inputs = { state: 'ready', names: [...new Set(named.map(device => device.label))], named: !found.length || !!named.length };
  } catch { inputs = { state: 'ready', names: [], named: true }; }
  renderDetail();
}

/** The current list; the first call, and every change of the computer's devices, reads it again. */
export function audioInputs(): AudioInputs {
  if (inputs.state === 'idle') {
    inputs = { ...inputs, state: 'loading' };
    navigator.mediaDevices?.addEventListener?.('devicechange', () => { void read(); });
    void read();
  }
  return inputs;
}

/** Opens the microphone once and closes it at once, which is what makes the browser show device names. */
export async function allowAudioInputNames() {
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(track => track.stop()); } catch { /* refused: the list stays unnamed */ }
  await read();
}
