// The Browser and Headset hand stream a Recorder take reads. It carries what the session's XRHand reports, joint by joint,
// in the virtual panel's frame: the page's own frame clock, a validity flag per joint, and explicit gaps. It carries no
// tracker confidence and no gesture, because WebXR provides neither; the native hand path's values are never inferred.
import { managedSettingsEndpoint } from './component-settings-client.ts';
import type { Vec3 } from './protocol.ts';
import { XR_JOINTS, classifySource, sessionSources, type VirtualPanel, type XrFrameLike, type XrSide } from './webxr.ts';

export interface StreamJoint { valid: boolean; position: Vec3 | null; radius?: number; emulated?: boolean }
export interface StreamHand { handedness: 'left' | 'right'; joints: StreamJoint[] }
export interface StreamSample { sequence: number; captureTimeMs: number; frameEpoch: number; hands: StreamHand[] }
export interface StreamGap { gap: { sequence: number; throughSequence: number; reason: string } }
export type StreamItem = StreamSample | StreamGap;

/** Samples a post carries and a queue keeps before the oldest are dropped as one explicit gap; both bound the panel's request body. */
export const STREAM_BATCH = 64;
export const STREAM_QUEUE = 240;
const HEARTBEAT_MS = 500;
const FLUSH_MS = 100;
const NO_SIDES: ReadonlySet<XrSide> = new Set();

/** Every XRHand of the session, left then right, with each of the 21 joints marked valid only when it has a pose this frame. */
export function readStreamHands(frame: XrFrameLike, space: unknown, panel: VirtualPanel, held: ReadonlySet<XrSide> = NO_SIDES): StreamHand[] {
  const bySide = new Map<'left' | 'right', StreamHand>();
  for (const { source } of sessionSources(frame.session)) {
    const side = source.handedness;
    if (classifySource(source) !== 'hand' || (side !== 'left' && side !== 'right') || held.has(side) || bySide.has(side)) continue;
    const joints = XR_JOINTS.map((name): StreamJoint => {
      const joint = source.hand!.get(name);
      const pose = joint ? frame.getJointPose?.(joint, space) : null;
      if (!pose) return { valid: false, position: null };
      const out: StreamJoint = { valid: true, position: panel.pointToPanel(pose.transform.position) };
      if (typeof pose.radius === 'number' && Number.isFinite(pose.radius) && pose.radius >= 0) out.radius = pose.radius;
      if (pose.emulatedPosition === true) out.emulated = true;
      return out;
    });
    bySide.set(side, { handedness: side, joints });
  }
  return (['left', 'right'] as const).flatMap(side => bySide.get(side) ?? []);
}

/** `crypto.randomUUID` exists only in secure contexts, and a headset page is often served over plain http; the id only has to tell one page's stream from another's. */
function streamId(): string {
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto?.getRandomValues === 'function') crypto.getRandomValues(bytes); else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface Options { now?: () => number; fetch?: typeof fetch; heartbeatMs?: number; flushMs?: number }

/**
 * Reports the stream's state to the panel and, while the panel asks for it (a Recorder take is open), its samples. Every
 * frame is numbered whether or not it is sent, so the panel sees a lost span as a gap and never as a quiet stretch.
 */
export class WebXrHandStream {
  private readonly endpoint: URL | null;
  private readonly stream = streamId();
  private readonly now: () => number;
  private readonly send: typeof fetch;
  private readonly heartbeatMs: number;
  private readonly flushMs: number;
  private sequence = 0;
  private queue: StreamItem[] = [];
  private record = false;
  private enabled = false;
  private active = false;
  private latest: { sequence: number; captureTimeMs: number; hands: number; complete: number } | null = null;
  private verifiedMs: number | null = null;
  private clock: { sentMs: number; receivedMs: number; panelMs: number } | null = null;
  private lastPost = Number.NEGATIVE_INFINITY;
  private busy = false;
  private retired = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(href: string, options: Options = {}) {
    this.endpoint = managedSettingsEndpoint(href, '/api/app-hands');
    this.now = options.now ?? (() => performance.now());
    this.send = options.fetch ?? ((...args) => fetch(...args));
    this.heartbeatMs = options.heartbeatMs ?? HEARTBEAT_MS;
    this.flushMs = options.flushMs ?? FLUSH_MS;
  }

  /** One headset frame. `enabled` false is Hands switched off for the run: the frame is not sampled. */
  sample(frame: XrFrameLike, space: unknown, panel: VirtualPanel, timeMs: number, enabled: boolean, held: ReadonlySet<XrSide> = NO_SIDES): void {
    if (!this.endpoint || this.retired) return;
    this.active = true;
    this.enabled = enabled;
    this.timer ??= setInterval(() => this.tick(), Math.min(this.flushMs, this.heartbeatMs));
    if (!enabled) { this.latest = null; return; }
    const hands = readStreamHands(frame, space, panel, held), sequence = ++this.sequence, complete = hands.filter(h => h.joints.every(j => j.valid)).length;
    this.latest = { sequence, captureTimeMs: timeMs, hands: hands.length, complete };
    if (complete) this.verifiedMs = timeMs;
    if (this.record) this.enqueue({ sequence, captureTimeMs: timeMs, frameEpoch: panel.epoch, hands });
  }

  /** The immersive session ended: tell the panel once, then stop reporting until the next session. */
  end(): void {
    if (!this.endpoint || !this.active) return;
    this.active = false; this.latest = null; this.verifiedMs = null;
    this.stopTimer();
    void this.post();
  }

  dispose(): void { this.retired = true; this.queue = []; this.stopTimer(); }

  private stopTimer(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private enqueue(item: StreamItem): void {
    this.queue.push(item);
    if (this.queue.length <= STREAM_QUEUE) return;
    // A full queue loses its oldest samples as one named gap, never silently.
    const dropped = this.queue.splice(0, this.queue.length - STREAM_QUEUE + 1), first = dropped[0]!, last = dropped.at(-1)!;
    const from = 'gap' in first ? first.gap.sequence : first.sequence, through = 'gap' in last ? last.gap.throughSequence : last.sequence;
    this.queue.unshift({ gap: { sequence: from, throughSequence: through, reason: 'page-upload-overflow' } });
  }

  private tick(): void {
    const wait = this.record && this.queue.length ? this.flushMs : this.heartbeatMs;
    if (this.now() - this.lastPost >= wait) void this.post();
  }

  private async post(): Promise<void> {
    if (this.busy || this.retired || !this.endpoint) return;
    this.busy = true;
    const items = this.queue.splice(0, STREAM_BATCH), sentMs = this.now();
    this.lastPost = sentMs;
    try {
      const response = await this.send(this.endpoint, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(2000),
        body: JSON.stringify({ version: 1, stream: this.stream, handsEnabled: this.enabled, sessionActive: this.active, latest: this.latest, verifiedMs: this.verifiedMs, ...(this.clock ? { clock: this.clock } : {}), items }) });
      const receivedMs = this.now();
      if (response.status === 404 || response.status === 410) { this.retired = true; this.queue = []; this.stopTimer(); return; }
      if (!response.ok) throw new Error('rejected');
      const answer = await response.json() as { record?: unknown; panelNowMs?: unknown };
      this.record = answer.record === true;
      if (typeof answer.panelNowMs === 'number' && Number.isFinite(answer.panelNowMs)) this.clock = { sentMs, receivedMs, panelMs: answer.panelNowMs };
    } catch {
      // The panel did not take this batch; it goes back in front so the panel sees them in order, or as a gap if the queue overflows.
      const later = this.queue.splice(0);
      for (const item of [...items, ...later]) this.enqueue(item);
    } finally { this.busy = false; }
  }
}
