// Intent: the Screenshots plan of XR2-766 (newest first, one record per image; XR2-785 builds it) and XR2-968's captain
// words: new photos live in the user folder's recordings/photo, "not here" in the workspace, while the workspace's older
// screenshots folder stays untouched and still listed.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { ScreenshotStore, imageSize, screenshotId } from '../src/screenshots.ts';
import { ScreenshotService } from '../src/features/screenshots/service.ts';
import { HostRunner } from '../src/host-runner.ts';

// The bytes a PNG (4 x 2) and a JPEG (6 x 3) start with: signature, then the header that carries the size.
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from('0000000400000002', 'hex'), Buffer.alloc(8)]);
const jpg = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), Buffer.from('ffc0000b0800030006010111', 'hex'), Buffer.alloc(8)]);

const workspace = (t: TestContext) => temporaryDirectory(t, { prefix: 'shots' });
const storeFor = async (t: TestContext) => new ScreenshotStore(await workspace(t), await temporaryDirectory(t, { prefix: 'user' }));

test('an id sorts by time and names its platform', () => {
  assert.equal(screenshotId('station', new Date(2026, 11, 28, 9, 5, 7), 'ab12'), '20261228-090507-station-ab12');
});

test('the size comes from the image header, for PNG and JPEG alike', () => {
  assert.deepEqual(imageSize(png), { width: 4, height: 2, type: 'png' });
  assert.deepEqual(imageSize(jpg), { width: 6, height: 3, type: 'jpg' });
  assert.equal(imageSize(Buffer.from('not an image')), null);
});

test('a capture is listed newest first with its size and lands in the user folder, not the workspace', async t => {
  const dir = await workspace(t), userRoot = await temporaryDirectory(t, { prefix: 'user' });
  const store = new ScreenshotStore(dir, userRoot);
  const first = await store.begin('Demo', 'station', 'png', new Date(2026, 0, 1, 10));
  await fs.writeFile(first.target, png);
  await store.commit({ ...first, app: 'Demo', appName: 'Demo', platform: 'station', layout: 'sbs', takenAt: 1000 });
  const second = await store.begin('Demo', 'headset', 'jpg', new Date(2026, 0, 1, 11));
  await fs.writeFile(second.target, jpg);
  await store.commit({ ...second, app: 'Demo', appName: 'Demo', platform: 'headset', layout: 'single', takenAt: 2000 });
  const list = await store.list();
  assert.deepEqual(list.map(r => [r.platform, r.layout, r.width, r.height]), [['headset', 'single', 6, 3], ['station', 'sbs', 4, 2]]);
  assert.equal(store.imagePath(list[0]), second.target);
  assert.equal(second.target.startsWith(path.join(userRoot, 'recordings', 'photo', 'Demo')), true);
  assert.deepEqual(await fs.readdir(dir), [], 'nothing new is written to the workspace');
});

test('a file that is not an image is refused and removed rather than listed', async t => {
  const store = await storeFor(t);
  const shot = await store.begin('App', 'browser', 'png');
  await fs.writeFile(shot.target, 'broken');
  await assert.rejects(store.commit({ ...shot, app: 'App', appName: 'App', platform: 'browser', layout: 'single', takenAt: 1 }), /not a PNG or JPEG/);
  assert.deepEqual(await store.list(), []);
  await assert.rejects(fs.access(shot.target));
});

test('deleting a capture removes its image and record, and only that one', async t => {
  const store = await storeFor(t);
  const ids: string[] = [];
  for (const second of [1, 2]) {
    const shot = await store.begin('App', 'desktop', 'png', new Date(2026, 0, 1, 10, 0, second));
    await fs.writeFile(shot.target, png);
    await store.commit({ ...shot, app: 'App', appName: 'App', platform: 'desktop', layout: 'single', takenAt: second });
    ids.push(shot.id);
  }
  assert.equal(await store.remove(ids[0]), true);
  assert.deepEqual((await store.list()).map(r => r.id), [ids[1]]);
  assert.equal(await store.remove(ids[0]), false);
  assert.equal(await store.remove('../../etc/passwd'), false);
});

test('an app name that climbs out of the folder is refused', async t => {
  await assert.rejects((await storeFor(t)).begin('../escape', 'browser', 'png'), /not an app folder name/);
});

test('photos an older workspace folder already holds are listed in place and still deletable on request', async t => {
  const dir = await workspace(t), userRoot = await temporaryDirectory(t, { prefix: 'user' });
  const id = '20251201-101500-station-ab12', folder = path.join(dir, 'screenshots', 'Demo');
  const record = { id, app: 'Demo', appName: 'Demo', platform: 'station', layout: 'sbs', width: 4, height: 2, takenAt: 500, file: `${id}.png` };
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, `${id}.png`), png);
  await fs.writeFile(path.join(folder, `${id}.json`), JSON.stringify(record));
  const store = new ScreenshotStore(dir, userRoot);
  const fresh = await store.begin('Demo', 'browser', 'png', new Date(2026, 0, 1, 10));
  await fs.writeFile(fresh.target, png);
  await store.commit({ ...fresh, app: 'Demo', appName: 'Demo', platform: 'browser', layout: 'single', takenAt: 900 });
  const list = await store.list();
  assert.deepEqual(list.map(r => [r.origin, r.platform]), [['user', 'browser'], ['workspace', 'station']]);
  assert.equal(store.imagePath(list[1]), path.join(folder, `${id}.png`));
  assert.equal(await store.remove(id), true);
  await assert.rejects(fs.access(path.join(folder, `${id}.png`)));
});

// Reported: a Desktop photo of an app run in 3D showed both eyes side by side with no Left, Right or Compare: "preview need
// to be one eye with option to change eye or see comparison with line". The photo goes the real way: the panel asks a
// running host over its control pipe, and the host (a script answering as app-host does) saves the page and says whether
// its view was 3D. The platform does not decide it: Desktop and Station hosts give both eyes alike.
test('a photo of a native run is side by side exactly when its host answers that the view was 3D, on Desktop and Station alike', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'shots-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const cases = [['desktop', true, 'sbs'], ['station', true, 'sbs'], ['desktop', false, 'single']] as const;
  for (const [platform, stereo, layout] of cases) {
    const host = path.join(await temporaryDirectory(t, { prefix: 'shots-host' }), 'host.mjs');
    // app-host's answer to "c<id>,<path>": the PNG at <path>, then "@screenshot {id, ok, stereo}" with its view's stereo.
    await fs.writeFile(host, `
      import fs from 'node:fs';
      import readline from 'node:readline';
      console.log('@channel ws://127.0.0.1:1/?token=t');
      console.log('@status ' + JSON.stringify({ uptimeS: 1, session: true, stereo: ${stereo}, frameGovernor: false, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 2, eyeH: 2, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 }));
      readline.createInterface({ input: process.stdin }).on('line', line => {
        if (line[0] !== 'c') return;
        const comma = line.indexOf(',');
        fs.writeFileSync(line.slice(comma + 1), Buffer.from('${png.toString('hex')}', 'hex'));
        console.log('@screenshot ' + JSON.stringify({ id: line.slice(1, comma), ok: true, stereo: ${stereo} }));
      });`);
    const runner = new HostRunner(async () => [], async pid => { try { process.kill(pid); } catch { /* already gone */ } });
    t.after(() => runner.stop(1000));
    await runner.start({ projectId: 'apps/demo', projectName: 'Demo', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host], screenshotPlatform: platform });
    while (runner.state().phase !== 'running' || !runner.state().status) await new Promise(resolve => setTimeout(resolve, 10));
    const service = new ScreenshotService({
      workspace: await workspace(t), userRoot: await temporaryDirectory(t, { prefix: 'user' }),
      run: () => runner.state(), captureHostPage: target => runner.captureHostPage(target),
      capturePreviewPage: async () => { throw new Error('not a browser run'); }, captureHeadset: async () => { throw new Error('not a headset run'); }, openFolder: async () => {},
    });
    const record = await service.capture();
    assert.deepEqual([record.platform, record.layout], [platform, layout], `${platform} with the view ${stereo ? 'in 3D' : 'in 2D'}`);
    assert.deepEqual((await service.store.list()).map(r => r.layout), [layout], 'the stored record keeps it');
    await runner.stop(1000);
  }
});
