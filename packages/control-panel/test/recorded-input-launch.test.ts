// Launch plumbing only, not CEF/consumer proof. No provider, acquisition helper or real host starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HostRunner, devProcessEnvironment } from '../src/host-runner.ts';
import { RecordedInputBroker } from '../src/recorded-input.ts';

async function run(t: any, managed: boolean) {
  const scratch = path.resolve('.artifacts/native-input-launch'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'case-')); await fs.writeFile(path.join(root, 'index.html'), 'fixture');
  const script = path.join(root, 'host.mjs'); await fs.writeFile(script, `
    const value=process.env.APP_RECORDED_INPUT;
    if(value){const b=JSON.parse(value);if(!/^[a-f0-9]{64}$/.test(b.token))throw Error('Missing private bootstrap');console.log('BOOT '+JSON.stringify({version:b.version,root:b.root,origin:b.origin,epochLength:b.epoch.length}));}
    else console.log('UNBOUND');
    // Old/unsupported endpoint evidence cannot create a target.
    console.log('@recorded-input '+JSON.stringify({version:2,url:'ws://127.0.0.1:1/recorded-input'}));
  `);
  const broker = new RecordedInputBroker(), runner = new HostRunner(async () => [], async () => {}); runner.recordedInputs = broker;
  t.after(async () => { await runner.stop(10); await broker.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });
  const exit = new Promise(resolve => runner.once('exit', resolve));
  await runner.start({ projectId: 'apps/blue', projectName: 'Blue app', mode: 'built', hostExe: process.execPath, hostArgs: [script], projectDir: root, entryDir: root,
    builtUrl: 'https://app.local/index.html', panelUrl: 'http://127.0.0.1:5180/', ...(managed ? { recordedInput: { enabledKinds: ['mouse', 'keyboard'], async approveDocument(url, route) { return url === route.url ? route : null; } } } : {}) });
  await exit; return { broker, lines: runner.logLines() };
}
test('owned native launch captures exact root policy privately; old endpoint cannot advertise support', async t => {
  const f = await run(t, true), line = f.lines.find(line => line.startsWith('BOOT '))!; assert.ok(line);
  assert.deepEqual(JSON.parse(line.slice(5)), { version: 1, root: { url: 'https://app.local/index.html', appId: 'apps/blue', surfaceId: 'native-main', label: 'Blue app', enabledKinds: ['mouse', 'keyboard'] }, origin: 'http://127.0.0.1:5180', epochLength: 64 });
  assert.deepEqual(f.broker.targets().targets, []); assert.ok(!f.lines.some(line => /@recorded-input|"token"|"nonce"/.test(line)));
});
test('unmanaged launches and dev servers cannot inherit ambient recorded-input bootstrap state', async t => {
  const previous = process.env.APP_RECORDED_INPUT; process.env.APP_RECORDED_INPUT = 'ambient-test-only';
  try {
    assert.equal(devProcessEnvironment().APP_RECORDED_INPUT, undefined);
    assert.equal(devProcessEnvironment({ app_recorded_input: 'ambient-test-only' }, true).app_recorded_input, undefined);
    const f = await run(t, false); assert.ok(f.lines.includes('UNBOUND')); assert.deepEqual(f.broker.targets().targets, []);
  } finally { if (previous === undefined) delete process.env.APP_RECORDED_INPUT; else process.env.APP_RECORDED_INPUT = previous; }
});
