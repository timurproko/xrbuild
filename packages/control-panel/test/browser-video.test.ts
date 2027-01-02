import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { bindPreview } from '../src/browser-video.ts';

test('the launcher retains the target it creates rather than selecting another page', async () => {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough(), calls: any[] = [];
  let pending = '';
  toBrowser.on('data', chunk => {
    pending += chunk.toString();
    for (let at = pending.indexOf('\0'); at >= 0; at = pending.indexOf('\0')) {
      const message = JSON.parse(pending.slice(0, at)); pending = pending.slice(at + 1); calls.push(message);
      const result = message.method === 'Target.getTargets' ? { targetInfos: [{ targetId: 'initial', type: 'page', url: 'about:blank' }] }
        : message.method === 'Target.createTarget' ? { targetId: 'owned' }
        : message.method === 'Target.attachToTarget' ? { sessionId: 'owned-session' } : {};
      fromBrowser.write(JSON.stringify({ id: message.id, result }) + '\0');
    }
  });
  const preview = await bindPreview(toBrowser, fromBrowser, 'http://127.0.0.1:1234/app');
  assert.equal(preview.targetId, 'owned');
  assert.equal(preview.sessionId, 'owned-session');
  assert.equal(calls.find(c => c.method === 'Target.createTarget').params.url, 'http://127.0.0.1:1234/app');
  assert.equal(calls.find(c => c.method === 'Target.attachToTarget').params.targetId, 'owned');
  assert.equal(calls.find(c => c.method === 'Target.closeTarget').params.targetId, 'initial');
});

test('frame ownership changes on any document, route, or child-frame replacement', async () => {
  const { sameFrameTree } = await import('../src/browser-video.ts');
  const tree = { frame: { id: 'main', loaderId: 'launch', url: 'http://127.0.0.1/preview' }, childFrames: [{ frame: { id: 'app', loaderId: 'app-load', url: 'http://127.0.0.1/app' } }] };
  assert.equal(sameFrameTree(tree, structuredClone(tree)), true);
  assert.equal(sameFrameTree(tree, { ...tree, frame: { ...tree.frame, loaderId: 'next' } }), false);
  assert.equal(sameFrameTree(tree, { ...tree, childFrames: [{ frame: { ...tree.childFrames[0].frame, url: 'http://127.0.0.1/other' } }] }), false);
  assert.equal(sameFrameTree(tree, { ...tree, childFrames: [] }), false);
  assert.equal(sameFrameTree(tree, { ...tree, frame: { ...tree.frame, urlFragment: '#other' } }), false, 'a route fragment is part of the owned address');
});


test('the live layout refuses ambiguity and remembers even a reverted layout or canvas removal', async () => {
  const { runInNewContext } = await import('node:vm');
  const { WATCH_LAYOUT, READ_LAYOUT } = await import('../src/browser-video.ts');
  const canvas = { dataset: { previewVideoLayout: 'stereo' }, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600 }) };
  let records: any[] = [], canvases: any[] = [canvas];
  class Observer { constructor(_callback: (records: any[]) => void) {} observe() {} takeRecords() { const got = records; records = []; return got; } }
  const context = { document: { querySelectorAll: () => canvases }, MutationObserver: Observer, innerWidth: 800, innerHeight: 600 };
  assert.equal(runInNewContext(WATCH_LAYOUT, context), true);
  assert.deepEqual({ ...runInNewContext(READ_LAYOUT, context) }, { layout: 'stereo', full: true, changed: false });
  records.push({ type: 'attributes', target: canvas });
  assert.equal(runInNewContext(READ_LAYOUT, context).changed, true, 'a transient layout change cannot be hidden by changing it back');
  assert.equal(runInNewContext(WATCH_LAYOUT, context), true);
  records.push({ type: 'childList', removedNodes: [canvas] });
  assert.equal(runInNewContext(READ_LAYOUT, context).changed, true, 'removing and restoring the canvas ends the clip');
  assert.equal(runInNewContext(WATCH_LAYOUT, context), true);
  records.push({ type: 'attributes', target: { tagName: 'CANVAS' }, attributeName: 'data-preview-video-layout' });
  assert.equal(runInNewContext(READ_LAYOUT, context).changed, true, 'a second runtime layout makes the source ambiguous');
  canvases = [canvas, canvas];
  assert.equal(runInNewContext(WATCH_LAYOUT, context), null, 'two candidate canvases cannot identify the app layout');
  canvases = [];
  assert.equal(runInNewContext(WATCH_LAYOUT, context), null, 'a missing runtime layout is refused');
});

test('a target that navigated before Start is never adopted as the run preview', async () => {
  const { startBrowserVideo } = await import('../src/browser-video.ts');
  const clip = startBrowserVideo({
    preview: Promise.resolve({ pipe: null as never, targetId: 'owned', sessionId: 'session', url: 'http://127.0.0.1/launch' }),
    address: () => 'http://127.0.0.1/other', file: 'must-not-be-opened', fileId: 'unused', format: 'h264',
    encoder: { exe: 'unused', vendor: 0x10de },
  });
  await assert.rejects(clip.opened, /no longer owned/);
  assert.match((await clip.closed).reason!, /no longer owned/);
});

test('frame verification rejects replacements and bounds the queued preview', async t => {
  const { EventEmitter } = await import('node:events');
  const { Writable } = await import('node:stream');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { temporaryDirectory } = await import('@xr-build/test-runner/temp');
  const { startBrowserVideo } = await import('../src/browser-video.ts');
  const root = await temporaryDirectory(t, { prefix: 'video-owned-frames' });
  for (const change of ['document', 'layout', 'same-document', 'queue', 'hevc'] as const) {
    const file = path.join(root, `${change}.mp4`); await fs.writeFile(file, '');
    const stat = await fs.stat(file, { bigint: true });
    const url = 'http://127.0.0.1/app', tree = { frame: { id: 'frame', loaderId: 'original', url } };
    let loaderId = 'original', layoutChanged = false, listener: (event: any) => void = () => {}, proofs = 0;
    let releaseProof!: () => void, proofHeld!: () => void;
    const held = new Promise<void>(resolve => { proofHeld = resolve; }), gate = new Promise<void>(resolve => { releaseProof = resolve; });
    let casting!: () => void; const castStarted = new Promise<void>(resolve => { casting = resolve; });
    const pipe = {
      onEvent(callback: typeof listener) { listener = callback; return () => { listener = () => {}; }; },
      async send(method: string, params: any = {}) {
        if (method === 'Page.getFrameTree') {
          if (++proofs === 2 && change === 'queue') { proofHeld(); await gate; }
          return { frameTree: { frame: { ...tree.frame, loaderId } } };
        }
        if (method === 'Target.getTargetInfo') return { targetInfo: { targetId: 'owned', type: 'page', url } };
        if (method === 'Target.getTargets') return { targetInfos: [{ type: 'page' }] };
        if (method === 'Page.createIsolatedWorld') return { executionContextId: 1 };
        if (method === 'Runtime.evaluate') return { result: { value: params.expression.includes('querySelectorAll') ? true : { layout: 'mono', full: true, changed: layoutChanged } } };
        if (method === 'Page.startScreencast') casting();
        return {};
      },
    };
    const writes: Buffer[] = [], child = new EventEmitter() as any; let encoderArgs: string[] = [];
    let wroteUnsafe!: () => void; const unsafeWritten = new Promise<void>(resolve => { wroteUnsafe = resolve; });
    child.exitCode = null; child.signalCode = null;
    child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.stdin = new Writable({ write(chunk, _encoding, done) { writes.push(Buffer.from(chunk)); if (Buffer.from(chunk).includes(Buffer.from('unsafe-frame'))) wroteUnsafe(); if (writes.length === 2) child.stdout.write('encoded'); done(); } });
    child.stdin.on('finish', () => { child.stdout.end(); child.exitCode = 0; child.emit('close', 0); });
    child.kill = () => { child.stdout.end(); child.exitCode = 1; child.emit('close', 1); return true; };
    const clip = startBrowserVideo({ preview: Promise.resolve({ pipe: pipe as never, targetId: 'owned', sessionId: 'session', url }),
      file, fileId: `${stat.dev}:${stat.ino}`, format: change === 'hevc' ? 'hevc' : 'h264', encoder: { exe: 'unused', vendor: 0x10de }, address: () => url,
      spawnEncoder: ((_exe: string, args: string[]) => { encoderArgs = args; return child; }) as never });
    await castStarted;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0k', 'base64');
    const frame = (timestamp: number, tag: string) => listener({ sessionId: 'session', method: 'Page.screencastFrame', params: { sessionId: timestamp, metadata: { timestamp }, data: Buffer.concat([png, Buffer.from(tag)]).toString('base64') } });
    frame(1, 'safe-frame');
    if (change === 'queue') {
      await held;
      for (let timestamp = 2; timestamp <= 12; timestamp++) frame(timestamp, `queued-${timestamp}`);
      releaseProof(); await clip.opened;
      listener({ sessionId: 'session', method: 'Page.frameNavigated' });
    } else if (change === 'hevc') {
      await clip.opened;
      listener({ sessionId: 'session', method: 'Page.frameNavigated' });
    } else {
      await clip.opened;
      if (change === 'document') loaderId = 'replacement';
      else if (change === 'layout') layoutChanged = true;
      else listener({ sessionId: 'session', method: 'Page.navigatedWithinDocument' });
      frame(2, 'unsafe-frame');
      if (change === 'same-document') {
        const first = await Promise.race([clip.closed.then(() => 'closed'), unsafeWritten.then(() => 'written')]);
        if (first === 'written') listener({ sessionId: 'session', method: 'Page.frameNavigated' });
        assert.equal(first, 'closed', 'same-document navigation stops before the next frame');
      }
    }
    const result = await clip.closed;
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', change === 'layout' ? /layout changed/ : /navigated or was replaced/);
    assert.equal(Buffer.concat(writes).includes(Buffer.from('safe-frame')), true);
    if (change === 'queue') assert.equal(result.dropped, 5, 'a six-frame queue drops and counts the excess');
    else if (change === 'hevc') assert.equal(encoderArgs[encoderArgs.indexOf('-tag:v') + 1], 'hvc1', 'HEVC uses the existing store and player compatible tag');
    else assert.equal(Buffer.concat(writes).includes(Buffer.from('unsafe-frame')), false, `${change} pixels never entered the encoder`);
  }
});

test('an unreported or immersive layout is not offered as verified Browser video', async () => {
  const { checkBrowserVideoPreview } = await import('../src/browser-video.ts');
  const url = 'http://127.0.0.1/app'; let layout: string | null = null;
  const pipe = { async send(method: string, params: any = {}) {
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame', loaderId: 'load', url } } };
    if (method === 'Target.getTargetInfo') return { targetInfo: { targetId: 'owned', type: 'page', url } };
    if (method === 'Target.getTargets') return { targetInfos: [{ type: 'page' }] };
    if (method === 'Page.createIsolatedWorld') return { executionContextId: 1 };
    if (method === 'Runtime.evaluate') return { result: { value: params.expression.includes('querySelectorAll') ? layout !== null : { layout, full: true, changed: false } } };
    return {};
  } };
  const preview = { pipe: pipe as never, targetId: 'owned', sessionId: 'session', url };
  await assert.rejects(checkBrowserVideoPreview(preview), /does not report/);
  layout = 'unavailable'; await assert.rejects(checkBrowserVideoPreview(preview), /cannot verify/);
  layout = 'stereo'; await checkBrowserVideoPreview(preview);
});
