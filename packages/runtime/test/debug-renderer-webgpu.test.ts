// Intent (the task "Let an app draw with three.js WebGPURenderer"): the Debug renderer topic names the backend and reports a
// WebGPURenderer's draw calls and triangles per frame, with no shader program count. The info stand-in follows three r188's
// Info: render.calls counts render() calls since the start, drawCalls and triangles are totals of the current frame.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RENDERER_TOPIC, RendererTopic, webgpuTopicInfo } from '../src/debug-renderer.ts';
import type { FrameTopicChannel } from '../src/debug-frame.ts';
import type { DebugData, DebugDeclaration } from '../src/protocol.ts';

test('core.renderer on WebGPU: backend named, draw calls and triangles are the frame totals of both eyes, no program count', () => {
  const listeners = new Set<(t: ReadonlySet<string>) => void>();
  const sent: Array<DebugDeclaration | DebugData> = [];
  const channel: FrameTopicChannel = {
    debugWatched: new Set([RENDERER_TOPIC]),
    sendDebug(op) { sent.push(op); return true; },
    onDebugWatched(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const info = { autoReset: true, render: { calls: 0, drawCalls: 0, triangles: 0 }, memory: { geometries: 4, textures: 2 } };
  const topic = new RendererTopic(channel, {
    hostNow: () => 7, info: () => webgpuTopicInfo(info), frameTotals: true, backend: () => 'WebGPU', eyeSize: () => ({ width: 800, height: 450 }),
  });
  // Two frames of two eyes: the renderer restarts drawCalls and triangles once per animation frame (before the first eye here); calls never restarts.
  const eye = (first: boolean, draws: number, triangles: number) => {
    topic.beforePass();
    if (first) { info.render.drawCalls = 0; info.render.triangles = 0; }
    info.render.calls++; info.render.drawCalls += draws; info.render.triangles += triangles;
    topic.pass();
  };
  for (const [t, perEye] of [[0, 10], [300, 12]] as const) {
    eye(true, perEye, perEye * 100); eye(false, perEye, perEye * 100);
    topic.frame(t);
  }
  const values = (sent.filter((m): m is DebugData => m.op === 'data').at(-1) as DebugData).values;
  assert.equal(values.backend, 'WebGPU');
  assert.equal(values.calls, 24, 'both eyes of the last frame, not the render() count since the start');
  assert.equal(values.triangles, 2400);
  assert.equal(values.programs, null);
});
