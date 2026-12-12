// Real native publisher + real CEF document + ordinary authenticated broker. No fake delivery receipts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { DeliveredAppInputBroker } from '../src/delivered-app-input.ts';
import { LineSplitter } from '../src/jobs.ts';
import { connectRawObserver } from '../src/raw-hand-socket.ts';
const exe = process.env.XRB_DELIVERED_INPUT_FIXTURE;
const root = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/delivered-input-native');
async function wait<T>(read: () => T | undefined | false, message: string, ms = 15000): Promise<T> { const end = performance.now() + ms; for (;;) { const value = read(); if (value) return value; if (performance.now() > end) throw new Error(message); await new Promise(r => setTimeout(r, 10)); } }
test('real native document registers, delivers typing and fences document replacement', { skip: !exe ? 'Set XRB_DELIVERED_INPUT_FIXTURE to the built native executable' : false }, async () => {
  await fs.mkdir(root, { recursive: true }); const home = await fs.mkdtemp(path.join(root, 'case-')), app = path.join(home, 'app'); await fs.mkdir(app);
  const html = '<!doctype html><meta charset="utf-8"><textarea id="edit"></textarea><script>if(window===top)document.getElementById("edit").focus();document.addEventListener("contextmenu",e=>e.preventDefault());</script>';
  await fs.writeFile(path.join(app, 'index.html'), html + '<iframe name="fixture-child" src="child.html"></iframe>');
  for (const file of ['child.html', 'foreign.html']) await fs.writeFile(path.join(app, file), html);
  const trace: string[] = [];
  const broker = new DeliveredAppInputBroker(undefined, (url, boot, callbacks, now) => connectRawObserver(url, boot, { ...callbacks, packet(bytes) { if (trace.length < 32) trace.push(bytes.subarray(80).toString()); callbacks.packet(bytes); } }, now)), owner = new AbortController(), api = broker.capability({ signal: owner.signal });
  const producer = broker.createProducer({ targetId: 'fixture', runEpoch: 'native-run', surfaceId: 'root', url: 'https://app.local/index.html', enabledKinds: ['mouse', 'keyboard'], origin: 'http://127.0.0.1:5180', routes: [{ surfaceId: 'root', url: 'https://app.local/index.html', enabledKinds: ['mouse', 'keyboard'] }, { surfaceId: 'child', url: 'https://app.local/child.html', enabledKinds: ['keyboard'] }] });
  const child = spawn(exe!, [app, path.join(home, 'cache')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, APP_DELIVERED_INPUT: JSON.stringify(producer.bootstrap) } });
  let loaded = 0, output = '', ended = false;
  const closed = once(child, 'close'); child.once('close', () => { ended = true; });
  const split = new LineSplitter(line => { if (line.startsWith('@delivered ')) producer.attach(JSON.parse(line.slice(11))); else if (line === '@loaded') loaded++; else output += line + '\n'; });
  child.stdout.setEncoding('utf8').on('data', data => split.push(data)); child.stderr.setEncoding('utf8').on('data', data => { output += data; });
  child.on('error', error => { output += error.message; });
  const send = (command: string) => child.stdin.write(command + '\n');
  try {
    await wait(() => loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + output);
    const source = api.sources().sources[0]; assert.equal(source.runEpoch, 'native-run'); assert.equal(source.captureReady, false); assert.deepEqual(source.control, { supported: false }); assert.equal(source.focused, true);
    assert.equal(api.sources().sources.length, 1); send('forged'); await wait(() => output.includes('@forged-done'), 'No wrong-frame receipt'); assert.equal(api.sources().sources[0].sourceId, source.sourceId);
    const handle = api.observe(source); send('key');
    const observed = [];
    for (let i = 0; i < 5; i++) {
      const event = await Promise.race([handle.read(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No real delivered key/text: ' + output)), 5000))]);
      assert.equal(event?.kind, 'publication', JSON.stringify(event) + '\n' + trace.join('\n') + '\n' + output); if (event?.kind === 'publication') observed.push(event);
      if (observed.some(e => e.data.type === 'up') && observed.some(e => e.data.type === 'text' && e.data.phase === 'commit')) break;
    }
    assert.ok(observed.some(e => e.data.type === 'down' && e.data.code === 'KeyA'));
    assert.equal(observed.filter(e => e.data.type === 'text' && e.data.phase === 'commit' && e.data.text === 'a').length, 1);
    send('check'); await wait(() => output.includes('fixture:edit-ok') || output.includes('fixture:edit-failed'), 'No document result: ' + output); assert.ok(output.includes('fixture:edit-ok'), output);
    send('untrusted'); await wait(() => output.includes('fixture:untrusted-done'), 'No untrusted dispatch result'); const before = api.sources().sources[0].lastSequence;
    await new Promise(r => setTimeout(r, 100)); assert.equal(api.sources().sources[0].lastSequence, before);
    const terminal = handle.read(); const previous = loaded; send('child');
    assert.equal((await terminal)?.kind, 'terminal');
    await wait(() => loaded > previous && api.sources().sources[0]?.surfaceId === 'child' && api.sources().sources[0], 'Approved child source missing: ' + output);
    assert.notEqual(api.sources().sources[0].sourceEpoch, source.sourceEpoch); assert.throws(() => api.observe(source)); assert.deepEqual(api.sources().sources[0].enabledKinds, ['keyboard']);
    const childHandle = api.observe(api.sources().sources[0]); const retired = childHandle.read(); send('foreign'); assert.equal((await retired)?.kind, 'terminal');
    await wait(() => api.sources().sources.length === 0, 'Unapproved document retained a source');
    assert.equal(ended, false);
    send('root'); await wait(() => api.sources().sources[0]?.surfaceId === 'root' && api.sources().sources[0], 'Root reload did not register');
    const replacement = api.sources().sources[0]; assert.ok(replacement.documentGeneration > source.documentGeneration); send('stale'); await wait(() => output.includes('@stale-done'), 'No stale-context receipt'); await new Promise(r => setTimeout(r, 50)); assert.equal(api.sources().sources[0].sourceId, replacement.sourceId);
  } finally {
    send('quit'); await Promise.race([closed, new Promise(r => setTimeout(r, 5000))]);
    if (!ended && child.pid) { await new Promise<void>(resolve => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve())); await closed; }
    owner.abort(); broker.close(); split.flush();
  }
  assert.equal(ended, true, output); assert.equal(child.exitCode, 0, output);
});
