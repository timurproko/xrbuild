// The run channel: binary messages the panel sends to a running host.
import type { Writable } from 'node:stream';
import type { HostStatusLine } from './host-status.ts';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { AppliedPauseCommand, AppliedPauseResult, DeliveredProducer } from './delivered-app-input.ts';

/** Channel message kSetView (native/host/src/host_channel.h): 16-byte header, then u8 stereo. */
export function encodeSetView(stereo: boolean): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(17);
  b[0] = 101;  // kSetView
  b[1] = 1;    // protocol version
  b[16] = stereo ? 1 : 0;
  return b;
}

export function encodeSetCameras(enabled: boolean): Uint8Array<ArrayBuffer> {
  const b = encodeSetView(enabled);
  b[0] = 102;  // kSetCameras
  return b;
}

export function encodeSetProjection(orthographic: boolean): Uint8Array<ArrayBuffer> {
  const b = encodeSetView(orthographic);
  b[0] = 103;  // kSetProjection
  return b;
}

/** Sends one kSetView to the host's channel: a short-lived client like a page would be. */
export function sendSetView(channelUrl: string, stereo: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetView(stereo));
      // Let the frame leave before closing (the server reads and drops the socket otherwise).
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}


export function sendSetCameras(channelUrl: string, enabled: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetCameras(enabled));
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}

export function sendSetProjection(channelUrl: string, orthographic: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetProjection(orthographic));
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}

export function encodeSetPause(paused: boolean): Uint8Array<ArrayBuffer> {
  const b = encodeSetView(paused);
  b[0] = 107;  // kSetPause
  return b;
}

/** Holds or resumes the running page's frame loop: a short-lived channel client like the projection switch. */
export function sendSetPause(channelUrl: string, paused: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.binaryType='arraybuffer';
    ws.onopen = () => { ws.send(encodeSetPause(paused)); };
    ws.onmessage = event => {
      if(!(event.data instanceof ArrayBuffer))return;const bytes=new Uint8Array(event.data);
      if(bytes.length!==17||bytes[0]!==19||bytes[1]!==2||bytes[2]||bytes[3]||bytes[16]!==Number(paused))return;
      clearTimeout(timer);ws.close();resolve();
    };
    ws.onerror = () => { clearTimeout(timer);ws.close();reject(new Error('cannot reach the host channel')); };
  });
}

export const SET_APPLIED_PAUSE = 108, APPLIED_PAUSE_STATUS = 109, PAUSE_APPLIED = 20;
/** The panel's applied-Pause authority: derived from the observation bootstrap token, which the app page never sees.
 * The host drops commands and status queries without it, unanswered, and answers only the sending connection. */
export function appliedPauseAuthority(token: string): string { return createHash('sha256').update('app.applied-pause.v1:' + token).digest('hex'); }
export function encodeAppliedPause(type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object): Uint8Array<ArrayBuffer> {
  const text = Buffer.from(JSON.stringify(value)); if (text.length > 4096) throw new Error('Pause command too large');
  const b = new Uint8Array(16 + text.length); b[0] = type; b[1] = 2; b.set(text, 16); return b;
}
/** One applied-Pause exchange on a short-lived host channel client: resolves with the first kPauseApplied result that
 * `match` accepts (older retained or other commands' results are ignored), rejects when none arrives in time. */
export type AppliedPauseExchange = (channelUrl: string, type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object, match: (result: AppliedPauseResult) => boolean) => Promise<AppliedPauseResult>;
export function exchangeAppliedPause(channelUrl: string, type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object, match: (result: AppliedPauseResult) => boolean, Socket: typeof WebSocket = WebSocket, ms = 3000): Promise<AppliedPauseResult> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host did not report the Pause result within 3 s')); }, ms);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { ws.send(encodeAppliedPause(type, value)); };
    ws.onmessage = event => {
      if (!(event.data instanceof ArrayBuffer)) return; const bytes = new Uint8Array(event.data);
      if (bytes.length < 17 || bytes.length > 16 + 32768 || bytes[0] !== PAUSE_APPLIED || bytes[1] !== 2) return;
      let result: AppliedPauseResult; try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(16))); } catch { return; }
      if (!result || typeof result !== 'object' || result.kind !== 'control' || !match(result)) return;
      clearTimeout(timer); ws.close(); resolve(result);
    };
    ws.onerror = () => { clearTimeout(timer); ws.close(); reject(new Error('cannot reach the host channel')); };
  });
}
/** Host-applied Pause for a run whose delivered-input observer hook owns Pause. State changes only from receipts. */
export interface AppliedPauseRun { producer: DeliveredProducer; authority: string; runEpoch: string; documentEpoch: string | null; sourceEpoch: string | null; revision: number; commandId: string | null; paused: boolean; pending: AppliedPauseCommand | null }


/** Writes one frame-governor command to the host's stdin and waits until the host reports it applied (or fails after 3 s). */
export function confirmGovernorCommand(runner: EventEmitter, pipe: Writable, command: string, current: () => boolean,
  applied: (status: HostStatusLine) => boolean): Promise<HostStatusLine> {
  return new Promise<HostStatusLine>((resolve, reject) => {
    const finish = (error?: Error, status?: HostStatusLine) => {
      clearTimeout(timer);
      runner.off('status', reported);
      runner.off('state', changed);
      pipe.off('error', finish);
      if (error) reject(error);
      else resolve(status!);
    };
    const changed = () => { if (!current()) finish(new Error('The desktop run ended')); };
    const reported = (status: HostStatusLine) => {
      if (!current()) return changed();
      if (applied(status) && status.pageFpsCap === 60) finish(undefined, status);
    };
    const timer = setTimeout(() => finish(new Error('The host did not confirm Sync render with tracking')), 3000);
    runner.on('status', reported);
    runner.on('state', changed);
    pipe.once('error', finish);
    pipe.write(command);
  });
}
