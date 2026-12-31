import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { HeadsetEyeBroker } from '../src/headset-eye-capture.ts';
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
  const broker = new HeadsetEyeBroker();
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
    const broker = new HeadsetEyeBroker();
    const waiting = broker.request(5_000), settled = assert.rejects(waiting, /could not draw the two eyes/), id = broker.requestId!;
    assert.throws(() => broker.accept(id, bytes as Buffer, claim), /not a two-eye PNG/);
    await settled;
  }
});

test('the broker passes on the page\'s own reason for refusing, and ends a request at the timeout or the end of the run', async () => {
  const broker = new HeadsetEyeBroker();
  const same = broker.request(5_000), sameDone = assert.rejects(same, /same view for both eyes/);
  assert.equal(broker.refuse(broker.requestId!, 'same-view'), true);
  await sameDone;
  const slow = broker.request(10), slowDone = assert.rejects(slow, /did not answer in time/);
  await slowDone;
  assert.equal(broker.requestId, null);
  const ended = broker.request(5_000), endedDone = assert.rejects(ended, /run ended/);
  broker.cancel();
  await endedDone;
});

test('a headset photo is saved as a left-then-right still marked as the app scene only', async () => {
  const user = await fs.mkdtemp(path.join(os.tmpdir(), 'eyes-user-')), work = await fs.mkdtemp(path.join(os.tmpdir(), 'eyes-work-'));
  try {
    const service = new ScreenshotService({
      workspace: work, userRoot: user,
      run: () => ({ phase: 'running', projectId: 'demo', projectName: 'Demo', platform: 'headset' }),
      capturePreviewPage: async () => { throw new Error('not used'); },
      captureHostPage: async () => { throw new Error('not used'); },
      captureHeadset: async target => { await fs.writeFile(target, png(3360, 1760)); return { mode: 'vr' }; },
      openFolder: async () => undefined,
    });
    const record = await service.capture();
    assert.deepEqual([record.platform, record.layout, record.scene, record.mode, record.width, record.height, path.extname(record.file)], ['headset', 'sbs', 'app', 'vr', 3360, 1760, '.png']);
    const [listed] = (await service.list()).screenshots;
    assert.deepEqual([listed!.scene, listed!.mode], ['app', 'vr']);
  } finally { await fs.rm(user, { recursive: true, force: true }); await fs.rm(work, { recursive: true, force: true }); }
});
