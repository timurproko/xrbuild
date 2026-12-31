import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HostRunner } from '../src/host-runner.ts';
import { DeliveredAppInputBroker } from '../src/delivered-app-input.ts';
import { withoutRawObserverEnvironment } from '../src/raw-hand-socket.ts';
import { reportsReady } from './host-stand-in.ts';
async function until(read: () => boolean) { const end = performance.now() + 10000; while (!read()) { if (performance.now() > end) throw new Error('Launch fixture deadline'); await new Promise(r => setTimeout(r, 10)); } }
test('managed Desktop provisions a fresh private observer and consumes its receipt without logging it', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'run' }); await fs.writeFile(path.join(dir, 'index.html'), 'fixture');
  const script = path.join(dir, 'host.cjs');
  await fs.writeFile(script, reportsReady(`const b=JSON.parse(process.env.APP_DELIVERED_INPUT||'null');if(!b||b.version!==1||b.token.length!==64||b.routes[0].url!=='https://app.local/index.html'||b.routes[0].surfaceId!=='fixture')process.exit(12);console.log('@bootstrap-ok');console.log('@delivered '+JSON.stringify({version:1,url:'ws://127.0.0.1:1/hands'}));setTimeout(()=>process.exit(0),200);`));
  let attached = false, cleaned = false;
  const broker = new DeliveredAppInputBroker(undefined, (url, boot) => { assert.equal(url, 'ws://127.0.0.1:1/hands'); assert.equal(boot.origin, 'http://127.0.0.1:5180'); attached = true; return { close() { cleaned = true; } }; });
  const runner = new HostRunner(); runner.deliveredInputs = broker;
  try {
    await runner.start({ projectId: 'fixture', mode: 'built', hostExe: process.execPath, hostArgs: [script, '--display=desktop'], projectDir: dir, entryDir: dir, panelUrl: 'http://127.0.0.1:5180/', captureInputKinds: ['mouse', 'keyboard'], handPolicy: 'off' });
    await until(() => runner.state().phase === 'idle'); assert.equal(runner.state().last?.exitCode, 0); assert.equal(attached, true); assert.equal(cleaned, true);
    assert.ok(runner.logLines().some(line => line.includes('@bootstrap-ok'))); assert.ok(runner.logLines().every(line => !line.includes('@delivered') && !line.includes('ws://127.0.0.1:1/hands')));
  } finally { await runner.stop(10); broker.close(); }
});
test('ambient observer credentials are removed case-insensitively from child environment templates', () => {
  assert.deepEqual(withoutRawObserverEnvironment({ App_Delivered_Input: 'ambient', APP_RAW_HAND_OBSERVER: 'ambient', KEEP: 'value' }), { KEEP: 'value' });
});
test('every native target with the host renderer/client links the delivered-input observer', async () => {
  const cmake = await fs.readFile(path.resolve(import.meta.dirname, '../../../native/host/CMakeLists.txt'), 'utf8');
  const blocks = [...cmake.matchAll(/(?:add_executable|set)\(([\w-]+)([^)]*)\)/g)].filter(m => /src\/host_info\.cpp|\bsrc\/main\.cpp/.test(m[2]));
  assert.ok(blocks.length >= 4, blocks.map(m => m[1]).join());
  for (const [, name, body] of blocks) assert.match(body, /src\/delivered_input\.cpp/, `${name} compiles the host renderer/client without the observer it references`);
});
