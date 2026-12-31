import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { EyeFallbackError, HeadsetEyeBroker } from '../src/headset-eye-capture.ts';
import { ScreenshotService } from '../src/features/screenshots/service.ts';

// Intent (task: Quest stereo photos): a Headset photo is two eyes of one frame or an explained refusal, never a flattened view.
const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
};
const good = { mode: 'mr', separationMm: 63, width: 3360, height: 1760 };

test('the broker hands the page one request and takes the capture it names', async () => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  assert.equal(broker.requestId, null);
  const waiting = broker.request(5_000), id = broker.requestId!;
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(broker.accept('not-the-request', png(3360, 1760), good), false);
  assert.equal(broker.accept(id, png(3360, 1760), good), true);
  assert.deepEqual({ mode: (await waiting).mode, width: (await waiting).width }, { mode: 'mr', width: 3360 });
  assert.equal(broker.requestId, null);
});

test('the broker refuses a capture whose eyes are not apart or whose image is not what it claims, and tells the waiting person why', async () => {
  for (const [claim, bytes] of [[{ ...good, separationMm: 4 }, png(3360, 1760)], [good, png(3000, 1760)], [good, Buffer.from('not an image')], [{ ...good, mode: 'xr' }, png(3360, 1760)]] as const) {
    const broker = new HeadsetEyeBroker(); broker.seen();
    const waiting = broker.request(5_000), settled = assert.rejects(waiting, /could not draw or send the two eyes/), id = broker.requestId!;
    assert.throws(() => broker.accept(id, bytes as Buffer, claim), /not a two-eye PNG/);
    await settled;
  }
});

test('the broker passes on the page\'s own reason for refusing, and ends a request at the timeout or the end of the run', async () => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  const same = broker.request(5_000), sameDone = assert.rejects(same, /same view for both eyes/);
  assert.equal(broker.refuse(broker.requestId!, 'same-view'), true);
  await sameDone;
  broker.seen();
  const slow = broker.request(10), slowDone = assert.rejects(slow, (error: unknown) => error instanceof EyeFallbackError && error.why === 'too-slow');
  await slowDone;
  assert.equal(broker.requestId, null);
  const ended = broker.request(5_000), endedDone = assert.rejects(ended, /run ended/);
  broker.cancel();
  await endedDone;
});

test('a headset photo is saved as a left-then-right still marked as the app scene only', async t => {
  const user = await temporaryDirectory(t, { prefix: 'eyes-user' }), work = await temporaryDirectory(t, { prefix: 'eyes-work' });
  {
    const service = new ScreenshotService({
      workspace: work, userRoot: user,
      run: () => ({ phase: 'running', projectId: 'demo', projectName: 'Demo', platform: 'headset' }),
      capturePreviewPage: async () => { throw new Error('not used'); },
      captureHostPage: async () => { throw new Error('not used'); },
      captureHeadset: async target => { await fs.writeFile(target, png(3360, 1760)); return { stereo: true, mode: 'vr' }; },
      openFolder: async () => undefined,
    });
    const record = await service.capture();
    assert.deepEqual([record.platform, record.layout, record.scene, record.mode, record.width, record.height, path.extname(record.file)], ['headset', 'sbs', 'app', 'vr', 3360, 1760, '.png']);
    const [listed] = (await service.list()).screenshots;
    assert.deepEqual([listed!.scene, listed!.mode], ['app', 'vr']);
  }
});

// Intent (captain, XR2-980): a headset photo never fails where it works today; when two eyes are not possible it is the
// existing single system photo, labelled mono with the case, and never marked stereo.
test('the broker names each case that leaves no two-eye photo, at once where it can', async () => {
  const fresh = new HeadsetEyeBroker();
  await assert.rejects(fresh.request(5_000), (error: unknown) => error instanceof EyeFallbackError && error.why === 'old-app');
  const broker = new HeadsetEyeBroker();
  broker.seen(1_000);
  await assert.rejects(broker.request(5_000, () => 9_000), (error: unknown) => error instanceof EyeFallbackError && error.why === 'link-lost');
  for (const [reason, text] of [['no-session', /not in a headset session/], ['paused', /session was paused/], ['no-views', /two eye views/]] as const) {
    broker.seen();
    const waiting = broker.request(5_000), done = assert.rejects(waiting, (error: unknown) => error instanceof EyeFallbackError && error.why === reason && text.test(error.message));
    broker.refuse(broker.requestId!, reason);
    await done;
  }
  broker.seen(1_000);
  const slow = broker.request(10, () => 1_000 + 20_000);
  await assert.rejects(slow, (error: unknown) => error instanceof EyeFallbackError && error.why === 'link-lost');
});

test('a headset photo that could not be two eyes is saved as the single system view with the case, not as stereo', async t => {
  const user = await temporaryDirectory(t, { prefix: 'mono-user' }), work = await temporaryDirectory(t, { prefix: 'mono-work' });
  const service = new ScreenshotService({
    workspace: work, userRoot: user,
    run: () => ({ phase: 'running', projectId: 'demo', projectName: 'Demo', platform: 'headset' }),
    capturePreviewPage: async () => { throw new Error('not used'); },
    captureHostPage: async () => { throw new Error('not used'); },
    captureHeadset: async target => { const file = target.replace(/\.png$/, '.jpg'); await fs.writeFile(file, png(1280, 720)); return { stereo: false, why: 'old-app', file }; },
    openFolder: async () => undefined,
  });
  const record = await service.capture();
  assert.deepEqual([record.layout, record.scene, record.mode, record.width, record.height, path.extname(record.file), record.mono],
    ['single', undefined, undefined, 1280, 720, '.jpg', 'The app on the headset is older than this panel and cannot give two eyes']);
  assert.equal((await service.list()).screenshots[0]!.mono, record.mono);
});
