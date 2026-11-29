// The `core.renderer` debug topic: the three.js renderer's draw calls and triangles per frame, summed over every eye
// pass, its geometry, texture and shader program counts and the eye size, sent four times a second. Counting runs only
// while some client watches the topic: unwatched, a pass and a frame cost one boolean check each.
//
// The SDK never changes the renderer's settings. With `info.autoReset` on (the three.js default) the counters restart
// at every render() call, so the value read after a pass is that pass. With it off (the app resets the counters
// itself) the counters keep growing and the topic adds the difference since its previous read.
import type { DebugData, DebugDeclaration } from './protocol.ts';
import { FRAME_SEND_MS, type FrameTopicChannel } from './debug-frame.ts';

export const RENDERER_TOPIC = 'core.renderer';

export const RENDERER_DECLARATION: DebugDeclaration = {
  op: 'declare', topic: RENDERER_TOPIC, title: 'Renderer', group: 'Performance', kind: 'metrics',
  fields: [
    { key: 'calls', label: 'Draw calls' },
    { key: 'triangles', label: 'Triangles' },
    { key: 'geometries', label: 'Geometries' },
    { key: 'textures', label: 'Textures' },
    { key: 'programs', label: 'Shader programs' },
    { key: 'eyeWidth', label: 'Eye width', unit: 'px' },
    { key: 'eyeHeight', label: 'Eye height', unit: 'px' },
  ],
};

/** The part of three.js `WebGLRenderer.info` the topic reads (a stub in tests). */
export interface RendererInfoLike {
  autoReset: boolean;
  render: { calls: number; triangles: number };
  memory: { geometries: number; textures: number };
  programs?: ArrayLike<unknown> | null;
}

export interface RendererTopicOptions {
  /** host clock (the `t` of every data message) */
  hostNow: () => number;
  /** the renderer's `info` */
  info: () => RendererInfoLike;
  /** one eye's drawing size in pixels */
  eyeSize: () => { width: number; height: number };
}

/** Publishes `core.renderer` while watched. Call `pass()` after every eye pass and `frame()` once per frame. */
export class RendererTopic {
  /** true while some client watches `core.renderer` */
  watched = false;
  private readonly channel: FrameTopicChannel;
  private readonly options: RendererTopicOptions;
  private readonly off: () => void;
  private calls = 0;
  private triangles = 0;
  /** counters at the previous read, for an app that disabled automatic reset; -1: not read yet */
  private prevCalls = -1;
  private prevTriangles = -1;
  private lastCalls = 0;
  private lastTriangles = 0;
  private intervalStart = -1;

  constructor(channel: FrameTopicChannel, options: RendererTopicOptions) {
    this.channel = channel;
    this.options = options;
    channel.sendDebug(RENDERER_DECLARATION);
    this.off = channel.onDebugWatched((topics) => this.setWatched(topics.has(RENDERER_TOPIC)));
    this.setWatched(channel.debugWatched.has(RENDERER_TOPIC));
  }

  /** After one render() call (one eye, or both eyes of an XR frame): adds what it drew to this frame. */
  pass(): void {
    if (!this.watched) return;
    const info = this.options.info();
    const calls = info.render.calls, triangles = info.render.triangles;
    if (info.autoReset) {
      this.calls += calls;
      this.triangles += triangles;
      this.prevCalls = this.prevTriangles = -1;
      return;
    }
    // Counters below the previous read: the app reset them since; count from zero.
    this.calls += this.prevCalls >= 0 && calls >= this.prevCalls ? calls - this.prevCalls : calls;
    this.triangles += this.prevTriangles >= 0 && triangles >= this.prevTriangles ? triangles - this.prevTriangles : triangles;
    this.prevCalls = calls;
    this.prevTriangles = triangles;
  }

  /** The end of one frame at page time `now` (ms): its sums become the values sent next. */
  frame(now: number): void {
    if (!this.watched) return;
    this.lastCalls = this.calls;
    this.lastTriangles = this.triangles;
    this.calls = 0;
    this.triangles = 0;
    if (this.intervalStart < 0) this.intervalStart = now;
    else if (now - this.intervalStart >= FRAME_SEND_MS) this.send(now);
  }

  dispose(): void {
    this.off();
    this.setWatched(false);
  }

  private send(now: number): void {
    const info = this.options.info();
    const eye = this.options.eyeSize();
    this.channel.sendDebug({
      op: 'data', topic: RENDERER_TOPIC, t: this.options.hostNow(),
      values: {
        calls: this.lastCalls,
        triangles: this.lastTriangles,
        geometries: count(info.memory.geometries),
        textures: count(info.memory.textures),
        programs: info.programs ? info.programs.length : null,
        eyeWidth: count(eye.width),
        eyeHeight: count(eye.height),
      },
    });
    this.intervalStart = now;
  }

  private setWatched(watched: boolean): void {
    if (watched === this.watched) return;
    this.watched = watched;
    this.calls = this.triangles = this.lastCalls = this.lastTriangles = 0;
    this.prevCalls = this.prevTriangles = -1;
    this.intervalStart = -1;
  }
}

function count(v: number): number | null {
  return Number.isFinite(v) ? Math.round(v) : null;
}
