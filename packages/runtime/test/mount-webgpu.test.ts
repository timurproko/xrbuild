// Intent (the task "Let an app draw with three.js WebGPURenderer"): mountApp with `renderer: 'webgpu'` starts asynchronously, so
// disposing the mount before the renderer exists must release it quietly. A real WebGPURenderer needs a browser, so here the
// start fails (no canvas) or is cut short; either way dispose() resolves and `mount.app` says the app is not there yet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountApp } from '../src/react/runtime.tsx';

test('disposing a WebGPU mount before its renderer exists resolves and leaves nothing attached', async () => {
  const appended: unknown[] = [];
  const container = { appendChild: (node: unknown) => appended.push(node) } as unknown as HTMLElement;
  const mount = mountApp(container, null, { renderer: 'webgpu' });
  assert.throws(() => mount.app, /still starting/);
  await assert.doesNotReject(mount.dispose());
  await mount.ready.catch(() => undefined);
  assert.deepEqual(appended, [], 'no canvas was attached');
});
