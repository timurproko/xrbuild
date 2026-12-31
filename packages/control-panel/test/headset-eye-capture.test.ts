import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { EyeFallbackError, HeadsetEyeBroker, takeHeadsetPhoto } from '../src/headset-eye-capture.ts';
import { ScreenshotService } from '../src/features/screenshots/service.ts';
import { HttpError } from '../src/http.ts';

// Intent (task: Quest stereo photos): a Headset photo is two eyes of one frame or an explained refusal, never a flattened view.
const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
};
const good = { mode: 'vr', separationMm: 63, width: 3360, height: 1760 };

test('the broker hands the page one request and takes the capture it names', async () => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  assert.equal(broker.requestId, null);
  const waiting = broker.request(5_000), id = broker.requestId!;
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(broker.accept('not-the-request', png(3360, 1760), good), false);
  assert.equal(broker.accept(id, png(3360, 1760), good), true);
  const shot = await waiting;
  assert.ok(shot !== 'room');
  assert.deepEqual({ mode: shot.mode, width: shot.width }, { mode: 'vr', width: 3360 });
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

// Intent (captain, XR2-1116): a headset photo taken in MR holds the room as the wearer sees it, as one picture; VR keeps both eyes.
/** The header of a 1920x1080 JPEG, as the Quest's own capture saves it. */
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x07, 0x80, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);

/** The Recordings service of a headset run whose page answers through `broker`, with `systemPhoto` in place of the Quest's own capture. */
async function headsetRun(t: Parameters<typeof temporaryDirectory>[0], broker: HeadsetEyeBroker, systemPhoto: (file: string) => Promise<void>) {
  const user = await temporaryDirectory(t, { prefix: 'room-user' }), work = await temporaryDirectory(t, { prefix: 'room-work' });
  return new ScreenshotService({
    workspace: work, userRoot: user,
    run: () => ({ phase: 'running', projectId: 'demo', projectName: 'Demo', platform: 'headset' }),
    capturePreviewPage: async () => { throw new Error('not used'); },
    captureHostPage: async () => { throw new Error('not used'); },
    captureHeadset: target => takeHeadsetPhoto(broker, target, systemPhoto),
    openFolder: async () => undefined,
  });
}
/** The id of the still the page is asked for once the photo was pressed. */
async function asked(broker: HeadsetEyeBroker): Promise<string> {
  while (!broker.requestId) await new Promise(resolve => setImmediate(resolve));
  return broker.requestId;
}

test('in MR the photo is the headset\'s own picture with the room, saved as one MR picture without a fallback case', async t => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  const taken: string[] = [];
  const service = await headsetRun(t, broker, async file => { taken.push(file); await fs.writeFile(file, jpg); });
  const photo = service.capture();
  assert.equal(broker.room(await asked(broker)), true);
  const record = await photo;
  assert.deepEqual([record.layout, record.mode, record.scene, record.mono, record.width, record.height, path.extname(record.file)], ['single', 'mr', undefined, undefined, 1920, 1080, '.jpg']);
  assert.equal(taken.length, 1);
  assert.deepEqual(await fs.readFile(service.store.imagePath(record)), jpg);
});

test('an older page that still draws an MR session as two eyes gets the headset\'s own picture instead', async t => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  const service = await headsetRun(t, broker, async file => { await fs.writeFile(file, jpg); });
  const photo = service.capture();
  assert.equal(broker.accept(await asked(broker), png(3360, 1760), { ...good, mode: 'mr' }), true);
  const record = await photo;
  assert.deepEqual([record.layout, record.mode, record.mono, path.extname(record.file)], ['single', 'mr', undefined, '.jpg']);
});

test('in VR the photo is the page\'s two eyes and the headset\'s own picture is not taken', async t => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  const service = await headsetRun(t, broker, async () => assert.fail('the system photo is not taken in VR'));
  const photo = service.capture();
  assert.equal(broker.accept(await asked(broker), png(3360, 1760), good), true);
  const record = await photo;
  assert.deepEqual([record.layout, record.mode, path.extname(record.file)], ['sbs', 'vr', '.png']);
});

test('when the headset\'s own picture fails in MR the person is told why and no photo is saved', async t => {
  const broker = new HeadsetEyeBroker(); broker.seen();
  const failure = new HttpError(409, 'The Quest did not save a screenshot in time. Put the headset on and try again.');
  const service = await headsetRun(t, broker, async () => { throw failure; });
  const photo = service.capture(), refused = assert.rejects(photo, (error: unknown) => error instanceof HttpError && error.status === 409 && error.message === failure.message);
  broker.room(await asked(broker));
  await refused;
  assert.deepEqual((await service.list()).screenshots, []);
  const files = (await fs.readdir(service.store.photoRoot, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
  assert.deepEqual(files, []);
});
