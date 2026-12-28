// Intent: the Screenshots plan of XR2-766 and its card thread: captures live in the workspace's screenshots folder,
// kept out of Git, newest first, one record per image; XR2-785 builds it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ScreenshotStore, imageSize, screenshotId } from '../src/screenshots.ts';

// The bytes a PNG (4 x 2) and a JPEG (6 x 3) start with: signature, then the header that carries the size.
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from('0000000400000002', 'hex'), Buffer.alloc(8)]);
const jpg = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), Buffer.from('ffc0000b0800030006010111', 'hex'), Buffer.alloc(8)]);

const workspace = () => fs.mkdtemp(path.join(os.tmpdir(), 'xrb-shots-'));

test('an id sorts by time and names its platform', () => {
  assert.equal(screenshotId('station', new Date(2026, 11, 28, 9, 5, 7), 'ab12'), '20261228-090507-station-ab12');
});

test('the size comes from the image header, for PNG and JPEG alike', () => {
  assert.deepEqual(imageSize(png), { width: 4, height: 2, type: 'png' });
  assert.deepEqual(imageSize(jpg), { width: 6, height: 3, type: 'jpg' });
  assert.equal(imageSize(Buffer.from('not an image')), null);
});

test('a capture is listed newest first with its size, and the folder ignores itself in Git', async () => {
  const dir = await workspace();
  try {
    const store = new ScreenshotStore(dir);
    const first = await store.begin('Demo', 'station', 'png', new Date(2026, 0, 1, 10));
    await fs.writeFile(first.target, png);
    await store.commit({ ...first, app: 'Demo', appName: 'Demo', platform: 'station', layout: 'sbs', takenAt: 1000 });
    const second = await store.begin('Demo', 'headset', 'jpg', new Date(2026, 0, 1, 11));
    await fs.writeFile(second.target, jpg);
    await store.commit({ ...second, app: 'Demo', appName: 'Demo', platform: 'headset', layout: 'single', takenAt: 2000 });
    const list = await store.list();
    assert.deepEqual(list.map(r => [r.platform, r.layout, r.width, r.height]), [['headset', 'single', 6, 3], ['station', 'sbs', 4, 2]]);
    assert.equal(await fs.readFile(path.join(dir, 'screenshots', '.gitignore'), 'utf8'), '*\n');
    assert.equal(store.imagePath(list[0]), second.target);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('a file that is not an image is refused and removed rather than listed', async () => {
  const dir = await workspace();
  try {
    const store = new ScreenshotStore(dir);
    const shot = await store.begin('App', 'browser', 'png');
    await fs.writeFile(shot.target, 'broken');
    await assert.rejects(store.commit({ ...shot, app: 'App', appName: 'App', platform: 'browser', layout: 'single', takenAt: 1 }), /not a PNG or JPEG/);
    assert.deepEqual(await store.list(), []);
    await assert.rejects(fs.access(shot.target));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('deleting a capture removes its image and record, and only that one', async () => {
  const dir = await workspace();
  try {
    const store = new ScreenshotStore(dir);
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
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('an app name that climbs out of the folder is refused', async () => {
  const dir = await workspace();
  try { await assert.rejects(new ScreenshotStore(dir).begin('../escape', 'browser', 'png'), /not an app folder name/); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
});
