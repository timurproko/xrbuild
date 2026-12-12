// Real native publisher + real CEF document + ordinary authenticated broker. No fake delivery receipts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { DeliveredAppInputBroker, type DeliveredPublication, type DeliveredEvent, type DeliveredAppInputV1 } from '../src/delivered-app-input.ts';
import { LineSplitter } from '../src/jobs.ts';
import { connectRawObserver } from '../src/raw-hand-socket.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';
import { HostRunner, exchangeAppliedPause, encodeAppliedPause, appliedPauseAuthority } from '../src/host-runner.ts';
// The ordinary managed host build produces this harness next to the host; no second build recipe.
const exe = process.env.XRB_DELIVERED_INPUT_FIXTURE ?? (process.platform === 'win32' && process.env.XRB_TEST_NATIVE_WORKSPACE ? path.join((await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir, 'delivered-input-tests.exe') : undefined);
const root = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/delivered-input-native');
async function wait<T>(read: () => T | undefined | false, message: string, ms = 15000): Promise<T> { const end = performance.now() + ms; for (;;) { const value = read(); if (value) return value; if (performance.now() > end) throw new Error(message); await new Promise(r => setTimeout(r, 10)); } }
const skip = !exe ? 'Set XRB_TEST_NATIVE_WORKSPACE or XRB_DELIVERED_INPUT_FIXTURE to the built native host' : false;
// One real fixture process: production renderer/client/transport and the ordinary authenticated broker.
async function launch(frameHtml = '<iframe name="fixture-child" src="child.html"></iframe>') {
  await fs.mkdir(root, { recursive: true }); const home = await fs.mkdtemp(path.join(root, 'case-')), app = path.join(home, 'app'); await fs.mkdir(app);
  const html = '<!doctype html><meta charset="utf-8"><textarea id="edit"></textarea><script>if(window===top)document.getElementById("edit").focus();document.addEventListener("contextmenu",e=>e.preventDefault());document.addEventListener("beforeinput",e=>{if(window.blockEdit)e.preventDefault()});window.frameCount=0;(function f(){window.frameCount++;requestAnimationFrame(f)})();document.addEventListener("compositionstart",()=>{if(window.forgeOnStart){window.forgeOnStart=false;document.getElementById("edit").dispatchEvent(new CompositionEvent("compositionend",{data:"",bubbles:true}))}});</script>';
  await fs.writeFile(path.join(app, 'index.html'), html + frameHtml);
  for (const file of ['child.html', 'foreign.html']) await fs.writeFile(path.join(app, file), html);
  // Served as application/zip: a main-frame navigation to it starts (OnBeforeBrowse) but never commits a document.
  await fs.writeFile(path.join(app, 'download.zip'), Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]));
  const trace: string[] = [];
  const broker = new DeliveredAppInputBroker(undefined, (url, boot, callbacks, now) => connectRawObserver(url, boot, { ...callbacks, packet(bytes) { const text = bytes.subarray(80).toString(); if (trace.length < 32 || text.includes('"kind":"register"') && trace.length < 64) trace.push(text); callbacks.packet(bytes); } }, now)), owner = new AbortController(), api = broker.capability({ signal: owner.signal });
  const producer = broker.createProducer({ targetId: 'fixture', runEpoch: 'native-run', surfaceId: 'root', url: 'https://app.local/index.html', enabledKinds: ['mouse', 'keyboard'], origin: 'http://127.0.0.1:5180', routes: [{ surfaceId: 'root', url: 'https://app.local/index.html', enabledKinds: ['mouse', 'keyboard'] }, { surfaceId: 'child', url: 'https://app.local/child.html', enabledKinds: ['keyboard'] }] });
  const child = spawn(exe!, [app, path.join(home, 'cache')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, APP_DELIVERED_INPUT: JSON.stringify(producer.bootstrap) } });
  let loaded = 0, output = '', ended = false, channelUrl = ''; const controls: any[] = [];
  const closed = once(child, 'close'); child.once('close', () => { ended = true; });
  const split = new LineSplitter(line => { if (line.startsWith('@delivered ')) producer.attach(JSON.parse(line.slice(11))); else if (line === '@loaded') loaded++; else if (line.startsWith('@control ')) controls.push(JSON.parse(line.slice(9))); else if (line.startsWith('@channel ')) channelUrl = line.slice(9); else output += line + '\n'; });
  child.stdout.setEncoding('utf8').on('data', data => split.push(data)); child.stderr.setEncoding('utf8').on('data', data => { output += data; });
  child.on('error', error => { output += error.message; });
  const send = (command: string) => child.stdin.write(command + '\n');
  const finish = async () => {
    send('quit'); await Promise.race([closed, new Promise(r => setTimeout(r, 5000))]);
    if (!ended && child.pid) { await new Promise<void>(resolve => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve())); await closed; }
    owner.abort(); broker.close(); split.flush();
    assert.equal(ended, true, output); assert.equal(child.exitCode, 0, output);
  };
  const frames = async () => { const mark = output.length; send('frames'); return Number(await wait(() => /fixture:frames:(\d+)/.exec(output.slice(mark))?.[1], 'No frame count: ' + output)); };
  const running = async () => { const before = await frames(); await new Promise(r => setTimeout(r, 300)); return (await frames()) > before; };
  return { api, send, trace, finish, controls, producer, frames, running, get channelUrl() { return channelUrl; }, get output() { return output; }, get loaded() { return loaded; }, get ended() { return ended; } };
}
test('real native document registers, delivers typing and fences document replacement', { skip }, async () => {
  const f = await launch(), { api, send, trace } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const source = api.sources().sources[0]; assert.equal(source.runEpoch, 'native-run'); assert.equal(source.captureReady, true); assert.deepEqual(source.control, { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null }); assert.equal(source.focused, true);
    assert.equal(api.sources().sources.length, 1); send('forged'); await wait(() => f.output.includes('@forged-done'), 'No wrong-frame receipt'); assert.equal(api.sources().sources[0].sourceId, source.sourceId);
    const handle = api.observe(source);
    type Seen = DeliveredPublication & { data: Record<string, any> };
    const collect = async (what: string, done: (seen: Seen[]) => boolean, limit = 32) => {
      const seen: Seen[] = [];
      while (!done(seen)) {
        if (seen.length >= limit) throw new Error(`Too many events before ${what}: ` + JSON.stringify(seen.map(e => e.data)));
        const event = await Promise.race([handle.read(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`No real delivered ${what}: ` + JSON.stringify(seen.map(e => e.data)) + '\n' + f.output)), 5000))]);
        assert.equal(event?.kind, 'publication', JSON.stringify(event) + '\n' + trace.join('\n') + '\n' + f.output); seen.push(event as Seen);
      }
      return seen;
    };
    send('key');
    const observed = await collect('key/text', seen => seen.some(e => e.data.type === 'up') && seen.some(e => e.data.type === 'text' && e.data.phase === 'commit'), 8);
    assert.ok(observed.some(e => e.data.type === 'down' && e.data.code === 'KeyA'));
    assert.equal(observed.filter(e => e.data.type === 'text' && e.data.phase === 'commit' && e.data.text === 'a').length, 1);
    send('check'); await wait(() => f.output.includes('fixture:edit-ok') || f.output.includes('fixture:edit-failed'), 'No document result: ' + f.output); assert.ok(f.output.includes('fixture:edit-ok'), f.output);
    send('ime');
    const composed = await collect('IME commit', seen => seen.some(e => e.data.type === 'text' && e.data.phase === 'commit' && e.data.text === '\u65e5\u672c'));
    assert.ok(composed.some(e => e.data.type === 'text' && e.data.phase === 'composition' && e.data.isComposing), JSON.stringify(composed.map(e => e.data)));
    assert.equal(new Set(composed.filter(e => e.data.type === 'text').map(e => e.data.transactionId)).size, 1);
    send('ime-cancel');
    const cancelled = await collect('IME cancel', seen => seen.some(e => e.data.type === 'text' && e.data.phase === 'cancel'));
    assert.ok(cancelled.every(e => !(e.data.type === 'text' && e.data.phase === 'commit')), JSON.stringify(cancelled.map(e => e.data)));
    send('block'); await wait(() => f.output.includes('fixture:blocked'), 'Edit block not installed'); send('key');
    const prevented = await collect('prevented edit', seen => seen.some(e => e.data.type === 'up') && seen.some(e => e.data.type === 'text' && e.data.phase === 'cancel'));
    assert.ok(prevented.some(e => e.data.type === 'text' && e.data.phase === 'intent') && !prevented.some(e => e.data.type === 'text' && e.data.phase === 'commit'), JSON.stringify(prevented.map(e => e.data)));
    send('unblock');
    // A page-dispatched compositionend cannot commit an unfinished native composition.
    send('ime-provisional');
    await collect('provisional composition', seen => seen.some(e => e.data.type === 'text' && e.data.phase === 'composition' && e.data.text === 'provisional'));
    send('forge-end'); await wait(() => f.output.includes('fixture:forged-end'), 'Forged end was not dispatched'); await new Promise(r => setTimeout(r, 150));
    send('ime-cancel');
    const unforged = await collect('native cancel after a forged end', seen => seen.some(e => e.data.type === 'text' && e.data.phase === 'cancel'));
    assert.ok(!unforged.some(e => e.data.type === 'text' && e.data.phase === 'commit'), 'Forged end committed provisional text: ' + JSON.stringify(unforged.map(e => e.data)));
    send('value'); const value = await wait(() => /fixture:value:("[^"]*")/.exec(f.output)?.[1], 'No document value: ' + f.output); assert.equal(JSON.parse(value), 'a\u65e5\u672c');
    send('mouse');
    const pointer = await collect('mouse buttons', seen => seen.filter(e => e.data.type === 'up').length >= 3);
    assert.ok(pointer.every(e => e.inputKind === 'mouse' && e.data.mode === 'absolute'));
    assert.deepEqual(pointer.filter(e => e.data.type === 'down').map(e => e.data.button), [0, 2, 1]);
    assert.deepEqual(pointer.filter(e => e.data.type === 'up').map(e => e.data.button), [0, 2, 1]);
    const drag = pointer.find(e => e.data.type === 'move' && e.data.buttons === 1); assert.ok(drag, JSON.stringify(pointer.map(e => e.data)));
    assert.ok(Math.abs(drag.data.x - 320 / 640) < 0.01 && Math.abs(drag.data.y - 210 / 480) < 0.01, JSON.stringify(drag.data));
    assert.equal(pointer.find(e => e.data.type === 'down' && e.data.button === 2)?.data.modifiers & 1, 1);
    send('wheel');
    const wheels = (await collect('wheel', seen => seen.filter(e => e.data.type === 'wheel').length >= 2)).filter(e => e.data.type === 'wheel');
    assert.ok(wheels[0].data.wheel.y > 0 && wheels[0].data.wheel.x === 0, JSON.stringify(wheels[0].data)); assert.ok(wheels[1].data.wheel.x > 0, JSON.stringify(wheels[1].data));
    // Native capture loss is an explicit boundary, independent of DOM pointer capture, and never an invented up.
    send('capture-lost');
    const lost = await collect('capture-loss boundary', seen => seen.some(e => e.data.type === 'cancel' && e.data.reason === 'capture-lost'));
    assert.ok(lost.some(e => e.data.type === 'down' && e.data.button === 0) && !lost.some(e => e.data.type === 'up'), JSON.stringify(lost.map(e => e.data)));
    send('release');
    send('blur'); await collect('blur boundary', seen => seen.some(e => e.data.type === 'focus' && e.data.focused === false && e.inputKind === 'keyboard'));
    assert.equal(api.sources().sources[0].focused, false);
    const blurred = api.sources().sources[0].lastSequence; send('key'); await new Promise(r => setTimeout(r, 200));
    assert.equal(api.sources().sources[0].lastSequence, blurred, 'Unfocused app input was recorded');
    send('focus'); await collect('focus boundary', seen => seen.some(e => e.data.type === 'focus' && e.data.focused === true && e.inputKind === 'keyboard'));
    assert.equal(api.sources().sources[0].focused, true);
    send('untrusted'); await wait(() => f.output.includes('fixture:untrusted-done'), 'No untrusted dispatch result'); const before = api.sources().sources[0].lastSequence;
    await new Promise(r => setTimeout(r, 100)); assert.equal(api.sources().sources[0].lastSequence, before);
    const terminal = handle.read(); const previous = f.loaded; send('child');
    assert.equal((await terminal)?.kind, 'terminal');
    await wait(() => f.loaded > previous && api.sources().sources[0]?.surfaceId === 'child' && api.sources().sources[0], 'Approved child source missing: ' + f.output);
    assert.notEqual(api.sources().sources[0].sourceEpoch, source.sourceEpoch); assert.throws(() => api.observe(source)); assert.deepEqual(api.sources().sources[0].enabledKinds, ['keyboard']);
    const childHandle = api.observe(api.sources().sources[0]); const retired = childHandle.read(); send('foreign'); assert.equal((await retired)?.kind, 'terminal');
    await wait(() => api.sources().sources.length === 0, 'Unapproved document retained a source');
    assert.equal(f.ended, false);
    send('root'); await wait(() => api.sources().sources[0]?.surfaceId === 'root' && api.sources().sources[0], 'Root reload did not register');
    const replacement = api.sources().sources[0]; assert.ok(replacement.documentGeneration > source.documentGeneration); send('stale'); await wait(() => f.output.includes('@stale-done'), 'No stale-context receipt'); await new Promise(r => setTimeout(r, 50)); assert.equal(api.sources().sources[0].sourceId, replacement.sourceId);
    // Real native wire bounds: a large delivered commit stays whole; an oversized one retires the source honestly.
    const bounded = api.observe(replacement), late: DeliveredPublication[] = [];
    send('edit-focus'); await wait(() => f.output.includes('fixture:edit-focused:'), 'No edit focus: ' + f.output);
    send('large');
    for (;;) { const event = await bounded.read(); assert.equal(event?.kind, 'publication', JSON.stringify(event)); late.push(event as DeliveredPublication); if (late.some(e => e.data.type === 'text' && e.data.phase === 'commit')) break; }
    assert.equal((late.find(e => e.data.type === 'text' && e.data.phase === 'commit')!.data.text as string).length, 60000);
    send('oversize');
    let end; do end = await bounded.read(); while (end?.kind === 'publication');
    assert.equal(end?.kind, 'terminal'); assert.equal(end.reason, 'producer-overflow'); assert.ok(!JSON.stringify(end).includes('yyyy'));
    await wait(() => api.sources().sources.length === 0, 'Overflowed source remained available'); assert.equal(f.ended, false);
  } finally { await f.finish(); }
});

test('escaped text past the envelope retires the source explicitly instead of going silent', { skip }, async () => {
  const f = await launch(), { api, send } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const handle = api.observe(api.sources().sources[0]);
    // 64000 quotation marks stay within the text bound but escape past the event envelope.
    send('escaped');
    const read = async () => { let timer; try { return await Promise.race([handle.read(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Observer stopped silently: ' + JSON.stringify(api.sources()))), 5000); })]); } finally { clearTimeout(timer); } };
    let end = await read(); while (end?.kind === 'publication') end = await read();
    assert.equal(end?.kind, 'terminal'); assert.equal(end.reason, 'producer-overflow'); assert.ok(!JSON.stringify(end).includes('"'.repeat(64)));
    await wait(() => api.sources().sources.length === 0, 'Stopped observer still advertised as available');
  } finally { await f.finish(); }
});

type Seen = DeliveredPublication & { data: Record<string, any> };
async function readUntil(handle: ReturnType<DeliveredAppInputV1['observe']>, what: string, done: (seen: (Seen | DeliveredEvent)[]) => boolean, output: () => string, limit = 48) {
  const seen: (Seen | DeliveredEvent)[] = [];
  while (!done(seen)) {
    if (seen.length >= limit) throw new Error(`Too many events before ${what}: ` + JSON.stringify(seen));
    let timer; try { seen.push((await Promise.race([handle.read(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`No real delivered ${what}: ` + JSON.stringify(seen) + '\n' + output())), 5000); })]))!); } finally { clearTimeout(timer); }
  }
  return seen as Seen[];
}
test('a late native IME end settles its own commit first and a stale end cannot settle a forged one', { skip }, async () => {
  const f = await launch(), { api, send } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const handle = api.observe(api.sources().sources[0]), texts = (seen: Seen[]) => seen.filter(e => e.kind === 'publication' && e.data.type === 'text');
    // A stale unconsumed native cancel ('') plus a page-forged end on the next trusted start cannot settle it.
    send('stale-end'); send('forge-on-start'); await wait(() => f.output.includes('fixture:forge-armed'), 'Forge not armed');
    send('ime-start'); await new Promise(r => setTimeout(r, 150)); send('ime-cancel');
    const guarded = texts(await readUntil(handle, 'native cancel', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'cancel'), () => f.output));
    const cancelled = guarded.filter(e => e.data.phase === 'cancel');
    assert.equal(cancelled.length, 1, JSON.stringify(guarded.map(e => e.data)));
    assert.ok(guarded.some(e => e.data.phase === 'composition' && e.data.transactionId === cancelled[0].data.transactionId && e.sequence < cancelled[0].sequence), 'The stale end settled the forged composition: ' + JSON.stringify(guarded.map(e => e.data)));
    // The first composition's native end is held until the next composition has started: both commits, once, in order.
    send('ime-held'); await new Promise(r => setTimeout(r, 150)); send('ime-start'); await new Promise(r => setTimeout(r, 150)); send('release-held'); send('ime-finish');
    const late = texts(await readUntil(handle, 'both commits', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'commit' && e.data.text === '\u65e5\u672c'), () => f.output));
    const commits = late.filter(e => e.data.phase === 'commit');
    assert.deepEqual(commits.map(e => e.data.text), ['held', '\u65e5\u672c'], JSON.stringify(late.map(e => e.data)));
    assert.ok(commits[0].data.transactionId < commits[1].data.transactionId);
    assert.equal(api.sources().sources[0]?.available, true);
  } finally { await f.finish(); }
});
test('a capture-loss cancel never precedes a down delayed past the deadline: the source faults instead', { skip }, async () => {
  const f = await launch(), { api, send } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const handle = api.observe(api.sources().sources[0]);
    send('capture-lost-late'); await new Promise(r => setTimeout(r, 400)); send('late-down');
    const seen = await readUntil(handle, 'capture-order fault', seen => seen.some(e => e.kind === 'terminal'), () => f.output);
    const end = seen.at(-1) as DeliveredEvent; assert.equal(end.kind, 'terminal'); assert.equal(end.kind === 'terminal' && end.reason, 'capture-order-lost');
    assert.ok(!seen.some(e => e.kind === 'publication' && e.data.type === 'cancel'), JSON.stringify(seen));
    await wait(() => api.sources().sources.length === 0, 'Faulted source remained available'); assert.equal(f.ended, false);
  } finally { await f.finish(); }
});

test('the document frame hook applies Pause/Resume with in-band frontiers, fences stale commands and re-applies after navigation', { skip }, async () => {
  const f = await launch(), { api, send, controls } = f;
  const frames = async () => { const mark = f.output.length; send('frames'); return Number(await wait(() => /fixture:frames:(\d+)/.exec(f.output.slice(mark))?.[1], 'No frame count: ' + f.output)); };
  const settle = () => new Promise(r => setTimeout(r, 300));
  const result = (commandId: string, phase?: string) => wait(() => controls.find(c => c.commandId === commandId && (!phase || c.phase === phase)), `No ${commandId} result: ` + JSON.stringify(controls));
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const source = api.sources().sources[0], handle = api.observe(source), authority = appliedPauseAuthority(f.producer.bootstrap.token);
    // A real edge goes through the producer (intent first); fenced probes are crafted directly and must change nothing.
    const command = (commandId: string, revision: number, paused: boolean, extra?: object) => {
      if (!extra) { const c = f.producer.command(paused, commandId); assert.equal(c.revision, revision); send('pause ' + JSON.stringify({ ...c, authority })); return; }
      send('pause ' + JSON.stringify({ version: 1, runEpoch: 'native-run', documentEpoch: source.documentEpoch, sourceEpoch: source.sourceEpoch, commandId, revision, baseRevision: revision - 1, paused, authority, ...extra }));
    };
    assert.ok(f.trace.some(t => t.includes('"kind":"register"') && t.includes('"control":{"commandId":null,"paused":false,"revision":0}')), f.trace.join('\n'));
    const before = await frames(); await settle(); assert.ok(await frames() > before, 'Frames are not running before Pause');
    send('key'); const typed = await readUntil(handle, 'key before pause', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'up'), () => f.output);
    command('p1', 1, true);
    const paused = await readUntil(handle, 'applied pause', seen => seen.some(e => e.kind === 'control' && (e as any).phase === 'applied'), () => f.output);
    const edge = paused.at(-1) as any; assert.equal(edge.kind, 'control'); assert.equal(edge.paused, true); assert.equal(edge.revision, 1);
    const lastKey = [...typed, ...paused].filter(e => e.kind === 'publication' && e.inputKind === 'keyboard').at(-1)!;
    assert.equal(edge.sourceSequences.keyboard, lastKey.sourceSequence); assert.ok(lastKey.sequence < edge.sequence);
    const receipt = await result('p1', 'applied'); assert.equal(receipt.sequence, edge.sequence); assert.equal(receipt.paused, true);
    // Held frames: the count is frozen, yet input and controls are still serviced and published after the frontier.
    const frozen = await frames(); await settle(); assert.equal(await frames(), frozen, 'Frames advanced while paused');
    send('key'); const during = await readUntil(handle, 'key while paused', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'down'), () => f.output);
    assert.ok(during.every(e => e.kind !== 'publication' || e.sequence > edge.sequence));
    // Fences: other document, revision gap, conflicting reuse; an identical duplicate gets the cached receipt.
    command('x1', 2, false, { documentEpoch: 'other' }); assert.equal((await result('x1')).reason, 'stale-document');
    command('x2', 5, false, { baseRevision: 1 }); assert.equal((await result('x2')).reason, 'revision');
    command('p1', 1, false, {}); assert.equal((await result('p1', 'refused')).reason, 'conflict');
    const count = controls.length; command('p1', 1, true, {}); await wait(() => controls.length > count, 'No duplicate answer'); assert.deepEqual(controls.at(-1), receipt);
    send('status ' + JSON.stringify({ commandId: 'p1', authority })); await wait(() => controls.length > count + 1, 'No status answer'); assert.deepEqual(controls.at(-1), receipt);
    // Without the panel's authority (missing or wrong) a valid next edge gets no effect and no answer at all.
    command('u1', 2, false, { authority: undefined }); command('u2', 2, false, { authority: '0'.repeat(64) }); send('status ' + JSON.stringify({ commandId: 'p1' }));
    await settle(); assert.equal(controls.length, count + 2, JSON.stringify(controls.slice(count))); assert.equal(await frames(), frozen, 'An unauthenticated command resumed frames');
    command('p2', 2, false);
    const resumed = await readUntil(handle, 'applied resume', seen => seen.some(e => e.kind === 'control' && (e as any).phase === 'applied'), () => f.output);
    const resume = resumed.at(-1) as any; assert.equal(resume.paused, false); assert.ok(resume.sequence > edge.sequence); assert.equal((await result('p2', 'applied')).sequence, resume.sequence);
    const running = await frames(); await settle(); assert.ok(await frames() > running, 'Frames did not resume');
    // Navigation while paused: the new document gets the applied state before it registers, as its only initial receipt.
    command('p3', 3, true); await result('p3', 'applied'); const previous = f.loaded; send('root');
    await wait(() => f.loaded > previous && api.sources().sources[0]?.available && api.sources().sources[0].documentEpoch !== source.documentEpoch, 'No re-registration: ' + f.output);
    assert.ok(f.trace.some(t => t.includes('"kind":"register"') && t.includes('"control":{"commandId":"p3","paused":true,"revision":3}')), f.trace.join('\n'));
    const held = await frames(); await settle(); assert.equal(await frames(), held, 'A new document ran frames while the run was paused');
    command('p4', 4, false, {}); assert.equal((await result('p4')).reason, 'stale-document');
    const next = api.sources().sources[0]; assert.deepEqual(next.control, { supported: true, paused: true, known: true, revision: 3, commandId: 'p3', appliedSequence: null }); command('p5', 4, false);
    assert.equal((await result('p5', 'applied')).paused, false); const after = await frames(); await settle(); assert.ok(await frames() > after, 'Frames did not resume in the new document');
  } finally { await f.finish(); }
});

test('authenticated panel fixture: HostRunner applies both edges through the host channel and the document hook', { skip }, async () => {
  const f = await launch(), { api, send } = f;
  const frames = async () => { const mark = f.output.length; send('frames'); return Number(await wait(() => /fixture:frames:(\d+)/.exec(f.output.slice(mark))?.[1], 'No frame count: ' + f.output)); };
  const settle = () => new Promise(r => setTimeout(r, 300));
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const runner: any = new HostRunner(async () => [], async () => {});
    runner.set({ projectId: 'fixture', phase: 'running', startedMs: 1, channelUrl: f.channelUrl, paused: false, capture: { epoch: 'native-run', enabledKinds: ['mouse', 'keyboard'], changedAtMs: performance.now() } });
    runner.adoptAppliedPause(f.producer);
    const handle = api.observe(api.sources().sources[0]);
    const pausing = runner.setPaused(true); assert.equal(runner.captureState().pauseKnown, false, 'Uncertainty is published at intent');
    await pausing; assert.equal(runner.state().paused, true); assert.equal(runner.captureState().pauseKnown, true);
    const edge = await readUntil(handle, 'pause frontier', seen => seen.some(e => e.kind === 'control' && (e as any).phase === 'applied'), () => f.output);
    assert.deepEqual(edge.filter(e => e.kind === 'control').map(e => (e as any).phase), ['intent', 'applied']);
    const applied = edge.at(-1) as any; assert.equal(applied.paused, true); assert.deepEqual(api.sources().sources[0].control, { supported: true, paused: true, known: true, revision: 1, commandId: applied.commandId, appliedSequence: applied.sequence });
    const held = await frames(); await settle(); assert.equal(await frames(), held, 'Frames advanced while paused');
    send('key'); const typed = await readUntil(handle, 'key while paused', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'up'), () => f.output);
    assert.ok(typed.every(e => e.kind !== 'publication' || e.sequence > applied.sequence));
    await runner.setPaused(false); assert.equal(runner.state().paused, false);
    const resumed = (await readUntil(handle, 'resume frontier', seen => seen.some(e => e.kind === 'control' && (e as any).phase === 'applied'), () => f.output)).at(-1) as any;
    assert.equal(resumed.paused, false); assert.equal(resumed.revision, 2); assert.ok(resumed.sequence > applied.sequence);
    const running = await frames(); await settle(); assert.ok(await frames() > running, 'Frames did not resume');
    assert.equal(f.producer.staleReceipts <= 2, true); assert.equal(api.sources().sources[0].available, true);
  } finally { await f.finish(); }
});

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const outcome = (work: Promise<unknown>) => work.then(() => 'resolved', (error: Error) => 'rejected: ' + error.message);
function runnerFor(f: Awaited<ReturnType<typeof launch>>) {
  const runner: any = new HostRunner(async () => [], async () => {});
  runner.set({ projectId: 'fixture', phase: 'running', startedMs: 1, channelUrl: f.channelUrl, paused: false, capture: { epoch: 'native-run', enabledKinds: ['mouse', 'keyboard'], changedAtMs: performance.now() } });
  runner.adoptAppliedPause(f.producer); return runner;
}
test('control outlives observation: an edge held past five seconds still gets a receipt and later edges work', { skip }, async () => {
  const f = await launch();
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
    const runner = runnerFor(f); assert.equal(await f.running(), true);
    // The first command is held in transit past the producer's five-second deadline, then delivered for real.
    const held = (url: string, type: any, value: any, match: any) => type === 108 && value.revision === 1 ? sleep(5500).then(() => exchangeAppliedPause(url, type, value, match)) : exchangeAppliedPause(url, type, value, match);
    const first = outcome(runner.setPaused(true, undefined, held)); assert.equal(runner.captureState().pauseKnown, false);
    await sleep(5200); assert.equal(f.producer.descriptor?.reason, 'control-unconfirmed'); assert.equal(f.api.sources().sources.length, 0);
    assert.equal(await first, 'resolved', 'The late edge was applied by the hook: its receipt has no frontier but still decides the state');
    assert.equal(runner.state().paused, true); assert.equal(runner.captureState().pauseKnown, true); assert.equal(await f.running(), false);
    assert.equal(f.controls.at(-1).phase, 'applied'); assert.equal(f.controls.at(-1).sequence, null);
    assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(runner.state().paused, false); assert.equal(await f.running(), true);
    assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false);
    assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true); assert.equal(runner.captureState().pauseKnown, true);
  } finally { await f.finish(); }
});
test('control outlives observation: after any retirement Pause and then Resume are both applied and confirmed', { skip }, async () => {
  const f = await launch();
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
    const runner = runnerFor(f);
    assert.equal(await outcome(runner.setPaused(true)), 'resolved'); await sleep(300); assert.equal(await outcome(runner.setPaused(false)), 'resolved'); await sleep(300);
    f.producer.close('invalid-input'); await sleep(300);
    assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false); assert.equal(runner.state().paused, true);
    assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true);
    assert.equal(runner.state().paused, false); assert.equal(runner.captureState().pauseKnown, true);
    assert.equal(f.controls.filter(c => c.phase === 'applied' && c.sequence === null).length, 2, 'Edges after retirement carry no frontier');
  } finally { await f.finish(); }
});
test('an app page on the host channel sees no Pause results and cannot apply an edge', { skip }, async () => {
  const f = await launch();
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
    const runner = runnerFor(f), source = f.api.sources().sources[0];
    // The page joins the same channel first, so it would see broadcast and retained results alike.
    const page = new WebSocket(f.channelUrl); page.binaryType = 'arraybuffer'; const seen: Uint8Array[] = [];
    page.onmessage = e => { const b = new Uint8Array(e.data as ArrayBuffer); if (b[0] === 20) seen.push(b); };
    await once(page as any, 'open');
    assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false);
    const late = new WebSocket(f.channelUrl); late.binaryType = 'arraybuffer'; late.onmessage = e => { const b = new Uint8Array(e.data as ArrayBuffer); if (b[0] === 20) seen.push(b); };
    await once(late as any, 'open'); await sleep(300); assert.equal(seen.length, 0, 'A page client received a Pause result');
    // Even knowing every epoch and revision, a command without the authority does nothing and is not answered.
    const count = f.controls.length;
    page.send(encodeAppliedPause(108, { version: 1, runEpoch: 'native-run', documentEpoch: source.documentEpoch, sourceEpoch: source.sourceEpoch, commandId: 'page-forged', revision: 2, baseRevision: 1, paused: false }));
    page.send(encodeAppliedPause(109, { commandId: 'page-forged' })); await sleep(800);
    assert.equal(await f.running(), false, 'A page command resumed the app'); assert.equal(f.controls.length, count); assert.equal(seen.length, 0);
    assert.equal(runner.state().paused, true); assert.equal(f.api.sources().sources[0]?.available, true);
    assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true); assert.equal(seen.length, 0);
    page.close(); late.close();
  } finally { await f.finish(); }
});
test('a retired source still commands the current document: before the first command and after a navigation', { skip }, async () => {
  const f = await launch();
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
    const runner = runnerFor(f); f.producer.close('invalid-input'); await sleep(300);
    assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false); assert.equal(runner.state().paused, true);
    // Navigation while paused: the new document's hook starts paused; the runner learns it from the host, not observation.
    const previous = f.loaded; f.send('root'); await wait(() => f.loaded > previous, 'No navigation: ' + f.output); await sleep(300);
    assert.equal(await f.running(), false, 'A new document ran frames while the run was paused');
    assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true);
    assert.equal(runner.state().paused, false); assert.equal(runner.captureState().pauseKnown, true);
  } finally { await f.finish(); }
});
// A same-document URL change, or a navigation that starts and never commits, retires observation only: the document and
// its frame hook stay, so Pause and Resume keep applying until a new document commits.
const urlChanges = [['a hash change', 'location.hash="moved"'], ['pushState', 'history.pushState(null,"","/index.html?moved")'], ['a navigation that never commits (download)', 'location.href="download.zip"']] as const;
async function changeUrl(f: Awaited<ReturnType<typeof launch>>) {
  const loads = f.loaded; f.send('key'); await wait(() => f.output.includes('fixture:changed:'), 'No key: ' + f.output);
  await wait(() => f.api.sources().sources.length === 0, 'Observation did not retire: ' + f.output); await sleep(300);
  assert.equal(f.loaded, loads, 'A new document committed');
}
for (const [name, change] of urlChanges) {
  const page = `<script>addEventListener("keydown",()=>{${change};console.log("fixture:changed:"+location.href)})</script>`;
  test(`paused, then ${name}: Resume still applies to the same document`, { skip }, async () => {
    const f = await launch(page);
    try {
      await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
      const runner = runnerFor(f);
      assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false);
      await changeUrl(f);
      assert.equal(await f.running(), false, 'The hold was released without a command');
      assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true);
      assert.equal(runner.state().paused, false); assert.equal(runner.captureState().pauseKnown, true);
      assert.equal(f.controls.at(-1).phase, 'applied'); assert.equal(f.controls.at(-1).sequence, null);
    } finally { await f.finish(); }
  });
  test(`not paused, then ${name}: Pause and Resume apply, and a later navigation still replaces the document`, { skip }, async () => {
    const f = await launch(page);
    try {
      await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
      const runner = runnerFor(f);
      await changeUrl(f); assert.equal(await f.running(), true);
      assert.equal(await outcome(runner.setPaused(true)), 'resolved'); assert.equal(await f.running(), false); assert.equal(runner.state().paused, true);
      assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true); assert.equal(runner.state().paused, false);
      // A real commit still ends the old hook: the new document starts from the applied (paused) state and answers.
      assert.equal(await outcome(runner.setPaused(true)), 'resolved');
      const previous = f.loaded; f.send('root'); await wait(() => f.loaded > previous, 'No navigation: ' + f.output); await sleep(300);
      assert.equal(await f.running(), false, 'A new document ran frames while the run was paused');
      assert.equal(await outcome(runner.setPaused(false)), 'resolved'); assert.equal(await f.running(), true); assert.equal(runner.captureState().pauseKnown, true);
    } finally { await f.finish(); }
  });
}
test('an immediate opposite edge after a confirmed one is accepted, repeatedly', { skip }, async () => {
  const f = await launch();
  try {
    await wait(() => f.loaded > 0 && f.channelUrl && f.api.sources().sources[0]?.available, 'No source: ' + f.output);
    const runner = runnerFor(f), results: string[] = [];
    for (let i = 0; i < 5; i++) { results.push(await outcome(runner.setPaused(true))); results.push(await outcome(runner.setPaused(false))); }
    assert.deepEqual(results, Array(10).fill('resolved'));
    assert.equal(f.api.sources().sources[0].control.revision, 10); assert.equal(f.api.sources().sources[0].captureReady, true); assert.equal(await f.running(), true);
  } finally { await f.finish(); }
});
for (const route of ['replay-press', 'replay-press-devtools'])
  test(`replay and observation in one document (${route}): replayed presses count, so a capture-loss cancel still never precedes its down`, { skip }, async () => {
    const f = await launch(), { api, send } = f;
    try {
      await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
      const handle = api.observe(api.sources().sources[0]); const kinds = (s: (Seen | DeliveredEvent)[]) => s.map(e => e.kind === 'publication' ? (e as any).data.type : 'terminal:' + (e as any).reason);
      send(route); const replayed = await readUntil(handle, 'replayed release', s => s.some(e => e.kind === 'publication' && (e as any).data.type === 'up'), () => f.output);
      assert.deepEqual(kinds(replayed).filter(k => k === 'down' || k === 'up'), ['down', 'up'], 'Replayed trusted presses are published as delivered input');
      // A live press, then the window loses capture: the cancel follows that down.
      send('capture-lost'); const live = await readUntil(handle, 'capture-loss cancel', s => s.some(e => e.kind === 'terminal' || e.kind === 'publication' && (e as any).data.type === 'cancel'), () => f.output);
      const order = kinds(live); assert.ok(order.indexOf('down') >= 0 && order.indexOf('down') < order.indexOf('cancel'), JSON.stringify(order));
      send('release'); await readUntil(handle, 'live release', s => s.some(e => e.kind === 'publication' && (e as any).data.type === 'up'), () => f.output);
      // A counted live down that is not delivered before the deadline still faults: replay did not inflate the count.
      send(route); await readUntil(handle, 'second replay', s => s.some(e => e.kind === 'publication' && (e as any).data.type === 'up'), () => f.output);
      send('capture-lost-late'); const late = await readUntil(handle, 'fault', s => s.some(e => e.kind === 'terminal' || e.kind === 'publication' && (e as any).data.type === 'cancel'), () => f.output);
      assert.equal(late.at(-1)!.kind, 'terminal', JSON.stringify(kinds(late))); assert.equal((late.at(-1) as any).reason, 'capture-order-lost');
    } finally { await f.finish(); }
  });
// The page controls its DOM, so nothing it shows can explain a shortfall: a press in a genuine child frame, and one on a
// fake or real frame element that is still dispatched in this document, both end in capture-order-lost, never a cancel
// published before the down it ends (review N1: a fake namespaced "iframe", a real iframe's padding, an image object).
const fill = 'position:fixed;left:0;top:0;width:640px;height:480px;border:0';
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4e/cuAAUyApjDDfqPAAAAAElFTkSuQmCC';
for (const [name, html] of [
  ['an ordinary element', `<div style="${fill};background:#ddd"></div>`],
  ['a fake namespaced "iframe" element', `<style>@namespace f url(urn:fake);f|iframe{display:block;${fill};background:#ddd}</style><script>document.documentElement.appendChild(document.createElementNS("urn:fake","iframe"))</script>`],
  ['a real iframe\'s padding', '<iframe src="about:blank" style="position:fixed;left:0;top:0;width:10px;height:10px;border:0;padding:0 0 470px 630px;background:#ddd"></iframe>'],
  ['an object showing an image', `<object type="image/png" data="${pixel}" style="${fill}"></object>`],
  ['an embed showing an image', `<embed type="image/png" src="${pixel}" style="${fill}">`],
] as const)
  test(`a down delivered after the capture-loss deadline over ${name} faults the source, never following its cancel`, { skip }, async () => {
    const f = await launch(html), { api, send } = f;
    try {
      await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output); await new Promise(r => setTimeout(r, 300));
      const handle = api.observe(api.sources().sources[0]); const kinds = (s: (Seen | DeliveredEvent)[]) => s.map(e => e.kind === 'publication' ? (e as any).data.type : 'terminal:' + (e as any).reason);
      // A delivered press with a capture loss: the cancel follows its down, as over any element of this document.
      send('capture-lost'); const first = kinds(await readUntil(handle, 'cancel', s => s.some(e => e.kind === 'terminal' || e.kind === 'publication' && (e as any).data.type === 'cancel'), () => f.output));
      assert.ok(first.indexOf('down') >= 0 && first.indexOf('down') < first.indexOf('cancel'), JSON.stringify(first));
      send('release'); await readUntil(handle, 'release', s => s.some(e => e.kind === 'publication' && (e as any).data.type === 'up'), () => f.output);
      // A down counted before the next loss but delivered after the deadline: the source faults instead.
      send('capture-lost-late'); await new Promise(r => setTimeout(r, 450)); send('late-down');
      const late = kinds(await readUntil(handle, 'capture-order fault', s => s.some(e => e.kind === 'terminal'), () => f.output));
      assert.ok(!late.includes('cancel'), 'Cancel published before its down: ' + JSON.stringify(late));
      assert.equal(late.at(-1), 'terminal:capture-order-lost', JSON.stringify(late));
    } finally { await f.finish(); }
  });
test('a capture loss after a press inside a genuine child frame faults the source instead of publishing a cancel', { skip }, async () => {
  const f = await launch(`<iframe name="fixture-child" src="child.html" style="${fill}"></iframe>`), { api, send } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output); await new Promise(r => setTimeout(r, 300));
    const handle = api.observe(api.sources().sources[0]); const kinds = (s: (Seen | DeliveredEvent)[]) => s.map(e => e.kind === 'publication' ? (e as any).data.type : 'terminal:' + (e as any).reason);
    send('capture-lost'); const seen = kinds(await readUntil(handle, 'capture-order fault', s => s.some(e => e.kind === 'terminal' || e.kind === 'publication' && (e as any).data.type === 'cancel'), () => f.output));
    assert.ok(!seen.includes('down'), 'The press went to the child frame: ' + JSON.stringify(seen));
    assert.equal(seen.at(-1), 'terminal:capture-order-lost', JSON.stringify(seen));
  } finally { await f.finish(); }
});
test('a native composition start arriving after its DOM start: a stale end plus a forged end cannot settle the composition', { skip }, async () => {
  const f = await launch(), { api, send } = f;
  try {
    await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
    const handle = api.observe(api.sources().sources[0]), texts = (seen: Seen[]) => seen.filter(e => e.kind === 'publication' && e.data.type === 'text');
    // One whole composition, so the latest native composition has ended; then a stale native cancel lingers.
    send('ime'); await readUntil(handle, 'first commit', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'commit'), () => f.output);
    send('stale-end'); send('forge-on-start'); await wait(() => f.output.includes('fixture:forge-armed'), 'Forge not armed');
    send('ime-start-late'); await new Promise(r => setTimeout(r, 200)); send('native-start'); await new Promise(r => setTimeout(r, 150)); send('ime-cancel');
    const guarded = texts(await readUntil(handle, 'native cancel', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'cancel'), () => f.output));
    const cancelled = guarded.filter(e => e.data.phase === 'cancel');
    assert.equal(cancelled.length, 1, JSON.stringify(guarded.map(e => e.data)));
    // The native update reached the document before the composition settled: the stale end did not settle it at its start.
    assert.ok(guarded.some(e => e.data.phase === 'composition' && e.data.text === '\u306b' && e.data.transactionId === cancelled[0].data.transactionId && e.sequence < cancelled[0].sequence), 'The stale end settled the forged composition: ' + JSON.stringify(guarded.map(e => e.data)));
    send('ime'); const after = texts(await readUntil(handle, 'next commit', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'commit'), () => f.output));
    assert.equal(after.filter(e => e.data.phase === 'commit').length, 1); assert.equal(api.sources().sources[0]?.available, true);
  } finally { await f.finish(); }
});
// Review N2: an IME composition while no editable has focus reports a native start (and end) no DOM composition ever
// claims. Such an orphan is dropped at the document's next focus change, so a later composition whose own native start
// is late still waits for it: the orphan's stale end plus a page-forged end cannot settle it, and its real commit is
// published. The control runs the same steps without the orphan.
const blurring = '<script>setInterval(()=>{const e=document.getElementById("edit");if(window.blockEdit===true){if(document.activeElement===e)e.blur();}else if(window.blockEdit===false&&document.activeElement!==e)e.focus();},5)</script>';
for (const orphan of [true, false])
  test(`a late native start after ${orphan ? 'an orphan native composition' : 'a refocus (control)'}: a stale end plus a forged end cannot settle the composition`, { skip }, async () => {
    const f = await launch(blurring), { api, send } = f;
    try {
      await wait(() => f.loaded > 0 && api.sources().sources[0]?.available && api.sources().sources[0], 'No real source registered: ' + f.output);
      const handle = api.observe(api.sources().sources[0]), texts = (seen: Seen[]) => seen.filter(e => e.kind === 'publication' && e.data.type === 'text');
      send('ime'); await readUntil(handle, 'first commit', seen => seen.some(e => e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'commit'), () => f.output);
      send('block'); await wait(() => f.output.includes('fixture:blocked'), 'Not blocked'); await new Promise(r => setTimeout(r, 100));
      if (orphan) { send('ime-cancel'); await new Promise(r => setTimeout(r, 200)); }
      send('unblock'); await new Promise(r => setTimeout(r, 200));
      send('forge-on-start'); await wait(() => f.output.includes('fixture:forge-armed'), 'Forge not armed');
      send('ime-start-late'); await new Promise(r => setTimeout(r, 250)); send('native-start'); await new Promise(r => setTimeout(r, 150)); send('ime-finish');
      const seen = texts(await readUntil(handle, 'real commit', seen => seen.some(e => e.kind === 'terminal' || e.kind === 'publication' && e.data.type === 'text' && e.data.phase === 'commit' && e.data.text === '\u65e5\u672c'), () => f.output));
      assert.ok(!seen.some(e => e.data.phase === 'cancel'), 'A stale end plus a forged end settled the composition: ' + JSON.stringify(seen.map(e => e.data)));
      assert.equal(seen.filter(e => e.data.phase === 'commit' && e.data.text === '\u65e5\u672c').length, 1, JSON.stringify(seen.map(e => e.data)));
      assert.equal(api.sources().sources[0]?.available, true);
    } finally { await f.finish(); }
  });
