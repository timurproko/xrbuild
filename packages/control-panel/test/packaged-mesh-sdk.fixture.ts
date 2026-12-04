// Explicit native lane: the real SDK, native gateway and unchanged transport timers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { HandMeshClient } from '../../runtime/src/hand-mesh-client.ts';
import { HandInput } from '../../runtime/src/hands.ts';
import { decodeMessage, type HandsMessage } from '../../runtime/src/protocol.ts';
import { handsMessage } from '../../runtime/test/fixtures.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check: () => boolean, message: string, ms = 15000) {
  const end = performance.now() + ms;
  while (!check() && performance.now() < end) await sleep(10);
  assert.ok(check(), message);
}
const enabled = process.platform === 'win32' && !!(process.env.XRB_TEST_PACKAGED_MESH || process.env.XRB_TEST_HOST_RUNTIME || process.env.XRB_TEST_NATIVE_WORKSPACE);

test('real SDK connects during stalled native launch and reaches geometry without reconnect', { skip: !enabled, timeout: 45000 }, async t => {
  const binaries = process.env.XRB_TEST_HOST_RUNTIME ?? (process.env.XRB_TEST_NATIVE_WORKSPACE
    ? (await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir : undefined);
  const executable = process.env.XRB_TEST_PACKAGED_MESH ?? path.join(binaries!, 'packaged-mesh-tests.exe');
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'mesh-sdk-'));
  const child = spawn(executable, ['--sdk-launch', root], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 40000 });
  let lines = '', errors = '', exit: number | null | undefined;
  const messages: any[] = [];
  child.stdout.on('data', data => {
    lines += data;
    for (let at; (at = lines.indexOf('\n')) >= 0;) {
      const line = lines.slice(0, at).trim(); lines = lines.slice(at + 1);
      if (line) { try { messages.push(JSON.parse(line)); } catch { errors += `Invalid fixture line: ${line}\n`; } }
    }
  });
  child.stderr.on('data', data => { errors += data; });
  const closed = new Promise<void>(resolve => { child.once('close', code => { exit = code; resolve(); }); });
  child.on('error', error => { errors += String(error); });
  let client: HandMeshClient | undefined;
  t.after(async () => {
    client?.close(); child.stdin.end();
    const end = performance.now() + 10000;
    while (exit === undefined && performance.now() < end) await sleep(10);
    const exited = exit !== undefined;
    if (!exited) { child.kill(); await closed; }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
    assert.ok(exited, `Native fixture cleanup must finish without forced runner termination: ${errors}`);
  });
  const message = async (kind: string) => {
    await until(() => messages.some(value => value.kind === kind) || exit !== undefined, `Native fixture must report ${kind}: ${errors}`);
    const value = messages.find(value => value.kind === kind); assert.ok(value, `${kind}: ${errors}`); return value;
  };
  const descriptor = (await message('descriptor')).runtime;
  let connections = 0, frames = 0;
  const fetcher: typeof fetch = (url, init) => {
    if (String(url).endsWith('/connect')) ++connections; else ++frames;
    // Native packaged content has this origin; Node's fetch needs it supplied explicitly.
    return fetch(url, { ...init, headers: { ...init?.headers, origin: 'https://app.local' } });
  };
  const began = performance.now(); client = new HandMeshClient(descriptor, fetcher);
  await until(() => !!client!.state || !!client!.connectError, 'SDK must negotiate before its unchanged two-second abort', 2500);
  assert.equal(client.connectError, null); assert.equal(client.state?.phase, 'Preparing');
  assert.ok(performance.now() - began < 2000, 'Initial connect cannot wait for supervisor creation');
  while (performance.now() - began < 2300) {
    client.update([], performance.now()); await sleep(40);
    assert.equal(client.connectError, null); assert.equal(client.state?.phase, 'Preparing');
    assert.equal(client.state?.appliedGeneration, null); assert.equal(client.state?.drawingGeneration, null);
  }
  assert.ok(frames > 10, 'SDK heartbeat traffic must continue throughout stalled launch');
  child.stdin.write('release\n'); await message('released');
  const input = new HandInput({ smoothing: false, prediction: false }); client.observed([1]);
  let geometry = 0;
  const readyEnd = performance.now() + 12000;
  while (!geometry && performance.now() < readyEnd) {
    const now = performance.now(), points = decodeMessage(handsMessage([{ id: 1 }], now)) as HandsMessage;
    input.push(points, now); geometry = client.update(input.sample(now), now).length; await sleep(20);
    if (client.state?.phase === 'Failed') break;
  }
  assert.equal(client.state?.phase, 'Ready', `${JSON.stringify(client.state)}\n${errors}`); assert.equal(client.connectError, null);
  assert.equal(geometry, 1, 'Real SDK must decode current native geometry after the barrier releases');
  assert.equal(connections, 1, 'The same initial connection must work without reconnect/reload');
  client.close(); child.stdin.write('stop\n');
  const stopped = await message('stopped'); assert.equal(stopped.verified, true); await closed;
  assert.equal(exit, 0, errors); t.diagnostic(errors); t.diagnostic(JSON.stringify(stopped.measurements));
});

test('genuinely unresponsive gateway still triggers the real SDK two-second connect deadline', { timeout: 10000 }, async t => {
  const server = createServer(() => { /* Intentionally no response, not a launch stall. */ });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const client = new HandMeshClient({ version: 1, url: `http://127.0.0.1:${address.port}`, token: 'a'.repeat(64) });
  t.after(async () => { client.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const began = performance.now(); await until(() => client.connectError !== null, 'Unresponsive gateway must fail connect', 3500);
  assert.equal(client.connectError, 'no reply within 2 s'); assert.ok(performance.now() - began >= 1900);
  assert.equal(client.state, null);
});
