// Explicit real-CEF lane. Synthetic kind sinks certify transport/application receipts, NOT input fidelity.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { appLaunchUrl } from '@app/runtime/core';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness, handsMessage } from '@app/runtime/testing';
import { decodeMessage } from '@app/runtime';
import type { RecordedInputEvent, RecordedInputState } from '@app/runtime/recorded-input';
import { RecordedInputBroker } from '../src/recorded-input.ts';
import { ManagedNativeInputRun } from '../src/recorded-input-native.ts';
import { nativeInputDocumentPolicy } from '../src/recorded-input-policy.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';
import { PanelExtensions } from '../src/panel-extensions.ts';
import { PLUGIN_PREFS } from '../src/plugin-manager.ts';
import { randomUUID } from 'node:crypto';
import { finishRecordedInputFixture, waitForFileRelease } from './recorded-input-fixture-cleanup.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
const runtime = process.env.XRB_TEST_RECORDED_INPUT_HOST ?? process.env.XRB_TEST_PUBLISHED_HOST ?? (process.env.XRB_TEST_NATIVE_WORKSPACE ? (await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir : undefined);
const enabled = process.platform === 'win32' && !!runtime;
const conformanceTracks = recordedInputConformanceV1.tracks, order = recordedInputConformanceV1.cases.find(c => c.id === 'global-equal-time-order')!;
const events = order.steps.map(s => s.payload as RecordedInputEvent);
const wait = async (predicate: () => boolean, timeout = 7000) => {
  const end = performance.now() + timeout;
  while (!predicate()) { if (performance.now() > end) throw new Error('CEF consumer boundary did not reach expected state'); await new Promise(r => setTimeout(r, 10)); }
};
async function setup(t: any, noModes = false, crossSite = false, mouse = false, hands: false | { policy?: 'native' | 'off'; stereo?: boolean } = false) {
  assert.ok(runtime, 'Native runtime is required in this explicit lane');
  // Mouse mode: one real mouse track bound to the real managed adapter and native CEF sink.
  const tracks = hands ? conformanceTracks.filter(t => t.kind === 'hands' || mouse && t.kind === 'mouse').map(t => t.kind === 'hands' ? ({ ...t, mode: 'raw', stage: 'provider-publication', stateRecords: 1 as const }) : t) : mouse ? conformanceTracks.filter(t => t.kind === 'mouse') : conformanceTracks;
  const root = await temporaryDirectory(t, { prefix: 'recorded-cef' });
  const bundle = await build({ entryPoints: [path.join(REPO, 'packages/control-panel/test/recorded-input-cef-page.ts')], bundle: true, format: 'iife', platform: 'browser', write: false, alias: { three: path.dirname(path.dirname(createRequire(createRequire(import.meta.url).resolve('@app/runtime')).resolve('three'))) }, define: { __RECORDED_INPUT_FIXTURE_TRACKS__: JSON.stringify(tracks), __RECORDED_INPUT_FIXTURE_MOUSE__: JSON.stringify(mouse), __RECORDED_INPUT_FIXTURE_HANDS__: JSON.stringify(!!hands) } });
  const snapshots = new Map<string, any>(), commands = new Map<string, object[]>(); let commandId = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://127.0.0.1'); res.setHeader('cache-control', 'no-store');
    if (url.pathname === '/pages/app.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
    if (url.pathname === '/fixture-command') { const page = url.searchParams.get('page')!; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(commands.get(page) ?? [])); commands.delete(page); return; }
    if (url.pathname === '/fixture-input' && hands) {
      const chunks: Buffer[] = []; let size = 0;
      req.on('data', data => { chunks.push(data); if ((size += data.length) > 1024) req.destroy(); });
      req.on('end', () => {
        const c = JSON.parse(Buffer.concat(chunks).toString());
        if (c.stop) { child.stdin!.write('hands-stream-stop\n'); res.end('ok'); return; }
        const bytes = handsMessage([{ id: c.handId ?? 2, pinch: !!c.pinch, grabbing: !!c.grab, at: c.at }], c.captureTimeMs);
        child.stdin!.write((c.stream ? 'hands-stream-hex ' : 'hands-hex ') + Buffer.from(bytes).subarray(16).toString('hex') + '\n'); res.end('ok');
      }); return;
    }
    if (url.pathname === '/fixture-trace') {
      let body = ''; req.on('data', data => { body += data; if (body.length > 1024 * 1024) req.destroy(); });
      req.on('end', () => { const trace = JSON.parse(body); if (!snapshots.has(trace.page) || trace.revision > snapshots.get(trace.page).revision) snapshots.set(trace.page, trace); res.end('ok'); }); return;
    }
    res.setHeader('content-type', 'text/html'); res.end('<!doctype html><body><script src="/pages/app.js"></script>');
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as any).port}`;
  const rootOrigin = crossSite ? origin.replace('127.0.0.1', 'localhost') : origin;
  const url = `${rootOrigin}/root?app-panel=${encodeURIComponent(origin + '/')}&app-project=root&app-hand=${hands ? hands.policy ?? 'native' : 'off'}&app-mouse=1`;
  const childUrl = appLaunchUrl(`${origin}/preview/child/index.html`, { returnUrl: url });
  let wall = 1000; const approvals: object[] = [];
  const broker = new RecordedInputBroker({ now: () => wall });
  const run = new ManagedNativeInputRun(broker, { origin, root: { url, appId: 'root', surfaceId: 'native-main', label: 'Fixture root', enabledKinds: hands && hands.policy === 'off' ? [] : tracks.map(t => t.kind) },
    async approveDocument(href, root) { const result = nativeInputDocumentPolicy(href, root, origin, [{ prefix: '/preview/child/', generations: false, appId: 'child', label: 'Fixture child', enabledKinds: ['hands'] }]); approvals.push({ url: href, approved: result }); return result; } });
  const lifecycle: object[] = []; const receive = (run as any).receive.bind(run);
  (run as any).receive = (bytes: Buffer) => { const p = JSON.parse(bytes.toString()); lifecycle.push({ type: p.type, generation: p.documentGeneration, frameId: p.frameId, error: p.error, reason: p.reason, supported: p.supported, result: p.result, role: p.ack?.role, sequence: p.ack?.sequence, trackId: p.ack?.trackId, clipSequence: p.ack?.clipSequence }); receive(bytes); };
  const modes = path.join(root, 'fixture-modes.json'); await fs.writeFile(modes, JSON.stringify({ stereo: !!hands && !!hands.stereo, modes: noModes ? [] : tracks.map(t => ({ kind: t.kind, schema: t.schema, mode: t.mode, available: true, reason: '' })) }));
  const child = spawn(path.join(runtime!, 'recorded-input-cef-tests.exe'), [url, path.join(root, 'cache'), modes], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, APP_RECORDED_INPUT: JSON.stringify(run.bootstrap) } });
  let output = '', lines = ''; const exited = new Promise<number | null>((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  child.stdout!.setEncoding('utf8').on('data', (data: string) => {
    output += data; lines += data;
    for (;;) { const at = lines.indexOf('\n'); if (at < 0) break; const line = lines.slice(0, at).trim(); lines = lines.slice(at + 1); if (line.startsWith('@recorded-input ')) run.attach(JSON.parse(line.slice(16))); }
  });
  child.stderr!.setEncoding('utf8').on('data', (data: string) => { output += data; });
  const owner = new AbortController();
  const scope = { owner: 'fixture-recorder', workspace: path.join(root, 'workspace'), signal: owner.signal }; await fs.mkdir(scope.workspace);
  const cap = broker.capability(scope);
  const command = async (type: string, fields: object = {}, page = '/root', acknowledge = true) => {
    const id = ++commandId; commands.set(page, [...commands.get(page) ?? [], { type, id, ...fields }]);
    if (acknowledge) await wait(() => (snapshots.get(page)?.lastCommand ?? 0) >= id);
  };
  onTeardown(t, async () => {
    // Join only our fixture process. Never discover/kill a tracker, host singleton or external browser.
    let exitPage = '/root';
    await finishRecordedInputFixture([
      () => stopLiveHand(command),
      async () => {
        exitPage = new URL([...(run as any).scopes.values()].at(-1)?.document.url ?? url).pathname;
        await fs.writeFile(path.join(root, 'state.json'), JSON.stringify({ case: t.name, targets: broker.targets(), closed: (run as any).closed, generation: (run as any).generation,
          approvals, lifecycle, cleanup: await Promise.race([(run as any).authority?.cleanup, Promise.resolve('pending')]), documents: [...(run as any).scopes.values()].map((s: any) => ({ generation: s.document.documentGeneration, url: s.document.url, retired: s.retired, alive: s.alive, registered: s.registered })), snapshots: [...snapshots] }, null, 2));
      },
      () => run.close(),
      () => broker.close(),
      async () => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        await command('done', {}, exitPage, false);
        const timer = setTimeout(() => child.kill(), 3000);
        try { await exited; } finally { clearTimeout(timer); }
      },
      // However the host ended, its CEF helper processes may still hold the debug log the folder removal must delete.
      () => waitForFileRelease(path.join(root, 'cache', 'chrome_debug.log')),
      async () => { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); },
      () => fs.writeFile(path.join(root, 'diagnostics.log'), output),
    ]);
    // Preserve fixture evidence with no bootstrap key, private nonce or routine typed payload logs.
  });
  await wait(() => snapshots.has('/root'));
  // A bind that reaches the page before its script runs is delivered inside the Runtime constructor,
  // before the app calls bindMouse: that first ready reports mouse-unbound and the support update
  // after bindMouse makes it available. Adopting in between is refused kind-unavailable.
  if (!noModes) await wait(() => cap.targets().targets.length === 1 && cap.targets().targets[0].supported.every(s => s.available || !s.enabled));
  let requestId = 0, state: RecordedInputState;
  const host = async (line: string, expect: string) => {
    // Fixture-only stand-in for presenter window input / focus loss; waits for the host's own echo.
    const at = output.length, before = output.split(expect).length; child.stdin!.write(line + '\n'); await wait(() => output.split(expect).length > before); return output.slice(at);
  };
  return { root, run, broker, cap, command, snapshots, tracks, childUrl, url, lifecycle, host, abortOwner: () => owner.abort(), output: () => output, target: () => cap.targets().targets[0],
    async adopt() { const target = cap.targets().targets[0]; return state = await cap.adopt({ requestId: `fixture-${++requestId}`, targetId: target.targetId, targetEpoch: target.targetEpoch, consumerEpoch: target.consumerEpoch, clipId: 'synthetic-clip', tracks, durationMs: 1000, inMs: 0, outMs: 1000, positionMs: 0, firstOffsetMs: 0, ...(tracks.length > 1 ? { firstInputOffsets: Object.fromEntries(tracks.map(t => [t.kind, 0])) } : {}) }); },
    async control(action: Parameters<typeof cap.control>[0]['action'], fields: object = {}) { const s = cap.state(state.leaseId); return state = await cap.control({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, commandId: s.commandId + 1, action, ...fields }); },
    send(event: RecordedInputEvent, nextOffsetMs: number | null, nextInputOffsets?: Record<string, number>) { const s = cap.state(state.leaseId); return cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, event, nextOffsetMs, phase: 'play', ...(tracks.length > 1 ? { nextInputOffsets: nextInputOffsets ?? Object.fromEntries(events.filter(e => e.clipSequence > event.clipSequence && tracks.some(t => t.trackId === e.trackId)).map(e => [tracks.find(t => t.trackId === e.trackId)!.kind, e.offsetMs])) } : {}) }); },
    advance(ms: number) { wall += ms; broker.tick(); }, get state() { return cap.state(state.leaseId); },
  };
}

test('real CEF applies shared mixed-kind ordering and independent consumer Pause/Stop without rendering', { skip: !enabled, timeout: 35000 }, async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete'); let index = 0;
  const harness = createRecordedInputConformanceHarness({ async dispatch(_op, payload) { await f.send(payload as RecordedInputEvent, ++index < 3 ? 0 : null); await wait(() => f.snapshots.get('/root').effects.filter((e: any) => e.role === 'consume').length >= index); }, drive() { f.broker.tick(); }, snapshot() { return { delivered: (f.snapshots.get('/root')?.effects ?? []).filter((e: any) => e.role === 'consume').map((e: any) => `${e.event.trackId}:${e.event.clipSequence}`) }; } });
  await harness.run(order); await wait(() => f.snapshots.get('/root').effects.filter((e: any) => e.role === 'consume').length === 3);
  const received = f.snapshots.get('/root').effects.filter((e: any) => e.role === 'consume');
  assert.deepEqual(received.map((e: any) => e.event), events); assert.ok(received.every((e: any) => e.mappedTimeMs === 1000));
  await f.command('foreign-frame'); assert.equal(f.snapshots.get('/root').foreign, false); assert.equal(f.cap.targets().targets.length, 1);
  f.run.setPaused(true); await wait(() => f.state.phase === 'paused'); f.run.setPaused(false); await wait(() => f.state.phase === 'playing');
  assert.equal(f.snapshots.get('/root').renderTicks, 0); await f.control('release');
  await f.adopt(); await f.control('reconstructionComplete'); await f.command('block', { kind: 'mouse' });
  const pending = f.send(events[0], 0); const rejection = assert.rejects(pending);
  await wait(() => f.snapshots.get('/root').entered.filter((e: any) => e.kind === 'mouse').length === 2);
  f.run.setPaused(true); // occupy control as well as data, then cancel both through real Stop cleanup
  await new Promise(r => setTimeout(r, 30));
  const stopping = f.control('release'); await wait(() => f.snapshots.get('/root').entered.some((e: any) => e.kind === 'mouse' && e.cancelled)); await f.command('unblock', { kind: 'mouse' });
  await rejection; await stopping; assert.equal(f.state.credit, 0);
  await wait(() => f.snapshots.get('/root').gates.length === 0);
  assert.equal(f.snapshots.get('/root').effects.filter((e: any) => e.role === 'consume').length, 3);
});

test('real CEF retains cleanup-only resync after URL retirement, then admits the actual child policy', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t); const original = f.target(); await f.adopt(); await f.command('unready'); await f.command('hash');
  await wait(() => f.cap.targets().targets.length === 0 && f.state.phase === 'awaiting-live-resync');
  assert.throws(() => f.broker.activities.capability({ owner: 'other', workspace: path.join(f.root, 'workspace'), signal: new AbortController().signal }).reserveCapture(), /activity-busy/);
  await f.command('resync'); await wait(() => f.state.phase === 'failed' && f.state.reason === 'target-retired');
  await f.command('navigate', { url: f.childUrl }, '/root', false); await wait(() => f.cap.targets().targets.length === 1);
  const target = f.target(); assert.equal(target.label, 'Fixture child'); assert.equal(target.targetId, original.targetId); assert.notEqual(target.consumerEpoch, original.consumerEpoch);
  assert.deepEqual(target.supported.filter(s => s.enabled).map(s => s.kind), ['hands']); await assert.rejects(f.adopt(), /kind-disabled/);
});

test('real CEF cross-site child and return use browser-owned generations and reject old consumers', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t, false, true), original = f.target();
  assert.notEqual(new URL(f.url).hostname, new URL(f.childUrl).hostname);
  assert.ok(nativeInputDocumentPolicy(f.childUrl, f.run.bootstrap.root, new URL(f.childUrl).origin,
    [{ prefix: '/preview/child/', generations: false, appId: 'child', label: 'Fixture child', enabledKinds: ['hands'] }]));
  await f.command('navigate', { url: f.childUrl }, '/root', false);
  await wait(() => f.target()?.consumerEpoch !== original.consumerEpoch && f.target()?.label === 'Fixture child');
  const child = f.target();
  assert.deepEqual(child.supported.filter(s => s.enabled).map(s => s.kind), ['hands']);
  await f.command('navigate', { url: f.url }, '/preview/child/index.html', false);
  await wait(() => f.target()?.label === original.label && f.target()?.consumerEpoch !== original.consumerEpoch);
  const returned = f.target(); assert.notEqual(returned.consumerEpoch, child.consumerEpoch);
  assert.deepEqual(returned.supported.filter(s => s.enabled).map(s => s.kind), conformanceTracks.map(t => t.kind));
  for (const [index, old] of [original, child].entries()) await assert.rejects(f.cap.adopt({ requestId: `stale-${index}`, targetId: old.targetId,
    targetEpoch: old.targetEpoch, consumerEpoch: old.consumerEpoch, clipId: 'old-context', tracks: conformanceTracks, durationMs: 1000, inMs: 0, outMs: 1000, positionMs: 0, firstOffsetMs: null }), /target-unavailable/);
  const documents = f.lifecycle.filter((p: any) => p.type === 'document') as { generation: number; frameId: string }[];
  assert.equal(documents.length, 3); assert.notEqual(documents[0].frameId, documents[1].frameId, 'actual cross-process main frame replacement');
  assert.ok(documents.every((p, i) => !i || p.generation > documents[i - 1].generation), 'run-wide observations do not restart with renderer-local counters');
  await f.adopt(); await f.control('release');
});

test('real CEF cannot turn a wrong-role applied reply into consumption credit', { skip: !enabled, timeout: 25000 }, async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete'); await f.command('forge-role');
  await assert.rejects(f.send(events[0], 0), /consumer-ack-invalid/); await wait(() => f.state.phase === 'failed');
  assert.equal(f.state.consumedSequence, 0); assert.equal(f.state.credit, 0);
});

test('real CEF supported-kind refusal is atomic and actual peer loss fails pending resync without returning activity', { skip: !enabled, timeout: 25000 }, async t => {
  const f = await setup(t); await f.command('unavailable', { kind: 'mouse' });
  await wait(() => f.target().supported.some(s => s.kind === 'mouse' && !s.available));
  await assert.rejects(f.adopt(), /kind-unavailable/); assert.deepEqual(f.snapshots.get('/root').gates, []);
  // A fresh admitted inventory containing only implemented available kinds is a separate synthetic clip.
  const target = f.target(); const adopted = await f.cap.adopt({ requestId: 'live-loss', targetId: target.targetId, targetEpoch: target.targetEpoch, consumerEpoch: target.consumerEpoch,
    clipId: 'hands-only-fixture', tracks: conformanceTracks.filter(t => t.kind === 'hands'), durationMs: 1000, inMs: 0, outMs: 1000, positionMs: 0, firstOffsetMs: null });
  await f.command('unready'); await f.command('hash'); await wait(() => f.cap.state(adopted.leaseId).phase === 'awaiting-live-resync');
  const before = f.cap.state(adopted.leaseId); await f.command('done', {}, '/root', false);
  await wait(() => f.cap.state(adopted.leaseId).reason === 'cleanup-unverified');
  assert.ok(f.cap.state(adopted.leaseId).timelineEpoch > before.timelineEpoch);
  assert.throws(() => f.broker.acknowledgeLiveResync(before.targetId, before.consumerEpoch, before.leaseId, before.timelineEpoch), /consumer-ack-invalid/);
  assert.throws(() => f.broker.activities.capability({ owner: 'other', workspace: path.join(f.root, 'workspace'), signal: new AbortController().signal }).reserveCapture(), /activity-busy/);
});

test('real CEF transport/codecs and a page declaration do not advertise absent compiled native modes', { skip: !enabled, timeout: 20000 }, async t => {
  const f = await setup(t, true); await new Promise(r => setTimeout(r, 200));
  assert.deepEqual(f.cap.targets().targets, []); const keys = f.snapshots.get('/root').hostKeys;
  assert.ok(keys.includes('recordedInputListen')); assert.ok(!keys.includes('recordedInputEnabled')); assert.ok(!keys.includes('token')); assert.ok(!keys.includes('nonce'));
});

// ---- Managed hands: actual Runtime (only GPU drawing stubbed), ordinary native live channel. ----
const handSnapshot = (f: any, page = '/root') => f.snapshots.get(page)?.realHands;
function handEvent(sequence: number, offsetMs = 0, options: { pinch?: boolean; grabbing?: boolean; id?: number; point?: [number, number, number] } = {}): RecordedInputEvent {
  const frame = decodeMessage(handsMessage([{ id: options.id ?? 1, pinch: options.pinch, grabbing: options.grabbing,
    ...(options.point ? { keypoints: Array.from({ length: 21 }, () => options.point!) } : {}) }], offsetMs, sequence)) as any;
  return { trackId: 'hands', trackSequence: sequence, clipSequence: sequence, offsetMs, sourceSequence: sequence, originalCaptureMs: offsetMs, originalPublishMs: offsetMs + 5, arrivalMs: null, uncertaintyMs: 0, origin: 'source', data: { type: 'hands', frame } };
}
test('real CEF hands: actual Runtime consumes in stereo, fences live and releases without rendering', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t, false, false, false, { stereo: true });
  await wait(() => handSnapshot(f)?.connected); assert.equal(handSnapshot(f).policy, 'native'); assert.equal(handSnapshot(f).stereo, true);
  assert.equal(f.target().inputFrontiers, 1); assert.equal(f.target().stateRecords, 1);
  await f.adopt(); await f.control('reconstructionComplete');
  await f.send(handEvent(1), 16); await wait(() => handSnapshot(f).hands[0]?.id === 1);
  await f.command('hands-live', { handId: 99 }); await wait(() => handSnapshot(f).received > 0);
  assert.equal(handSnapshot(f).hands[0].id, 1, 'muted live never enters the shared ingress');
  f.advance(16); await f.send(handEvent(2, 16), null); assert.equal(f.state.consumedSequence, 2);
  await f.command('hands-freeze', { value: true }); await f.control('release');
  assert.equal(f.state.phase, 'awaiting-live-resync'); await wait(() => handSnapshot(f).active === false && !handSnapshot(f).hands.length);
  await f.command('hands-live', { handId: 3 }); await wait(() => f.state.phase === 'realtime');
  await f.command('hands-freeze', { value: false }); await wait(() => handSnapshot(f).hands[0]?.id === 3);
});
test('real CEF hands: missing native mode cannot be supplied by the actual Runtime declaration', { skip: !enabled, timeout: 20000 }, async t => {
  const f = await setup(t, true, false, false, {}); await wait(() => handSnapshot(f)?.connected);
  assert.deepEqual(f.cap.targets().targets, []); assert.equal(handSnapshot(f).active, false);
});
test('real CEF hands: disabled policy refuses before acquisition/reset', { skip: !enabled, timeout: 20000 }, async t => {
  const f = await setup(t, false, false, false, { policy: 'off' }); await assert.rejects(f.adopt(), /kind-disabled/);
  assert.equal(handSnapshot(f).policy, 'off'); assert.equal(handSnapshot(f).active, false);
});
// ---- Managed native mouse: real CEF input into the leased document, observed by real DOM listeners. ----
const pointer = (seq: number, action: 'down' | 'up' | 'move' | 'wheel', x: number, y: number, button: number, buttons: number, extra: object = {}): RecordedInputEvent => ({
  trackId: 'mouse', trackSequence: seq, clipSequence: seq, offsetMs: 0, sourceSequence: seq, originalCaptureMs: 0, originalPublishMs: 0, arrivalMs: 0, uncertaintyMs: 0, origin: 'source',
  data: { type: 'pointer', action, pointerId: 1, button, buttons, modifiers: { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false }, x, y, width: 640, height: 480, scale: 1,
    mapping: 'app-surface/1', mode: 'absolute', wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel', captureGeneration: 0, ...extra } as any,
});
const seqOf = (f: any) => f.state.consumedSequence as number;
const trusted = (f: any, type: string) => (f.snapshots.get('/root')?.dom ?? []).filter((e: any) => e.type === type && e.trusted);
async function mouseLane(t: any) {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true); await f.adopt(); await f.control('reconstructionComplete'); let seq = 0;
  const send = async (action: 'down' | 'up' | 'move' | 'wheel', x: number, y: number, button: number, buttons: number, extra: object = {}) => {
    const consumed = f.state.consumedSequence; await f.send(pointer(++seq, action, x, y, button, buttons, extra), 0);
    await wait(() => { f.broker.tick(); return f.state.consumedSequence > consumed; });
  };
  return { f, send };
}

test('real CEF mouse: trusted native down/up activate once, with the applied receipt after document dispatch', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('move', .25, .5, -1, 0); await send('down', .25, .5, 0, 1);
  // The applied receipt is credited only after the guard observed the trusted dispatch.
  const down = trusted(f, 'pointerdown'); assert.equal(down.length, 1); assert.deepEqual([down[0].x, down[0].y, down[0].button], [160, 240, 0]);
  assert.equal(trusted(f, 'mousedown').length, 1);
  await send('up', .25, .5, 0, 0); await wait(() => trusted(f, 'click').length === 1);
  assert.equal(trusted(f, 'pointerup').length, 1); assert.equal(f.snapshots.get('/root').sdkCancels.length, 1, 'only the adoption cancel');
  // Right button: trusted contextmenu from real input. Back button: the five-button DevTools sink.
  await send('down', .25, .5, 2, 2); await send('up', .25, .5, 2, 0); await wait(() => trusted(f, 'contextmenu').length === 1);
  await send('down', .25, .5, 3, 8); assert.equal(trusted(f, 'pointerdown').at(-1).button, 3); await send('up', .25, .5, 3, 0);
  await f.control('release'); assert.equal(f.state.credit, 0);
});

test('real CEF mouse: wheel reaches the hovered scroller and its default scroll', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('move', .75, .5, -1, 0); await send('wheel', .75, .5, -1, 0, { wheelY: 120 });
  await wait(() => f.snapshots.get('/root').scrollTop > 0);
  const wheel = trusted(f, 'wheel'); assert.equal(wheel.length, 1); assert.ok(wheel[0].deltaY > 0); assert.equal(wheel[0].target, 'scroller');
  await f.control('release');
});

test('real CEF mouse: Pause cancels a replayed hold source-scoped, without a release activation', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 0, 1); await f.command('clear-dom');
  await f.control('pause');
  // Native cleanup release is suppressed before app listeners; the app sees one tagged cancel instead.
  await wait(() => (f.snapshots.get('/root').dom ?? []).some((e: any) => e.type === 'pointercancel'));
  const dom = f.snapshots.get('/root').dom;
  assert.deepEqual(dom.filter((e: any) => ['pointerup','mouseup','click'].includes(e.type)), []);
  assert.ok(dom.find((e: any) => e.type === 'pointercancel').tagged); assert.ok(f.snapshots.get('/root').sdkCancels.includes('pause'));
  // The cancelled recorded button stays blocked: its later recorded up activates nothing.
  await f.control('resume'); await send('up', .25, .5, 0, 0);
  assert.deepEqual(f.snapshots.get('/root').dom.filter((e: any) => ['pointerup','click'].includes(e.type)), []);
  await send('down', .25, .5, 0, 1); await send('up', .25, .5, 0, 0);
  await wait(() => trusted(f, 'click').length === 1); await f.control('release');
});

test('real CEF mouse: live window mouse is fenced while leased and returns only after a neutral resync', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await f.host('live-down 10 10', '@fixture live down'); assert.match(f.output(), /@fixture live down muted/);
  await send('down', .25, .5, 0, 1); await send('up', .25, .5, 0, 0);
  const leaseId = f.state.leaseId; await f.control('release');
  // The live button went down while muted: control stays fenced until a neutral live observation.
  await wait(() => f.cap.state(leaseId).phase === 'awaiting-live-resync');
  assert.equal(trusted(f, 'pointerdown').filter((e: any) => e.x === 10).length, 0);
  await f.host('live-up 10 10', '@fixture live up'); assert.match(f.output(), /@fixture live up muted/);
  await wait(() => f.cap.state(leaseId).phase !== 'awaiting-live-resync');
  await f.host('live-down 20 20', '@fixture live down delivered'); await f.host('live-up 20 20', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').some((e: any) => e.x === 20));
});

test('real CEF mouse: focus loss cancels the hold natively and a page-forged early receipt fails closed', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 0, 1); await f.command('clear-dom');
  await f.host('focus-lost', '@fixture focus-lost');
  await wait(() => f.snapshots.get('/root').sdkCancels.includes('blur'));
  assert.deepEqual((f.snapshots.get('/root').dom ?? []).filter((e: any) => e.type === 'click'), []);
  await f.command('forge-early'); const consumed = f.state.consumedSequence;
  await assert.rejects(f.send(pointer(seqOf(f) + 1, 'move', .5, .5, -1, 0), 0));
  await wait(() => f.state.phase === 'failed'); assert.equal(f.state.reason, 'cleanup-unverified', 'the native session ended: consumer lost'); assert.equal(f.state.consumedSequence, consumed);
});


test('real CEF mouse: modifiers, a prevented down and same-point moves are exact native input', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  const shift = { modifiers: { shift: true, ctrl: true, alt: false, meta: false, capsLock: false, numLock: false } };
  await send('move', .5, .5, -1, 0); const moves = trusted(f, 'pointermove').length;
  await send('move', .5, .5, -1, 0); assert.equal(trusted(f, 'pointermove').length, moves, 'same point and state: nothing to dispatch');
  await f.command('prevent-down', { value: true });
  await send('down', .5, .5, 0, 1, shift); const down = trusted(f, 'pointerdown').at(-1); assert.ok(down.shift && down.ctrl && !down.alt);
  // A prevented pointerdown suppresses compatibility mousedown; the receipt still completes from pointerdown.
  assert.equal(trusted(f, 'mousedown').length, 0);
  await f.command('prevent-down', { value: false }); await send('up', .5, .5, 0, 0, shift); await wait(() => trusted(f, 'click').length === 1);
  assert.ok(trusted(f, 'click')[0].shift); await f.control('release');
});

test('real CEF mouse: Stop and seek during a replayed hold release nothing into the app', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 2, 2); await f.command('clear-dom');
  await f.control('seek', { positionMs: 0, firstOffsetMs: 0 }); await wait(() => (f.snapshots.get('/root').dom ?? []).some((e: any) => e.type === 'pointercancel'));
  assert.deepEqual(f.snapshots.get('/root').dom.filter((e: any) => ['pointerup','mouseup','click','auxclick','contextmenu'].includes(e.type)), []);
  // Without a checkpoint the seek leaves state unknown: a recorded down is withheld until neutral evidence.
  await f.control('reconstructionComplete'); await send('down', .25, .5, 0, 1); assert.equal(trusted(f, 'pointerdown').length, 0);
  await send('up', .25, .5, 0, 0); await send('down', .25, .5, 0, 1); assert.equal(trusted(f, 'pointerdown').length, 1); await f.command('clear-dom');
  await f.control('release'); await wait(() => (f.snapshots.get('/root').dom ?? []).some((e: any) => e.type === 'pointercancel'));
  assert.deepEqual(f.snapshots.get('/root').dom.filter((e: any) => ['pointerup','mouseup','click'].includes(e.type)), []);
  assert.equal(f.state.phase, 'realtime'); assert.ok(f.snapshots.get('/root').sdkCancels.includes('release'));
});

// ---- Review regressions (managed-native-mouse-replay review 1), each on the real CEF sink. ----
const domOf = (f: any) => (f.snapshots.get('/root')?.dom ?? []) as any[];
test('real CEF mouse: a live press held at adoption is cancelled natively before the adoption is acknowledged', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  await f.host('live-down 160 240', '@fixture live down delivered'); await wait(() => trusted(f, 'pointerdown').length === 1);
  await f.command('clear-dom');
  // The adoption resolves only after the app's live hold received its non-activating cancellation.
  await f.adopt();
  const cancel = domOf(f).find(e => e.type === 'pointercancel'); assert.ok(cancel?.tagged, 'live hold cancelled with a tagged pointercancel');
  assert.deepEqual(domOf(f).filter(e => ['pointerup', 'mouseup', 'click'].includes(e.type)), [], 'no release activation');
  await f.control('reconstructionComplete');
  await f.host('live-up 160 240', '@fixture live up muted');
  // Replay starts from its own neutral state: one fresh recorded click.
  let seq = 0; const send = async (action: 'down' | 'up', button: number, buttons: number) => {
    const consumed = f.state.consumedSequence; await f.send(pointer(++seq, action, .25, .5, button, buttons), 0);
    await wait(() => { f.broker.tick(); return f.state.consumedSequence > consumed; });
  };
  await send('down', 0, 1); await send('up', 0, 0); await wait(() => trusted(f, 'click').length === 1);
  await f.control('release'); assert.equal(f.state.phase, 'realtime', 'the physical up was neutral evidence: no resync wait');
});

test('real CEF mouse: core lane loss neutralizes a replayed hold natively and returns live input', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 0, 1); await f.command('clear-dom');
  f.run.close();
  // The surviving app receives the bounded native cleanup although the core channel is gone.
  await wait(() => domOf(f).some(e => e.type === 'pointercancel'));
  assert.ok(domOf(f).find(e => e.type === 'pointercancel').tagged);
  assert.deepEqual(domOf(f).filter(e => ['pointerup', 'mouseup', 'click'].includes(e.type)), []);
  await f.host('live-move 200 200', '@fixture live move delivered');
  await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').some(e => e.x === 200));
});

test('real CEF mouse: core lane loss during unconfirmed takeover stays bounded and ignores late receipts', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  await f.host('takeover-deadline 1500', '@fixture takeover-deadline');
  await f.host('live-down 160 240', '@fixture live down delivered'); await wait(() => trusted(f, 'pointerdown').length === 1);
  await f.command('clear-dom'); await f.host('guard-hold', '@fixture guard-hold');
  const rejected = assert.rejects(f.adopt());
  await wait(() => f.output().includes('@fixture guard-held')); // takeover is actually in flight before lane loss
  f.run.close(); await rejected;
  await new Promise(r => setTimeout(r, 2000)); // past the shortened native deadline, not the core's 5 s deadline
  await f.host('live-move 170 240', '@fixture live move delivered'); // unverified cleanup is fail-open, not a physical-state quarantine
  await f.host('guard-flush', '@fixture guard-flush'); await new Promise(r => setTimeout(r, 300));
  assert.ok(Number(/@fixture guard-flush (\d+)/.exec(f.output())?.[1]) >= 1);
  assert.deepEqual(domOf(f).filter(e => ['pointercancel', 'pointerup', 'mouseup', 'click', 'lostpointercapture'].includes(e.type)), [], 'late takeover receipt has no effect');
  await f.host('live-up 160 240', '@fixture live up delivered'); // real live input, not a claimed verified cleanup
  await f.host('live-move 200 200', '@fixture live move delivered');
  await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').some(e => e.x === 200));
});

// Both actual kind bindings consume this same ending/interruption/receipt table. The legacy mouse
// subset remains its original 20 late-receipt rows; the pure native table covers all 189 rows for both.
const cleanupTraces = (['pause','blur','release','takeover','seek','range','end'] as const).flatMap(cleanup =>
  (['none','live-move','live-up','live-down','focus-loss','hash','navigation','core-lane-loss','caller-abort'] as const).flatMap(interleave =>
    (['on-time','late','never'] as const).map(receipt => ({ cleanup, interleave, receipt }))));
type CleanupTrace = typeof cleanupTraces[number];
type LiveStream = { pose: object; stopSource(): Promise<void>; work?: Promise<void>; error?: unknown; stopped: boolean; timer?: ReturnType<typeof setInterval> };
const liveStreams = new WeakMap<Function, LiveStream>();
async function stopLiveHand(command: Function) {
  const stream = liveStreams.get(command); if (!stream) return;
  stream.stopped = true; clearInterval(stream.timer); await stream.work; liveStreams.delete(command);
  if (stream.error) throw stream.error;
  await stream.stopSource();
}
async function liveHandStep(f: Awaited<ReturnType<typeof setup>>, fields: object, applied: () => boolean, page: string) {
  const end = performance.now() + 7000, after = handSnapshot(f, page).liveCapture ?? -1;
  let stream = liveStreams.get(f.command);
  if (!stream) {
    stream = { pose: fields, stopped: false, stopSource: () => f.command('hands-live-stop', {}, page) }; liveStreams.set(f.command, stream);
    const current = stream;
    const publish = () => {
      if (current.stopped || current.work) return;
      current.work = f.command('hands-live', { ...current.pose, stream: true }, page).then(() => {}, error => {
        current.error = error; current.stopped = true; clearInterval(current.timer);
      }).finally(() => { current.work = undefined; });
    };
    current.timer = setInterval(publish, 50); current.timer.unref(); publish();
  } else stream.pose = fields;
  // The native fixture publishes genuinely new captures continuously BETWEEN steps
  // too; HTTP commands choose the current pose, not old capture timestamps. This
  // preserves ordinary live support/identity without fabricating any ACK/state.
  do {
    if (stream.error) throw stream.error;
    if (handSnapshot(f, page).liveCapture > after && applied()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  } while (performance.now() < end);
  assert.fail('Fresh synthetic live captures did not produce the required processed pose');
}
// After recorded input, a pinch presses only once the pointer barrier accepted a fresh open pose of that hand. One open
// frame can coast or go stale, and a stale hand drops out so the barrier forgets it: a pinch sent before acceptance never
// presses, because the barrier holds until the hand opens again. Stream the open pose until the barrier accepted it.
async function liveHandRearmed(f: Awaited<ReturnType<typeof setup>>, handId: number, page = '/root') {
  await liveHandStep(f, { handId }, () => {
    const s = handSnapshot(f, page);
    assert.notEqual(s.pointerRearmed, 'unreadable', 'the hands page reads the pointer re-arm state');
    return s.hands[0]?.id === handId && s.hands[0]?.pinching === false && (s.pointerRearmed === null || s.pointerRearmed.includes(handId));
  }, page);
}
async function handsCleanupTrace(t: any, { cleanup, interleave, receipt }: CleanupTrace, deadline = 500, mixed?: 'mouse' | 'hands' | 'both') {
  const f = await setup(t, false, false, !!mixed, {});
  if (mixed) await wait(() => f.snapshots.get('/root')?.painted === true);
  if (deadline !== 5000) await f.host(`takeover-deadline ${deadline}`, '@fixture takeover-deadline');
  if (cleanup === 'takeover') {
    if (mixed) await f.host('live-down 10 10', '@fixture live down delivered');
    await f.command('hands-live', { pinch: true, grab: true }); await wait(() => handSnapshot(f).hands[0]?.pinching);
  } else {
    await f.adopt(); await f.control('reconstructionComplete'); await f.send(handEvent(1), 0, mixed ? { hands: 0, mouse: 0 } : undefined); await wait(() => handSnapshot(f).hands[0]?.id === 1 && !handSnapshot(f).hands[0]?.pinching);
    if (mixed) await f.send({ ...pointer(1, 'down', .25, .5, 0, 1), clipSequence: 2 }, 0, { hands: 0 });
    await f.send({ ...handEvent(2, 0, { pinch: true, grabbing: true }), clipSequence: mixed ? 3 : 2 }, cleanup === 'end' ? null : 0, mixed ? cleanup === 'end' ? {} : { hands: 0 } : undefined); await wait(() => handSnapshot(f).pointerDown && handSnapshot(f).hands[0]?.grabbing);
  }
  await f.command('hands-freeze', { value: true }); await f.command('hands-clear-events');
  if (mixed) await f.host(`kind-hold ${mixed}`, `@fixture kind-hold ${mixed}`);
  else { await f.host('consumer-hold', '@fixture consumer-hold'); await f.host('guard-hold', '@fixture guard-hold'); }
  const previous = cleanup === 'takeover' ? undefined : f.state;
  type Outcome = { state?: RecordedInputState; error?: any };
  const observe = (work: Promise<RecordedInputState>): Promise<Outcome> => work.then(state => ({ state }), error => ({ error }));
  let pending: Promise<Outcome>;
  if (cleanup === 'takeover') pending = observe(f.adopt());
  else if (cleanup === 'blur') {
    await f.host('focus-lost', '@fixture focus-lost');
    pending = observe((async () => { await wait(() => !handSnapshot(f).active && ['failed','awaiting-live-resync','realtime'].includes(f.state.phase)); return f.state; })());
  } else if (cleanup === 'end') {
    f.advance(1000); // Out owns release; an early explicit end correctly refuses.
    pending = observe((async () => { await wait(() => ['failed','awaiting-live-resync','realtime'].includes(f.state.phase)); return f.state; })());
  }
  else pending = observe(f.control(cleanup, cleanup === 'seek' ? { positionMs: 200, firstOffsetMs: null, ...(mixed ? { firstInputOffsets: {} } : {}) }
    : cleanup === 'range' ? { positionMs: 200, firstOffsetMs: null, inMs: 100, outMs: 800, ...(mixed ? { firstInputOffsets: {} } : {}) } : {}));
  // Hand focus loss has no native blur plan/receipt: it terminates immediately through
  // Lane::finish. Receipt timing still applies to any interrupted control/retirement cleanup.
  await wait(() => cleanup === 'blur' ? !handSnapshot(f).active : f.output().includes('@fixture consumer-held') || !!mixed && f.output().includes('@fixture guard-held'));
  if (cleanup === 'end') {
    assert.equal(f.state.positionMs, 1000); assert.equal(f.state.phase, 'releasing', 'the real Out release starts before interruption');
  }
  if (mixed && mixed !== 'both' && !['takeover','blur'].includes(cleanup)) {
    const healthy = mixed === 'mouse' ? 'hands' : 'mouse';
    await wait(() => f.broker.consumerClock(f.target().targetId, f.target().consumerEpoch)?.kindResults?.some(k => k.kind === healthy && ['applied','awaiting-live-resync'].includes(k.status)) === true);
    assert.ok(f.lifecycle.some((p: any) => p.result?.kind === healthy && ['applied','awaiting-live-resync'].includes(p.result.status)), 'the other kind applies before the withheld kind receipt');
  }
  if (receipt === 'on-time') {
    await f.host('guard-flush', '@fixture guard-flush'); const result = await pending;
    assert.equal(result.error, undefined, `the named ${cleanup} must apply, not pass through command rejection`);
    if (cleanup === 'pause') {
      assert.equal(result.state?.phase, 'paused');
      assert.equal(handSnapshot(f).pointerDown, true, 'verified Pause retains the frozen continuous hold');
    }
    if (cleanup === 'seek' || cleanup === 'range') {
      assert.equal(result.state?.phase, 'reconstructing'); assert.ok(result.state!.timelineEpoch > previous!.timelineEpoch);
      assert.equal(result.state?.positionMs, 200); assert.equal(result.state?.consumedSequence, 0);
      if (cleanup === 'range') { assert.equal(result.state?.inMs, 100); assert.equal(result.state?.outMs, 800); }
      await wait(() => !handSnapshot(f).pointerDown && !handSnapshot(f).hands.length);
    }
    if (cleanup === 'takeover') assert.equal(result.state?.phase, 'reconstructing');
    if (cleanup === 'release' || cleanup === 'end') await wait(() => f.state.phase === 'awaiting-live-resync');
  }
  let page = '/root';
  if (interleave.startsWith('live-')) {
    await f.command('hands-live', { handId: 99, pinch: interleave === 'live-down', grab: interleave === 'live-down' });
    if (mixed) await f.host(`${interleave} 10 10`, `@fixture live ${interleave.slice(5)}`);
  }
  if (interleave === 'focus-loss') await f.host('focus-lost', '@fixture focus-lost');
  if (interleave === 'hash') await f.command('hash');
  if (interleave === 'navigation') {
    page = '/replacement'; const replacement = new URL(f.url); replacement.pathname = page;
    await f.command('navigate', { url: replacement.href }, '/root', false);
    await wait(() => !!handSnapshot(f, page));
    assert.equal(handSnapshot(f, page).active, false, 'a replacement Runtime never inherits the replay lease');
    assert.ok(!handSnapshot(f, page).hands.some((h: any) => h.id === 1), 'the recorded hand does not transfer documents');
    // Takeover may have published a genuine live pose before adoption. The ordinary channel
    // can seed it into a new document; let its normal freshness/loss path run before freezing
    // rendering, rather than mislabelling a new live hold as a transferred replay hold.
    await wait(() => handSnapshot(f, page).connected);
    if (cleanup === 'takeover' || interleave.startsWith('live-')) await wait(() => handSnapshot(f, page).received > 0);
    await f.command('hands-draw', {}, page); // drain an arrived seed before observing its ordinary loss
    await wait(() => !handSnapshot(f, page).hands.length && !handSnapshot(f, page).pointerDown);
    await f.command('hands-freeze', { value: true }, page);
  }
  if (interleave === 'caller-abort') f.abortOwner();
  if (interleave === 'core-lane-loss') f.run.close();
  // Verified nonterminal controls retain replay ownership. End them normally rather than
  // misrepresenting a successful Pause/seek/takeover as an unverified cleanup.
  const terminal = ['hash','navigation','core-lane-loss','caller-abort'].includes(interleave);
  if (receipt === 'on-time' && !terminal && !['release','end'].includes(cleanup)) await f.control('release');
  await new Promise(resolve => setTimeout(resolve, deadline + 150));
  // Empty hand takeover has no native guard: the common broker's adoption watchdog owns
  // that timeout. Drive its injected wall clock, not a lane-loss shortcut in every row.
  f.advance(5001); const result = await pending;
  if (result.error) {
    assert.notEqual(receipt, 'on-time');
    if (result.error.code === 'owner-retired') assert.equal(interleave, 'caller-abort', 'only the explicit caller-abort row may lose its owner-scoped state observer');
    assert.match(result.error.code ?? result.error.message, /^(owner-retired|operation-retired|control-timeout|adopt-timeout|consumer-retired|cleanup-unverified|native-lane-lost)$/, 'only interruption or unverified cleanup may reject this valid named operation');
  }
  await wait(() => !handSnapshot(f, page).active && !handSnapshot(f, page).pointerDown && !handSnapshot(f, page).hands.length);
  assert.equal(handSnapshot(f).dom.includes('click'), false, 'cleanup cannot activate the old document pinch');
  assert.equal(handSnapshot(f, page).dom.includes('click'), false, 'cleanup cannot activate the old pinch');
  await f.command('hands-freeze', { value: false }, page);
  // A replacement document has never adopted replay and retains ordinary cold-live behavior.
  // Surviving runtimes must instead reject an initially held pinch as inherited activation.
  const held = interleave !== 'navigation';
  await liveHandStep(f, { handId: 3, pinch: held, grab: held }, () => handSnapshot(f, page).hands[0]?.id === 3 && handSnapshot(f, page).hands[0]?.grabbing === held, page);
  assert.equal(handSnapshot(f, page).pointerDown, false, 'live input returned without an inherited press');
  await liveHandRearmed(f, 3, page);
  await f.command('hands-clear-events', {}, page);
  await liveHandStep(f, { handId: 3, pinch: true, grab: true }, () => handSnapshot(f, page).pointerDown, page);
  if (receipt === 'late') {
    await f.command('hands-freeze', { value: true }, page);
    await f.host('guard-flush', '@fixture guard-flush'); await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(handSnapshot(f, page).pointerDown, true, 'late receipt cannot cancel new live input even without rendering');
    await f.command('hands-freeze', { value: false }, page);
  }
  await liveHandStep(f, { handId: 3 }, () => handSnapshot(f, page).dom.includes('click'), page);
  assert.equal(handSnapshot(f, page).dom.filter((v: string) => v === 'click').length, 1);
  if (mixed) {
    // Only VERIFIED mouse cleanup keeps the ordinary physical-neutral barrier.
    // Unverified mouse/both rows deliberately have NO preliminary neutral up.
    if (receipt === 'on-time' || mixed === 'hands') {
      const ups = (handSnapshot(f, page).mouseDom ?? []).filter((e: any) => e.type === 'pointerup' && e.trusted).length;
      const echo = await f.host('live-up 10 10', '@fixture live up');
      if (echo.includes('@fixture live up delivered')) await wait(() => (handSnapshot(f, page).mouseDom ?? []).filter((e: any) => e.type === 'pointerup' && e.trusted).length > ups);
      await f.command('hands-input-barrier', {}, page); // after dispatch/default actions, not the native send echo
    }
    const before = (handSnapshot(f, page).mouseDom ?? []).filter((e: any) => e.type === 'click' && e.trusted).length;
    await f.host('live-down 10 10', '@fixture live down delivered'); await f.host('live-up 10 10', '@fixture live up delivered');
    await wait(() => (handSnapshot(f, page).mouseDom ?? []).filter((e: any) => e.type === 'click' && e.trusted).length === before + 1);
  }
}
// The two-active-kind binding uses the SAME named-ending/interruption/receipt rows.
// A withheld-kind parameter selects which kind's evidence is late/absent; on-time
// rows confirm that delayed evidence before the deadline is not a failure.
for (const kind of ['mouse','hands','both'] as const) test(`real CEF mixed production deadline: pause / hash / never / ${kind}`, { skip: !enabled, timeout: 30000 }, t => handsCleanupTrace(t, { cleanup: 'pause', interleave: 'hash', receipt: 'never' }, 5000, kind));
for (const kind of ['mouse','hands','both'] as const) for (const trace of cleanupTraces) {
  test(`real CEF mixed cleanup matrix: ${trace.cleanup} / ${trace.interleave} / ${trace.receipt} / ${kind}`, { skip: !enabled, timeout: 30000 }, t => handsCleanupTrace(t, trace, 500, kind));
}
for (const kind of ['mouse','hands'] as const) for (const trace of cleanupTraces.filter(c => kind === 'hands' || ['pause','blur','release','takeover'].includes(c.cleanup) && ['none','live-move','live-up','live-down','focus-loss'].includes(c.interleave) && c.receipt === 'late')) {
    const { cleanup, interleave, receipt } = trace;
    test(`real CEF cleanup lifetime matrix: ${kind} / ${cleanup} / ${interleave} / ${receipt}`, { skip: !enabled, timeout: 30000 }, async t => {
      if (kind === 'hands') return handsCleanupTrace(t, trace);
      const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
      await f.host('takeover-deadline 1500', '@fixture takeover-deadline');
      if (cleanup === 'takeover') {
        await f.host('live-down 160 240', '@fixture live down delivered'); await wait(() => trusted(f, 'pointerdown').length === 1);
      } else {
        await f.adopt(); await f.control('reconstructionComplete');
        await f.host('live-down 10 10', '@fixture live down muted');
        await f.send(pointer(1, 'down', .25, .5, 0, 1), 0);
      }
      await f.command('clear-dom'); await f.host('guard-hold', '@fixture guard-hold');
      // Install handlers before retirement; release may resolve failed while Pause/adoption can reject.
      let pending: Promise<unknown> = Promise.resolve();
      if (cleanup === 'takeover') pending = f.adopt().then(() => {}, () => {});
      else if (cleanup === 'blur') await f.host('focus-lost', '@fixture focus-lost');
      else pending = f.control(cleanup).then(() => {}, () => {});
      await wait(() => f.output().includes('@fixture guard-held'));
      if (interleave === 'live-move') await f.host('live-move 10 10', '@fixture live move muted');
      if (interleave === 'live-up') await f.host('live-up 10 10', '@fixture live up muted');
      if (interleave === 'live-down') await f.host('live-down 10 10', `@fixture live down ${cleanup === 'release' ? 'delivered' : 'muted'}`);
      if (interleave === 'focus-loss') await f.host('focus-lost', '@fixture focus-lost');
      f.run.close(); await pending; await new Promise(r => setTimeout(r, 2000));
      await f.host('guard-flush', '@fixture guard-flush'); await new Promise(r => setTimeout(r, 100));
      assert.ok(Number(/@fixture guard-flush (\d+)/.exec(f.output())?.[1]) >= 1);
      assert.deepEqual(domOf(f).filter(e => ['pointercancel', 'pointerup', 'mouseup', 'click'].includes(e.type)), [], 'late cleanup receipts inject nothing');
      // Fail-open must not require a neutral up before the next genuine press.
      await f.command('clear-dom');
      // NO intervening live move: it could settle a stale guard and mask this regression.
      await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
      await wait(() => trusted(f, 'click').some(e => e.x === 200));
      assert.equal(trusted(f, 'pointerup').length, 1); assert.equal(trusted(f, 'mouseup').length, 1); assert.equal(trusted(f, 'click').length, 1);
      assert.deepEqual(domOf(f).filter(e => e.type === 'pointercancel'), [], 'fresh live input is not old cleanup');
    });
}
test('real CEF hands fail-open with production deadline and absent receipts', { skip: !enabled, timeout: 30000 }, t => handsCleanupTrace(t, { cleanup: 'pause', interleave: 'hash', receipt: 'never' }, 5000));

for (const interrupt of ['hash', 'navigation', 'caller-abort'] as const)
  for (const receipt of ['on-time', 'late', 'never'] as const)
    test(`real CEF fail-open pending Pause: ${interrupt} / ${receipt}`, { skip: !enabled, timeout: 30000 }, async t => {
      const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
      await f.host('takeover-deadline 1000', '@fixture takeover-deadline'); await f.adopt(); await f.control('reconstructionComplete');
      await f.host('live-down 10 10', '@fixture live down muted'); await f.send(pointer(1, 'down', .25, .5, 0, 1), 0);
      await f.command('clear-dom'); await f.host('guard-hold', '@fixture guard-hold');
      const pause = f.control('pause').then(() => {}, () => {}); await wait(() => f.output().includes('@fixture guard-held'));
      if (receipt === 'on-time') { await f.host('guard-flush', '@fixture guard-flush'); await pause; }
      let page = '/root';
      if (interrupt === 'hash') await f.command('hash');
      if (interrupt === 'navigation') { page = '/replacement'; await f.command('navigate', { url: new URL(page, f.url).href }, '/root', false); await wait(() => f.snapshots.get(page)?.painted === true); }
      if (interrupt === 'caller-abort') f.abortOwner();
      await pause; await new Promise(r => setTimeout(r, 1600)); // core lane deliberately stays connected
      if (receipt === 'late') await f.host('guard-flush', '@fixture guard-flush');
      if (receipt === 'on-time' && interrupt !== 'navigation') await f.host('live-up 10 10', '@fixture live up muted'); // normal verified Stop retains its neutral barrier
      assert.equal((f.run as any).closed, false, 'recovery must not require losing the core lane');
      if (receipt !== 'on-time') {
        assert.ok(f.output().includes('recorded-input mouse: cleanup-unverified'), 'unverified replay has an explicit payload-free native diagnostic');
        if (interrupt === 'hash') assert.equal(f.state.reason, 'cleanup-unverified');
      }
      await f.command('clear-dom', {}, page);
      await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
      const dom = () => (f.snapshots.get(page)?.dom ?? []) as any[];
      await wait(() => dom().some(e => e.type === 'click' && e.trusted && e.x === 200));
      assert.equal(dom().filter(e => e.type === 'click' && e.trusted).length, 1);
      assert.equal(dom().filter(e => e.type === 'pointerup' && e.trusted).length, 1);
      assert.deepEqual(dom().filter(e => e.type === 'pointercancel'), [], 'no stale cleanup can cancel the fresh live click');
    });

test('real CEF fail-open Pause/hash with the production deadline and no receipt', { skip: !enabled, timeout: 30000 }, async t => {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  await f.adopt(); await f.control('reconstructionComplete'); await f.host('live-down 10 10', '@fixture live down muted');
  await f.send(pointer(1, 'down', .25, .5, 0, 1), 0); await f.command('clear-dom'); await f.host('guard-hold', '@fixture guard-hold');
  const pause = f.control('pause').then(() => {}, () => {}); await wait(() => f.output().includes('@fixture guard-held'));
  await f.command('hash'); await pause; await new Promise(r => setTimeout(r, 5600));
  assert.equal((f.run as any).closed, false); assert.equal(f.state.reason, 'cleanup-unverified');
  assert.ok(f.output().includes('recorded-input mouse: cleanup-unverified'));
  await f.command('clear-dom'); await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').length === 1); assert.equal(trusted(f, 'pointerup').length, 1);
  assert.deepEqual(domOf(f).filter(e => e.type === 'pointercancel'), []);
});

test('real CEF mouse: back/forward stay held through moves and button chords', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 3, 8); await send('move', .3, .5, -1, 8);
  await send('down', .3, .5, 0, 9); await send('up', .3, .5, 0, 8); await send('up', .3, .5, 3, 0);
  await wait(() => trusted(f, 'pointerup').length === 1);
  assert.ok(trusted(f, 'pointermove').some(e => e.x === 192 && e.buttons === 8), 'a move keeps back in buttons');
  assert.ok(trusted(f, 'mousedown').some(e => e.button === 0 && e.buttons === 9), 'the left chord keeps back held');
  assert.ok(trusted(f, 'mouseup').some(e => e.button === 0 && e.buttons === 8), 'left up leaves back held');
  const up = trusted(f, 'pointerup'); assert.deepEqual([up.length, up[0].button, up[0].buttons], [1, 3, 0], 'one pointerup, only when back is released');
  const dom = domOf(f), lastUp = dom.findIndex(e => e.type === 'pointerup');
  assert.ok(!dom.slice(0, lastUp).some(e => e.type === 'lostpointercapture'), 'capture is not lost while back is held');
  await f.control('release');
});

test('real CEF mouse: fractional pixel wheel deltas are delivered, not rounded away', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('move', .75, .5, -1, 0); await send('wheel', .75, .5, -1, 0, { wheelY: .25 });
  await wait(() => trusted(f, 'wheel').length === 1);
  const wheel = trusted(f, 'wheel')[0]; assert.ok(wheel.deltaY > 0 && wheel.deltaY < 1, `fractional delta kept: ${wheel.deltaY}`); assert.equal(wheel.deltaMode, 0);
  await send('wheel', .75, .5, -1, 0, { wheelY: 120 }); await wait(() => trusted(f, 'wheel').length === 2);
  await f.control('release');
});

test('real CEF mouse: a same-position move with changed modifiers is a delivered transition', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  const shift = { modifiers: { shift: true, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false } };
  await send('move', .25, .5, -1, 0); await f.command('clear-dom');
  // Shift changes at the same point: one delivered move; the same point and state again is a no-op.
  await send('move', .25, .5, -1, 0, shift); await send('move', .25, .5, -1, 0, shift);
  await send('down', .25, .5, 0, 1, shift); await wait(() => trusted(f, 'pointerdown').length === 1); // pointerdown reports the trace
  const moves = trusted(f, 'pointermove').filter(e => e.x === 160);
  assert.deepEqual(moves.map(e => e.shift), [true], `one shift move at the same point: ${JSON.stringify(domOf(f).map(e => e.type))}`);
  await send('up', .25, .5, 0, 0, shift); await f.control('release');
});

// ---- Review follow-ups (managed-native-mouse-replay review 2), each on the real CEF sink. ----
// Each abandonment path in its own case: the core's adopt deadline (5 s, started first) and the native confirmation
// deadline, shortened here so it fires first. Withheld guard receipts are then replayed late and must change nothing.
async function unconfirmedTakeover(t: any, nativeDeadlineMs: number | null, reason: RegExp) {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  if (nativeDeadlineMs !== null) await f.host(`takeover-deadline ${nativeDeadlineMs}`, '@fixture takeover-deadline');
  await f.host('live-down 160 240', '@fixture live down delivered'); await wait(() => trusted(f, 'pointerdown').length === 1);
  await f.command('clear-dom');
  await f.host('guard-hold', '@fixture guard-hold');
  const started = Date.now();
  await assert.rejects(f.adopt(), reason);
  const elapsed = Date.now() - started;
  // The late confirmation misses by token: no native up, no cancel, no capture loss.
  await f.host('guard-flush', '@fixture guard-flush'); await new Promise(r => setTimeout(r, 400));
  assert.ok(Number(/@fixture guard-flush (\d+)/.exec(f.output())?.[1]) >= 1, 'a withheld receipt was replayed late');
  assert.deepEqual(domOf(f).filter(e => ['pointercancel', 'pointerup', 'mouseup', 'click', 'lostpointercapture'].includes(e.type)).map(e => e.type), [], 'the late receipt is ignored');
  // The gate is free: the next adoption is not source-busy (the abandoned takeover already consumed the live hold).
  await f.adopt(); await f.control('reconstructionComplete');
  await f.host('live-move 170 240', '@fixture live move muted');
  await f.host('live-up 160 240', '@fixture live up muted');
  await f.control('release'); assert.equal(f.state.phase, 'realtime', 'the muted physical up was the neutral evidence');
  await f.host('live-down 200 200', '@fixture live down delivered'); await f.host('live-up 200 200', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').some(e => e.x === 200));
  return elapsed;
}

test('real CEF mouse: an unconfirmed takeover is abandoned when its adopt is cancelled; a late confirmation is ignored', { skip: !enabled, timeout: 40000 }, async t => {
  await unconfirmedTakeover(t, 20000, /adopt-timeout/);
});

test('real CEF mouse: an unconfirmed takeover is abandoned at its native deadline, frees the gate and keeps live resync honest', { skip: !enabled, timeout: 40000 }, async t => {
  const elapsed = await unconfirmedTakeover(t, 1500, /cleanup-unverified/);
  assert.ok(elapsed < 4500, `the native deadline fired before the core's adopt deadline (${elapsed} ms)`);
});

test('real CEF mouse: Stop during a back+left chord shows only the tagged cancel, never an untagged cleanup move', { skip: !enabled, timeout: 30000 }, async t => {
  const { f, send } = await mouseLane(t);
  await send('down', .25, .5, 3, 8); await send('down', .25, .5, 0, 9); await f.command('clear-dom');
  await f.control('release'); await wait(() => domOf(f).some(e => e.type === 'lostpointercapture'));
  const dom = domOf(f);
  assert.deepEqual(dom.filter(e => e.type === 'pointercancel').map(e => e.tagged), [true], 'exactly one tagged pointercancel');
  assert.deepEqual(dom.filter(e => ['pointermove', 'mousemove', 'pointerup', 'mouseup', 'click', 'auxclick'].includes(e.type)).map(e => e.type), [], `no cleanup move or activation: ${JSON.stringify(dom.map(e => e.type))}`);
  assert.equal(f.state.phase, 'realtime');
  // The page does observe mousemove: a live move after release reaches it, so the empty list above is meaningful.
  // Moves do not report on their own; the click after them flushes the page's event list.
  await f.host('live-move 170 240', '@fixture live move delivered');
  await f.host('live-down 170 240', '@fixture live down delivered'); await f.host('live-up 170 240', '@fixture live up delivered');
  await wait(() => trusted(f, 'click').length > 0); assert.ok(trusted(f, 'mousemove').length > 0, 'the page sees live mousemove');
});

// ---- Sole reader -> existing recorder backend -> real broker -> actual CEF mouse sink. ----
// Synthetic v3 fixtures use the existing writer process and sole reader. Core never imports
// recorder internals. The real managed target now resolves through the ordinary plugin backend.
const neutralState = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };
function mouseClip(events: [number, string, object, string?][], complete: boolean, extraHands = false) {
  const id = randomUUID(), clock = { domain: 'fixture-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] };
  const source = (kind: string) => ({ owner: 'fixture', id: kind, sourceEpoch: 'source-1', trackEpoch: 'track-1', sessionId: 'session', providerVersion: '1' });
  const mouse = { trackId: 'mouse', kind: 'mouse', schema: { id: 'app-mouse-v1', version: 1 }, source: source('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' },
    units: 'normalized-surface', clock, initialState: neutralState, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 },
    events: events.map(([offset, type, more, origin], i) => ({ trackId: 'mouse', trackSequence: i + 1, clipSequence: i + 1, offsetMs: offset, sourceSequence: origin ? null : i + 1,
      clocks: { captureMs: null, publishMs: origin ? null : 1000 + offset, arrivalMs: origin ? null : 1000 + offset }, uncertaintyMs: 0, origin: origin ?? 'physical',
      data: origin ? { type, ...more } : { type, pointerId: 1, button: ['down','up'].includes(type) ? 0 : -1, buttons: 0, modifiers: 0, mode: 'absolute', x: .25, y: .5, viewport: { width: 1600, height: 900, scale: 1.25, generation: 3 }, ...more } })) };
  const hands = { trackId: 'hands', kind: 'hands', schema: { id: 'provider-hands-v1', version: 1 }, source: source('hands'), capture: { stage: 'provider-publication', fidelity: 'provider-published' },
    units: 'panel-metres:x-right,y-up,z-viewer', clock, initialState: { known: false }, bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 }, events: [] };
  return { kind: 'xrbuild-input-session', version: 3, id, createdUtc: '2026-12-12T12:00:00Z', durationMs: 100, complete, stopReason: 'synthetic',
    integrity: { endMs: 100, reason: complete ? null : 'verified-prefix' }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 }, tracks: extraHands ? [mouse, hands] : [mouse] };
}
async function recorder(t: any, f: Awaited<ReturnType<typeof setup>>, clip: ReturnType<typeof mouseClip>, writer = false) {
  const home = await temporaryDirectory(t, { prefix: 'recorder' });
  // This recorder host supplies no AI storage capability, and the bundled Agents plugin refuses to load without one.
  await fs.writeFile(path.join(home, PLUGIN_PREFS), JSON.stringify({ disabled: ['agents'] }));
  if (writer) {
    const plan = path.join(f.root, 'writer-plan.json'); await fs.writeFile(plan, JSON.stringify(clip));
    await promisify(execFile)(process.execPath, [path.join(REPO, 'embedded/plugins/hand-recorder/test/write-v3-fixture.mjs'), home, plan]);
  } else {
    await fs.mkdir(path.join(home, 'recordings'));
    await fs.writeFile(path.join(home, 'recordings', clip.id + '.json'), JSON.stringify(clip));
    await fs.writeFile(path.join(home, 'recordings', clip.id + '.meta.json'), JSON.stringify({ version: 1, id: clip.id, name: 'Synthetic mouse', duration: .1, in: 0, out: .1, createdUtc: clip.createdUtc }));
  }
  const extensions = new PanelExtensions(REPO, home, scope => {
    const cap = f.broker.capability(scope);
    return { recordedInputV1: cap, inputActivityV1: f.broker.activities.capability(scope) };
  }, () => home);
  const server = http.createServer((req, res) => { void extensions.handle(req, res).catch(e => { res.writeHead(e.status ?? 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); const origin = `http://127.0.0.1:${(server.address() as any).port}`;
  onTeardown(t, async () => { await extensions.close(); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); });
  const inventory = await extensions.status(); assert.deepEqual(inventory.problems, []); const route = inventory.extensions.find(e => e.key.endsWith(':hand-recorder'))!.api;
  const call = async (action = 'state', body?: object) => {
    const response = await fetch(origin + route + action, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const value = await response.json(); if (!response.ok) throw new Error(value.error); return value;
  };
  const entry = (await call()).entries[0]; await call('select', entry);
  // playback.positionMs copies the broker's clock on the recorder's 25 ms refresh, so a read just after the Out release
  // can still hold the tick before Out. It is final once playback is no longer busy: dropping the lease reads it first.
  return { call, command: (action: string, fields = {}) => call(action, { id: entry.id, revision: entry.revision, ...fields }), state: async () => (await call()).playback };
}
function handsClip(observations: [number, Parameters<typeof handEvent>[2]][], durationMs = 1000, complete = true): ReturnType<typeof mouseClip> {
  const clip = mouseClip([], complete, true), hands = clip.tracks[1];
  hands.events = observations.map(([offsetMs, options], i) => {
    const e = handEvent(i + 1, offsetMs, options), frame = (e.data as any).frame;
    frame.captureTimeMs += 1000; frame.hostTimeMs += 1000;
    return { trackId: 'hands', trackSequence: i + 1, clipSequence: i + 1, offsetMs, sourceSequence: i + 1,
      clocks: { captureMs: 1000 + offsetMs, publishMs: 1005 + offsetMs, arrivalMs: 1005 + offsetMs }, uncertaintyMs: 0, origin: 'physical', data: { type: 'publication', sample: { sequence: i + 1, captureTimeMs: frame.captureTimeMs, publishTimeMs: frame.hostTimeMs, frame } } };
  }) as any;
  return { ...clip, durationMs, integrity: { endMs: durationMs, reason: complete ? null : 'verified-prefix' }, tracks: [hands] };
}
const drive = async (f: any, until: () => boolean | Promise<boolean>, label: string) => {
  for (let n = 0; n < 400 && !await until(); n++) { f.advance(5); await new Promise(r => setTimeout(r, 10)); }
  assert.ok(await until(), label);
};

async function firstRecordedHandHold(f: Awaited<ReturnType<typeof setup>>) {
  // Stop advancing the injected broker clock at the first closing offset, not when a
  // potentially delayed render snapshot arrives. Otherwise a later open/cancel can already
  // have been consumed before we ask for Pause, making the hold assertion test the wrong pose.
  await drive(f, () => {
    const target = f.target(), clock = f.broker.consumerClock(target.targetId, target.consumerEpoch);
    return !!clock && clock.positionMs >= 16;
  }, 'first closing offset reached without advancing into later input');
  await wait(() => handSnapshot(f).pointerDown && handSnapshot(f).hands[0]?.grabbing);
}
function mixedClip(durationMs = 1000): ReturnType<typeof mouseClip> {
  const clip = mouseClip([[0, 'move', {}], [8, 'down', { buttons: 1 }], [24, 'move', { buttons: 1, x: .3 }], [48, 'up', {}], [96, 'down', { buttons: 1 }], [112, 'up', {}]], true);
  const hands = handsClip([[0, {}], [16, { pinch: true, grabbing: true }], [32, { pinch: true, grabbing: true }], [64, {}], [80, { pinch: true, grabbing: true }], [96, {}]], durationMs).tracks[0];
  clip.tracks.push(hands); clip.durationMs = durationMs; clip.integrity.endMs = durationMs;
  const records = clip.tracks.flatMap(t => t.events) as any[];
  records.sort((a, b) => a.offsetMs - b.offsetMs || a.trackId.localeCompare(b.trackId)); records.forEach((e, i) => { e.clipSequence = i + 1; });
  return clip;
}
const mixedMouse = (f: any, type: string) => (handSnapshot(f)?.mouseDom ?? []).filter((e: any) => e.type === type && e.trusted);
test('real CEF mixed writer: one transport pauses both kinds, reconstructs/ranges silently and Stop clears both without rendering', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, true, {}); await wait(() => f.snapshots.get('/root')?.painted === true);
  const r = await recorder(t, f, mixedClip(), true);
  const initial = await r.command('play'); assert.deepEqual(initial.admitted.sort(), ['hands','mouse']);
  await firstRecordedHandHold(f); assert.equal(mixedMouse(f, 'pointerdown').length, 1);
  await wait(() => (f.lifecycle as any[]).filter(p => p.role === 'consume').length === 4);
  const consumed = (f.lifecycle as any[]).filter(p => p.role === 'consume');
  assert.deepEqual(consumed.map(p => p.trackId), ['hands','mouse','mouse','hands']);
  assert.deepEqual(consumed.map(p => p.clipSequence), [1,2,3,4]);
  await f.host('live-down 10 10', '@fixture live down muted'); await f.host('live-up 10 10', '@fixture live up muted');
  f.run.setPaused(true); await drive(f, async () => (await r.state()).paused, 'mixed Pause actually acknowledged');
  assert.ok(handSnapshot(f).mouseDom.some((e: any) => e.type === 'pointercancel' && e.tagged));
  assert.equal(mixedMouse(f, 'click').length, 0); assert.equal(handSnapshot(f).pointerDown, true, 'continuous hand hold freezes while mouse cancels');
  const at = (await r.state()).positionMs, inputTime = handSnapshot(f).inputTime; f.advance(60000); await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal((await r.state()).positionMs, at); assert.equal(handSnapshot(f).inputTime, inputTime);
  await f.command('hands-clear-events'); const seek = await r.command('seek', { positionMs: 48 });
  assert.equal(seek.positionMs, 48); assert.equal(seek.paused, true);
  await wait(() => handSnapshot(f).capture === null && handSnapshot(f).hands[0]?.pinching);
  assert.equal(mixedMouse(f, 'pointerdown').length, 0); assert.equal(handSnapshot(f).pointerDown, false);
  const { playback: range } = await r.command('range', { in: .048, out: .2 });
  assert.equal(range.inMs, 48); assert.equal(range.outMs, 200); assert.equal(range.paused, true);
  assert.equal(mixedMouse(f, 'click').length, 0); assert.equal(handSnapshot(f).dom.includes('click'), false);
  await f.command('hands-freeze', { value: true }); await r.call('stop', {});
  await wait(() => !handSnapshot(f).active && !handSnapshot(f).pointerDown && !handSnapshot(f).hands.length);
  await f.host('live-down 10 10', '@fixture live down delivered'); await f.host('live-up 10 10', '@fixture live up delivered');
  await f.command('hands-live', { handId: 7 }); await drive(f, async () => !(await r.state()).busy, 'independent fresh live barriers finish mixed Stop');
});
test('real CEF mixed writer: interleaved equal-time tracks reach Out with one clock and later live interaction', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, true, {}); await wait(() => f.snapshots.get('/root')?.painted === true);
  const clip = mixedClip(200), r = await recorder(t, f, clip, true); await r.command('play');
  await drive(f, () => mixedMouse(f, 'click').length === 2, 'both recorded native mouse gestures activate normally');
  await wait(() => (f.lifecycle as any[]).filter(p => p.role === 'consume').length === 12);
  const consumed = (f.lifecycle as any[]).filter(p => p.role === 'consume');
  assert.deepEqual(consumed.map(p => p.clipSequence), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal((await r.state()).metrics.maxPending, 1);
  await drive(f, () => !handSnapshot(f).active, 'actual Out releases the mixed hand source');
  assert.equal(handSnapshot(f).pointerDown, false);
  await f.command('hands-live', { handId: 7 }); await drive(f, async () => !(await r.state()).busy, 'Out completes after fresh capture');
  assert.equal((await r.state()).positionMs, 200);
  await liveHandRearmed(f, 7); await f.command('hands-clear-events'); await liveHandStep(f, { handId: 7, pinch: true, grab: true }, () => handSnapshot(f).pointerDown, '/root');
  await liveHandStep(f, { handId: 7 }, () => handSnapshot(f).dom.includes('click'), '/root');
});
test('real CEF mixed writer: max-duration-finalized empty tail ends both holds at the verified file frontier', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, true, {}); await wait(() => f.snapshots.get('/root')?.painted === true);
  const clip = { ...mixedClip(5000), maxDurationSeconds: 5, stopReason: 'max-duration' };
  // While the test holds the broker clock after the pinch, the page's own playback clock keeps running in real time up
  // to the next recorded event of any kind, or to Out when none is left. The mouse move at 24, button still held, is that
  // next event. Without it, Out at 5000 lets the pinch frame age past the pointer's 250 ms freshness and the 400 ms grace
  // when the page renders or the test reads late. A recorded event still ahead stops a broker clock jump at its offset,
  // so the move is consumed before the one jump across the empty tail.
  for (const track of clip.tracks) track.events = track.events.filter(e => (e as any).offsetMs <= 24);
  const r = await recorder(t, f, clip, true); const initial = await r.command('play'); assert.equal(initial.durationMs, 5000);
  await firstRecordedHandHold(f);
  const clock = () => f.broker.consumerClock(f.target().targetId, f.target().consumerEpoch);
  await wait(() => clock()?.consumedSequence === 4);
  await f.command('hands-clear-events'); f.advance(24 - clock()!.positionMs);
  await wait(() => clock()?.consumedSequence === 5); f.advance(5000 - clock()!.positionMs);
  await wait(() => !handSnapshot(f).active && !handSnapshot(f).pointerDown && !handSnapshot(f).hands.length);
  assert.equal(mixedMouse(f, 'click').length, 0);
  assert.equal(handSnapshot(f).dom.includes('click'), false);
  await f.command('hands-live', { handId: 7 }); await drive(f, async () => !(await r.state()).busy, 'max-duration frontier releases the shared activity after fresh live proof');
  assert.equal((await r.state()).positionMs, 5000);
});
test('real CEF hands writer round trip: current geometry once, paused seek has no historical actions, Stop clears holds without rendering', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, false, {}); await f.command('hands-profile', { x: 7 });
  const r = await recorder(t, f, handsClip([[0, {}], [16, { pinch: true, grabbing: true }], [32, { pinch: true, grabbing: true }], [64, {}]], 1000), true);
  await r.command('play'); await firstRecordedHandHold(f);
  assert.ok(Math.abs(handSnapshot(f).hands[0].tip[0] - (-.015 + .007)) < 1e-6, 'current geometry is applied once');
  assert.equal(handSnapshot(f).hands[0].grabbing, true);
  f.run.setPaused(true); await drive(f, async () => (await r.state()).paused, 'applied Pause');
  const pausedTime = handSnapshot(f).inputTime; f.advance(60000);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(handSnapshot(f).inputTime, pausedTime); assert.equal(handSnapshot(f).pointerDown, true, 'minute-long Pause keeps its continuous hold');
  await f.command('hands-clear-events'); const preview = await r.command('seek', { positionMs: 48 });
  assert.equal(preview.positionMs, 48); assert.equal(preview.paused, true);
  await wait(() => handSnapshot(f).capture === null && handSnapshot(f).hands[0]?.pinching && handSnapshot(f).hands[0]?.grabbing);
  const frozen = handSnapshot(f).inputTime;
  await new Promise(resolve => setTimeout(resolve, 150)); assert.equal(handSnapshot(f).inputTime, frozen);
  assert.equal(handSnapshot(f).dom.includes('click'), false); assert.equal(handSnapshot(f).dom.includes('pointerdown'), false, 'hidden reconstruction cannot issue a press');
  assert.equal(handSnapshot(f).profile.x, 7);
  const { playback: range } = await r.command('range', { in: .048, out: .2 });
  assert.equal(range.positionMs, 48); assert.equal(range.inMs, 48); assert.equal(range.outMs, 200); assert.equal(range.paused, true);
  await wait(() => handSnapshot(f).capture === null && handSnapshot(f).hands[0]?.pinching && handSnapshot(f).hands[0]?.grabbing);
  assert.equal(handSnapshot(f).pointerDown, false); assert.equal(handSnapshot(f).dom.includes('pointerdown'), false, 'range history is silent too');
  await f.command('hands-freeze', { value: true }); await r.call('stop', {});
  await wait(() => !handSnapshot(f).active && !handSnapshot(f).hands.length && !handSnapshot(f).pointerDown);
  await f.command('hands-live', { handId: 3 }); await drive(f, async () => !(await r.state()).busy, 'fresh live release proof frees recorder');
  await f.command('hands-freeze', { value: false }); await wait(() => handSnapshot(f).hands[0]?.id === 3);
});
test('real CEF hands writer round trip: ordered cancellation state clears holds and later observations re-arm', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, false, {});
  const clip = handsClip([[0, {}], [16, { pinch: true, grabbing: true }], [48, { pinch: true, grabbing: true }], [64, {}], [80, { pinch: true, grabbing: true }], [96, {}]]);
  const records = clip.tracks[0].events as any[];
  records.push({ trackId: 'hands', offsetMs: 32, sourceSequence: null, clocks: { captureMs: null, publishMs: null, arrivalMs: null },
    uncertaintyMs: 0, origin: 'boundary', data: { type: 'cancel', reason: 'synthetic-boundary' } });
  records.sort((a, b) => a.offsetMs - b.offsetMs); records.forEach((e, i) => { e.clipSequence = e.trackSequence = i + 1; });
  const r = await recorder(t, f, clip, true); await r.command('play');
  await firstRecordedHandHold(f);
  await f.command('hands-clear-events');
  await drive(f, () => !handSnapshot(f).pointerDown && !handSnapshot(f).hands.length, 'ordered state cancels the real source');
  assert.equal(handSnapshot(f).dom.includes('click'), false);
  await drive(f, () => !!handSnapshot(f).hands[0]?.pinching, 'later closed observation processed');
  assert.equal(handSnapshot(f).pointerDown, false, 'state cancellation requires new visible neutral evidence');
  await drive(f, () => handSnapshot(f).dom.includes('click'), 'neutral then a new closing edge activates normally');
  assert.equal(handSnapshot(f).dom.filter((v: string) => v === 'click').length, 1);
  assert.equal((await r.state()).reason, '');
  await r.call('stop', {}); await f.command('hands-live', { handId: 3 });
  await drive(f, async () => !(await r.state()).busy, 'fresh live proof releases recorder activity');
});
for (const ending of ['Out', 'lane-loss'] as const) test(`real CEF hands writer round trip: ${ending} cancels pinch/grab and later live interaction re-arms`, { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, false, {});
  // While the test holds the broker clock after the pinch, the page's own playback clock keeps running in real time up
  // to the next recorded event, or to Out when none is left. The held observation at 32 is that next event. Without it,
  // lane-loss's Out at 1000 lets the pinch frame age past the pointer's 250 ms freshness and the 400 ms grace: the pinch
  // never presses when the page renders late, and the hold drops out on its own before the lane is lost.
  const r = await recorder(t, f, handsClip([[0, {}], [16, { pinch: true, grabbing: true }], [32, { pinch: true, grabbing: true }]], ending === 'Out' ? 100 : 1000, false), true);
  const state = await r.command('play'); assert.equal(state.integrity.complete, false);
  await firstRecordedHandHold(f); await f.command('hands-clear-events');
  if (ending === 'lane-loss') f.run.close();
  await drive(f, () => !handSnapshot(f).active && !handSnapshot(f).pointerDown && !handSnapshot(f).hands.length, 'cleanup retires actual Runtime holds');
  assert.equal(handSnapshot(f).dom.includes('click'), false);
  await liveHandRearmed(f, 3); await f.command('hands-clear-events');
  await liveHandStep(f, { handId: 3, pinch: true, grab: true }, () => handSnapshot(f).pointerDown, '/root');
  await liveHandStep(f, { handId: 3 }, () => handSnapshot(f).dom.includes('click'), '/root'); assert.equal(handSnapshot(f).dom.filter((v: string) => v === 'click').length, 1);
});

test('real CEF mouse round trip: complete clip plays through the sole reader and backend with one activation; Hands stays reported', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  assert.equal(f.target().stateRecords, 1, 'the native mouse consumer negotiated ordered state records');
  const r = await recorder(t, f, mouseClip([[0, 'move', {}], [10, 'down', { buttons: 1 }], [20, 'move', { x: .3, buttons: 1 }], [30, 'up', { x: .3 }]], true, true));
  const s = await r.command('play'); assert.deepEqual(s.unsupported, ['hands']); assert.equal(s.integrity.complete, true);
  await drive(f, () => trusted(f, 'click').length === 1, 'the recorded down/up became exactly one trusted click');
  const down = trusted(f, 'pointerdown'), up = trusted(f, 'pointerup');
  assert.deepEqual([down.length, down[0].x, down[0].y, up.length, up[0].x], [1, 160, 240, 1, 192]);
  await drive(f, async () => { const p = await r.state(); return p.positionMs === 100 && !p.busy; }, 'Out releases the lease');
  assert.equal(trusted(f, 'click').length, 1);
});

test('real CEF mouse round trip: verified-incomplete clip, paused seek into a hold and Stop never activate history', { skip: !enabled, timeout: 40000 }, async t => {
  const f = await setup(t, false, false, true); await wait(() => f.snapshots.get('/root')?.painted === true);
  const held = { known: true, held: ['button:0'], modifiers: 0, focus: true, capture: null, composition: null };
  const r = await recorder(t, f, mouseClip([[0, 'move', {}], [10, 'down', { buttons: 1 }], [15, 'checkpoint', { state: held }, 'boundary'], [40, 'up', {}], [60, 'down', { buttons: 1 }], [70, 'up', {}]], false));
  let s = await r.command('play'); assert.equal(s.integrity.complete, false);
  await drive(f, () => trusted(f, 'pointerdown').length === 1, 'the live part of the hold was replayed');
  f.run.setPaused(true); await drive(f, () => f.cap.targets().targets[0]?.paused === true, 'paused'); await new Promise(r2 => setTimeout(r2, 200));
  await wait(() => (f.snapshots.get('/root').dom ?? []).some((e: any) => e.type === 'pointercancel'));
  assert.equal(trusted(f, 'click').length + trusted(f, 'pointerup').length, 0, 'Pause cancelled the replayed hold without a release');
  await f.command('clear-dom');
  s = await r.command('seek', { positionMs: 30 });
  // The seek reconstructs from the checkpoint strictly before 30 (button 0 held): blocked history, never re-pressed.
  assert.equal(s.positionMs, 30); assert.equal(s.paused, true); f.run.setPaused(false);
  await drive(f, () => trusted(f, 'click').length === 1, 'only the later fresh gesture clicks');
  const dom = f.snapshots.get('/root').dom;
  assert.equal(dom.filter((e: any) => e.type === 'pointerdown' && e.trusted).length, 1, 'the historical down is never reissued');
  await r.call('stop', {}); await drive(f, async () => !(await r.state()).busy, 'Stop released');
});
