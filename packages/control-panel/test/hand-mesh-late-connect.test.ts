import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { HandInput, HandMeshClient } from '@app/runtime/core';
import { readHandsRecording } from '@app/runtime/testing';
import { recordingDataRoot } from '@xr-build/sdk/testing';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';

const sample = readHandsRecording(fileURLToPath(new URL('rig-2026-10-08.hands', recordingDataRoot))).find(frame => frame.seq === 3634)!;
const until = async (condition: () => boolean, message: string) => {
  for (const deadline = performance.now() + 20000; !condition() && performance.now() < deadline;) await wait(10);
  assert.ok(condition(), message);
};

// Intent (bug fix): on a loaded machine the Hands view's first mesh connect reply arrived after the client's 2 s limit, the
// client never tried again and the view stayed skeleton-only until the panel restarted.
test('a mesh view whose first connect reply comes after 2 s connects again and streams recorded hands to the same gateway', { timeout: 60000 }, async t => {
  assert.ok(sample.hands.length);
  const origin = 'https://app.local', supervisor = process.env.XRB_TEST_MESH_SUPERVISOR;
  const run = new HandMeshRun(() => [origin], () => {}, { supervisor });
  t.after(() => run.stop());
  const plugin = supervisor ? { owner: 'workspace:fixture', id: 'mesh', label: 'Fixture', available: true, reason: 'Installed', program: process.execPath,
    declaration: handMeshDeclaration({ version: 1, id: 'mesh', label: 'Fixture', program: 'runtime.exe',
      args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], settingsVersion: 1, settings: [] }) } : null;
  const descriptor = await run.start(plugin);
  let connects = 0, accepted = 0, geometry = 0, errorWhenRetried: string | null = null;
  const client: HandMeshClient = new HandMeshClient(descriptor, async (url, init) => {
    const connect = String(url).endsWith('/connect');
    if (connect && ++connects === 2) errorWhenRetried = client.connectError;
    const response = await fetch(url, { ...init, headers: { ...init?.headers, origin } });
    if (connect && connects === 1) {
      // The gateway has handled this connect; its reply reaches the view only after the view's own limit.
      const signal = init!.signal!;
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
    if (!connect && response.ok && JSON.parse(String(init?.body)).hands.length) { accepted++; if (response.status === 200) geometry++; }
    return response;
  });
  const input = new HandInput();
  const render = setInterval(() => {
    const now = performance.now();
    input.push({ ...sample, captureTimeMs: now, hostTimeMs: now }, now);
    client.update(input.sample(now), now);
  }, 16);
  t.after(() => { clearInterval(render); client.close(); });
  await until(() => accepted >= 3, 'recorded hand frames reach the gateway after the late first connect');
  if (supervisor) await until(() => geometry > 0, 'the gateway returns geometry for them');
  assert.equal(connects, 2, 'one more connect after the late one');
  assert.equal(errorWhenRetried, 'no reply within 2 s');
  assert.equal(client.connectError, null);
  assert.equal(run.state().phase, 'Ready');
  assert.deepEqual(run.descriptor, descriptor);
});
