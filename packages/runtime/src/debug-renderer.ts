// The `core.renderer` debug topic: the three.js renderer's draw calls and triangles per frame, summed over every eye
// pass, its geometry, texture and shader program counts and the eye size, sent four times a second. Counting runs only
// while some client watches the topic: unwatched, a pass and a frame cost one boolean check each.
//
// The SDK never changes the renderer's settings. With `info.autoReset` on (the three.js default) the counters restart
// at every render() call, so the value read after a pass is that pass. With it off (the app resets the counters
// itself) the counters only grow between the app's resets, so the topic reads them just before each pass (after any
// reset the app did) and adds the growth during the pass.
import type { DebugData, DebugDeclaration } from './protocol.ts';
import { FRAME_SEND_MS, type FrameTopicChannel } from './debug-frame.ts';

export const RENDERER_TOPIC = 'core.renderer';

export const RENDERER_DECLARATION: DebugDeclaration = {
  op: 'declare', topic: RENDERER_TOPIC, title: 'Renderer', group: 'Performance', kind: 'metrics',
  fields: [
    { key: 'backend', label: 'Backend' },
    { key: 'calls', label: 'Draw calls' },
    { key: 'triangles', label: 'Triangles' },
    { key: 'geometries', label: 'Geometries' },
    { key: 'textures', label: 'Textures' },
    { key: 'programs', label: 'Shader programs' },
    { key: 'eyeWidth', label: 'Eye width', unit: 'px' },
    { key: 'eyeHeight', label: 'Eye height', unit: 'px' },
    { key: 'sceneWidth', label: 'Scene width', unit: 'px' },
    { key: 'sceneHeight', label: 'Scene height', unit: 'px' },
  ],
};

/**
 * The part of three.js `WebGLRenderer.info` / `WebGPURenderer.info` the topic reads (a stub in tests). A WebGPURenderer has no
 * shader program list, so `programs` is absent there and the topic shows no count.
 */
export interface RendererInfoLike {
  autoReset: boolean;
  render: { calls: number; triangles: number };
  memory: { geometries: number; textures: number };
  programs?: ArrayLike<unknown> | null;
}

/** A WebGPURenderer's `info.render`: `calls` counts render() calls since the start; draw calls and triangles are of the current frame. */
export interface WebGPUInfoLike {
  autoReset: boolean;
  render: { drawCalls: number; triangles: number };
  memory: { geometries: number; textures: number };
}

/**
 * The topic's view of a WebGPURenderer's info: its frame totals, which the renderer restarts at the first render() of each
 * frame, so `frameTotals` is set and the topic takes the latest value of the frame instead of adding passes up.
 */
export const webgpuTopicInfo = (info: WebGPUInfoLike): RendererInfoLike => ({
  autoReset: info.autoReset, render: { calls: info.render.drawCalls, triangles: info.render.triangles }, memory: info.memory,
});

export interface RendererTopicOptions {
  /** the renderer's counters are totals of the current frame (WebGPURenderer), not of one render() call */
  frameTotals?: boolean;
  /** host clock (the `t` of every data message) */
  hostNow: () => number;
  /** the renderer's `info` */
  info: () => RendererInfoLike;
  /** the graphics backend in use ('WebGL 2' or 'WebGPU'); unknown when omitted */
  backend?: () => string;
  /** one eye's drawing size in pixels */
  eyeSize: () => { width: number; height: number };
  /** one eye's 3D scene size in pixels after Upscale; the eye's drawing size when omitted */
  sceneSize?: () => { width: number; height: number };
}

/**
 * Publishes `core.renderer` while watched. Call `beforePass()` before and `pass()` after every eye pass, and `frame()`
 * once per frame.
 */
export class RendererTopic {
  /** true while some client watches `core.renderer` */
  watched = false;
  private readonly channel: FrameTopicChannel;
  private readonly options: RendererTopicOptions;
  private readonly off: () => void;
  private calls = 0;
  private triangles = 0;
  /** counters just before the current pass, for an app that disabled automatic reset; -1: not read */
  private baseCalls = -1;
  private baseTriangles = -1;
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

  /** Just before one render() call: the baseline the pass is measured from (after any reset the app did). */
  beforePass(): void {
    if (!this.watched || this.options.frameTotals) return;
    const info = this.options.info();
    if (info.autoReset) {
      this.baseCalls = this.baseTriangles = -1;
      return;
    }
    this.baseCalls = info.render.calls;
    this.baseTriangles = info.render.triangles;
  }

  /** After one render() call (one eye, or both eyes of an XR frame): adds what it drew to this frame. */
  pass(): void {
    if (!this.watched) return;
    const info = this.options.info();
    const calls = info.render.calls, triangles = info.render.triangles;
    if (this.options.frameTotals) { this.calls = calls; this.triangles = triangles; return; }
    // With automatic reset the counters restarted at this render() call. Without it, the growth since beforePass();
    // with no baseline, or counters below it (reset during the pass), the whole value is this pass.
    const grew = (value: number, base: number) => !info.autoReset && base >= 0 && value >= base ? value - base : value;
    this.calls += grew(calls, this.baseCalls);
    this.triangles += grew(triangles, this.baseTriangles);
    this.baseCalls = this.baseTriangles = -1;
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
    const eye = this.options.eyeSize(), scene = this.options.sceneSize?.() ?? eye;
    this.channel.sendDebug({
      op: 'data', topic: RENDERER_TOPIC, t: this.options.hostNow(),
      values: {
        backend: this.options.backend?.() ?? null,
        calls: this.lastCalls,
        triangles: this.lastTriangles,
        geometries: count(info.memory.geometries),
        textures: count(info.memory.textures),
        programs: info.programs ? info.programs.length : null,
        eyeWidth: count(eye.width),
        eyeHeight: count(eye.height),
        sceneWidth: count(scene.width),
        sceneHeight: count(scene.height),
      },
    });
    this.intervalStart = now;
  }

  private setWatched(watched: boolean): void {
    if (watched === this.watched) return;
    this.watched = watched;
    this.calls = this.triangles = this.lastCalls = this.lastTriangles = 0;
    this.baseCalls = this.baseTriangles = -1;
    this.intervalStart = -1;
  }
}

function count(v: number): number | null {
  return Number.isFinite(v) ? Math.round(v) : null;
}
