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
  const canvas = { dataset: { xrbVideoLayout: 'stereo' }, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600 }) };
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
