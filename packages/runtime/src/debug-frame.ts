// The `core.frame` debug topic: the page's frame rate, frame time, average and 1% / 0.1% lows over the last 1024
// frames, render time and hand latency, sent four times a second. Sampling runs only while some client watches the
// topic: unwatched, a frame costs one boolean check and nothing is kept or sent.
import type { DebugData, DebugDeclaration } from './protocol.ts';

export const FRAME_TOPIC = 'core.frame';
/** Frame times kept for the average and the lows. */
export const FRAME_WINDOW = 1024;
/** Data is sent this often while watched, ms (four times a second). */
export const FRAME_SEND_MS = 250;

export const FRAME_DECLARATION: DebugDeclaration = {
  op: 'declare', topic: FRAME_TOPIC, title: 'Performance', group: 'Performance', kind: 'metrics',
  fields: [
    { key: 'fps', label: 'Render, fps', unit: 'fps', good: 57, warn: 30 },
    { key: 'frameMs', label: 'Frame time', unit: 'ms', good: 17.5, warn: 33.4 },
    { key: 'avgFps', label: 'Average', unit: 'fps', good: 57, warn: 30 },
    { key: 'low1', label: '1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'low01', label: '0.1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'renderMs', label: 'Render time', unit: 'ms', good: 8, warn: 16 },
    { key: 'latencyMs', label: 'Hand latency', unit: 'ms', good: 30, warn: 60 },
    { key: 'displayMs', label: 'Hand to display', unit: 'ms', good: 60, warn: 100 },
    { key: 'handDrops', label: 'Hand drops' },
  ],
};

/** Ring buffer of the last 1024 frame times (ms); no allocation per frame. */
export class FrameTimes {
  private readonly times: Float64Array;
  private readonly scratch: Float64Array;
  private next = 0;
  count = 0;

  constructor(capacity = FRAME_WINDOW) {
    this.times = new Float64Array(capacity);
    this.scratch = new Float64Array(capacity);
  }

  push(ms: number): void {
    this.times[this.next] = ms;
    this.next = (this.next + 1) % this.times.length;
    if (this.count < this.times.length) this.count++;
  }

  clear(): void {
    this.next = 0;
    this.count = 0;
  }

  /** 1000 / mean frame time; null without frames. */
  averageFps(): number | null {
    if (!this.count) return null;
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.times[i];
    return sum > 0 ? 1000 / sum * this.count : null;
  }

  /**
   * 1000 / mean of the slowest `fraction` of the kept frame times: floor(count * fraction) frames, at least one.
   * `low(0.01)` is the 1% low, `low(0.001)` the 0.1% low. Null without frames.
   */
  low(fraction: number): number | null {
    if (!this.count) return null;
    const sorted = this.scratch.subarray(0, this.count);
    sorted.set(this.times.subarray(0, this.count));
    sorted.sort();
    const n = Math.max(1, Math.floor(this.count * fraction));
    let sum = 0;
    for (let i = this.count - n; i < this.count; i++) sum += sorted[i];
    return sum > 0 ? 1000 / (sum / n) : null;
  }
}

/** The channel surface the publisher uses (HostChannel, or a fake in tests). */
export interface FrameTopicChannel {
  sendDebug(op: DebugDeclaration | DebugData): boolean;
  onDebugWatched(fn: (topics: ReadonlySet<string>) => void): () => void;
  readonly debugWatched: ReadonlySet<string>;
}

export interface FrameTopicOptions {
  /** host clock (the `t` of every data message) */
  hostNow: () => number;
  /** hand capture-to-page latency, ms; null without hands */
  latencyMs: () => number | null;
  /** hand camera-frame arrival to display refresh, ms; null while the host gives no measured delay */
  displayMs?: () => number | null;
  /** hand drops over the last minute; null without hands */
  handDrops?: () => number | null;
}

/** Publishes `core.frame` while watched. Call `frame()` once per rendered frame. */
export class FrameTopic {
  /** true while some client watches `core.frame` */
  watched = false;
  readonly times = new FrameTimes();
  private readonly channel: FrameTopicChannel;
  private readonly options: FrameTopicOptions;
  private readonly off: () => void;
  private lastFrameAt = -1;
  private intervalStart = -1;
  private intervalFrames = 0;
  private intervalFrameMs = 0;
  private intervalRenderMs = 0;
  private intervalRenders = 0;

  constructor(channel: FrameTopicChannel, options: FrameTopicOptions) {
    this.channel = channel;
    this.options = options;
    // Kept by the channel and re-sent on every (re)connect.
    channel.sendDebug(FRAME_DECLARATION);
    this.off = channel.onDebugWatched((topics) => this.setWatched(topics.has(FRAME_TOPIC)));
    this.setWatched(channel.debugWatched.has(FRAME_TOPIC));
  }

  /** One rendered frame at page time `now` (ms) whose render call took `renderMs`. */
  frame(now: number, renderMs: number): void {
    if (!this.watched) return;
    if (this.lastFrameAt >= 0) {
      const dt = now - this.lastFrameAt;
      this.times.push(dt);
      this.intervalFrames++;
      this.intervalFrameMs += dt;
    }
    this.lastFrameAt = now;
    this.intervalRenderMs += renderMs;
    this.intervalRenders++;
    if (this.intervalStart < 0) this.intervalStart = now;
    else if (now - this.intervalStart >= FRAME_SEND_MS) this.send(now);
  }

  dispose(): void {
    this.off();
    this.setWatched(false);
  }

  private send(now: number): void {
    const elapsed = now - this.intervalStart;
    const n = this.intervalFrames;
    this.channel.sendDebug({
      op: 'data', topic: FRAME_TOPIC, t: this.options.hostNow(),
      values: {
        fps: n && elapsed > 0 ? round(n * 1000 / elapsed) : null,
        frameMs: n ? round(this.intervalFrameMs / n) : null,
        avgFps: round(this.times.averageFps()),
        low1: round(this.times.low(0.01)),
        low01: round(this.times.low(0.001)),
        renderMs: this.intervalRenders ? round(this.intervalRenderMs / this.intervalRenders) : null,
        latencyMs: round(this.options.latencyMs()),
        displayMs: round(this.options.displayMs?.() ?? null),
        handDrops: this.options.handDrops?.() ?? null,
      },
    });
    this.intervalStart = now;
    this.intervalFrames = 0;
    this.intervalFrameMs = 0;
    this.intervalRenderMs = 0;
    this.intervalRenders = 0;
  }

  private setWatched(watched: boolean): void {
    if (watched === this.watched) return;
    this.watched = watched;
    this.times.clear();
    this.lastFrameAt = -1;
    this.intervalStart = -1;
    this.intervalFrames = 0;
    this.intervalFrameMs = 0;
    this.intervalRenderMs = 0;
    this.intervalRenders = 0;
  }
}

/** Two decimals keep the JSON short; null and non-finite values stay unknown. */
function round(v: number | null): number | null {
  return v === null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
}
