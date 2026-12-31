// Intent: the request "make when i click delete the item delet imidiate currently it takes very long delay it feels like
// an unreliable buggy", and the faults reported with it: Hands takes in the older workspace `recordings` folder refused
// to delete with "Recording changed; reload before editing", and Hands takes had no Show in folder. A confirmed Delete
// takes the tile away at once while the file goes behind it; a failed one brings the tile back in its place with a
// notice that says what failed. Every take here is made up in a disposable workspace and user folder.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { decodeMessage, type HandsMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

function crc32(bytes: Buffer): number {
  let c, crc = 0xffffffff;
  for (const byte of bytes) { c = (crc ^ byte) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};
/** A real 640 x 360 PNG, as a desktop run's photo is. */
function png(width = 640, height = 360): Buffer {
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) { row[1 + x * 3] = x < width / 2 ? 255 : 0; row[3 + x * 3] = x < width / 2 ? 0 : 255; }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

/** A one-second Hands take as the Recorder writes it: three provider frames in a version 3 input session. */
function takeDocument(id: string, createdUtc: string) {
  const events = [0, 400, 800].map((offsetMs, i) => {
    const frame = decodeMessage(handsMessage([{ id: 1 }], 1000 + offsetMs, i + 1)) as HandsMessage;
    return { trackId: 'hands', trackSequence: i + 1, clipSequence: i + 1, offsetMs, sourceSequence: i + 1, clocks: { captureMs: frame.captureTimeMs, publishMs: frame.hostTimeMs, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'publication', sample: { sequence: i + 1, captureTimeMs: frame.captureTimeMs, publishTimeMs: frame.hostTimeMs, frame } } };
  });
  return { kind: 'xrbuild-input-session', version: 3, id, createdUtc, durationMs: 1000, complete: true, stopReason: 'user', integrity: { endMs: 1000, reason: null }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 }, tracks: [{ trackId: 'hands', kind: 'hands', schema: { id: 'provider-hands-v1', version: 1 }, source: { owner: 'fixture', id: 'hands', sourceEpoch: 'source', trackEpoch: 'track' }, capture: { stage: 'provider-publication', fidelity: 'provider-published' }, units: 'panel-metres:x-right,y-up,z-viewer', clock: { domain: 'synthetic-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: { known: false }, bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 }, events }] };
}

interface Seeded { id: string; name: string; folder: string; file: string }
interface Recordings { photos?: string[]; legacy?: string[]; user?: string[] }
/**
 * A panel over a disposable workspace and user folder holding the named photos and takes. Older takes sit in the
 * workspace's flat `recordings` folder with metadata from before platforms were recorded; newer ones in the user folder's
 * `recordings/hands`. The Recorder binds to the temporary user folder, so only these takes are ever listed or deleted.
 */
async function fixture(t: TestContext, { photos = [], legacy = [], user = [] }: Recordings) {
  const root = await temporaryDirectory(t, { prefix: 'rec-delete' }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const profile = process.env.USERPROFILE, home = await temporaryDirectory(t, { prefix: 'rec-delete-profile' });
  const takes: Seeded[] = [];
  const seedTake = async (name: string, folder: string, at: number, current: boolean) => {
    const id = randomUUID(), createdUtc = new Date(at).toISOString();
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, `${id}.json`), JSON.stringify(takeDocument(id, createdUtc)));
    await fs.writeFile(path.join(folder, `${id}.meta.json`), JSON.stringify({ version: 1, id, name, duration: 1, in: 0, out: 1, createdUtc, ...(current ? { kinds: ['hands'], platform: 'desktop' } : {}) }, null, 2) + '\n');
    takes.push({ id, name, folder, file: path.join(folder, `${id}.json`) });
  };
  let at = Date.now() - 1000;
  for (const name of user) await seedTake(name, path.join(home, '.xrbuild', 'recordings', 'hands'), at -= 60000, true);
  for (const name of legacy) await seedTake(name, path.join(workspace, 'recordings'), at -= 60000, false);
  process.env.USERPROFILE = home; t.after(() => { process.env.USERPROFILE = profile; });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await panel.panel.extensions.refresh();
  process.env.USERPROFILE = profile; // The panel and its Recorder read the temporary user folder above; Chrome cannot start without the real one.
  const listed = await panel.panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as { entries: { id: string }[] };
  assert.deepEqual(listed.entries.map(e => e.id).sort(), takes.map(take => take.id).sort(), 'the Recorder lists only the disposable takes');
  const store = panel.panel.screenshots;
  const shots: Seeded[] = [];
  for (const name of photos) {
    const takenAt = at -= 60000, shot = await store.begin('sample', 'station', 'png', new Date(takenAt));
    await fs.writeFile(shot.target, png());
    const record = await store.commit({ ...shot, app: 'sample', appName: name, platform: 'station', layout: 'single', takenAt });
    shots.push({ id: record.id, name, folder: path.dirname(shot.target), file: shot.target });
  }
  return { panel, workspace, takes, shots };
}

const TILES = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
const NAMES = `[...document.querySelectorAll('${TILES}')].map(t => t.querySelector('.ds-media-card-name')?.textContent)`;
const tile = (name: string) => `[...document.querySelectorAll('${TILES}')].find(t => t.querySelector('.ds-media-card-name')?.textContent === ${JSON.stringify(name)})`;
const NOTICE = `(document.querySelector('.ds-toasts')?.textContent ?? '')`;
const exists = (file: string) => fs.access(file).then(() => true, () => false);
type Session = Parameters<Parameters<typeof withBrowser>[0]>[0];

/** The drawer open with every tile drawn, and real presses through the browser's input pipeline. */
async function drawer({ navigate, evaluate, send }: Session, url: string, count: number) {
  const until = async (expr: string, what = expr) => { for (let i = 0; i < 300; i++) { if (await evaluate(expr)) return; await sleep(20); } assert.fail(`${what}; the drawer shows ${JSON.stringify(await evaluate(NAMES))} and the notice reads ${JSON.stringify(await evaluate(NOTICE))}`); };
  const press = async (expr: string, button: 'left' | 'right' = 'left') => {
    const { x, y } = await evaluate(`(()=>{const r=(${expr}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
  };
  const MENU = `[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')]`;
  const choose = async (name: string, label: string) => {
    await press(tile(name), 'right');
    await until(`${MENU}.some(i => i.textContent === ${JSON.stringify(label)})`, `the menu of ${name} offers ${label}`);
    await press(`${MENU}.find(i => i.textContent === ${JSON.stringify(label)})`);
  };
  const OK = `document.querySelector('dialog.ask[open] [data-confirm-ok]')`;
  const remove = async (name: string) => {
    await choose(name, 'Delete');
    await until(`!!${OK}`, `the Delete dialog opens for ${name}`);
    await press(OK);
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await navigate(new URL('/', url).href, `!!document.querySelector('#projects button')`);
  // The refresh count below reads resource timings; the default buffer of 250 would stop counting in a long run.
  await evaluate(`performance.setResourceTimingBufferSize(100000); document.querySelector('#projects button').click()`);
  await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
  await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
  await until(`document.querySelectorAll('${TILES}').length === ${count}`, `the drawer shows ${count} tiles`);
  /** Resolves once the drawer has asked for both lists again after this call, so any reading taken before it has landed. */
  const nextRefresh = async () => {
    const asked = `performance.getEntriesByType('resource').filter(e => /\\/api\\/screenshots\\/list$|hand-recorder\\/state$/.test(e.name)).length`;
    const before = await evaluate(asked) as number;
    await until(`${asked} >= ${before + 4}`, 'the drawer refreshes twice');
  };
  const hover = async (expr: string) => {
    const { x, y } = await evaluate(`(()=>{const r=(${expr}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  };
  return { until, press, hover, choose, remove, nextRefresh, evaluate };
}

test('a confirmed photo Delete takes the tile away at once, and a refresh while the file is still going keeps it away', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots } = await fixture(t, { photos: ['Lobby', 'Atrium', 'Garden'] });
  const store = panel.panel.screenshots, removeFile = store.remove.bind(store);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  // A slow disk: the photo's files stay until the test lets the removal go on.
  store.remove = async (id: string) => { await held; return removeFile(id); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.remove('Atrium');
    await ui.until(`!${tile('Atrium')}`, 'Atrium leaves while its removal is still held');
    assert.equal(await exists(shots[1].file), true, 'the file is still there, so the tile left before the server answered');
    await ui.nextRefresh();
    assert.deepEqual(await ui.evaluate(NAMES), ['Lobby', 'Garden'], 'a refresh that still lists Atrium does not draw it again');
    release();
    for (let i = 0; i < 100 && await exists(shots[1].file); i++) await sleep(20);
    assert.equal(await exists(shots[1].file), false, 'the photo file is removed behind the tile');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Lobby', 'Garden'], ''], 'Atrium stays away with no notice');
    assert.deepEqual([await exists(shots[0].file), await exists(shots[2].file)], [true, true], 'the other photos stay');
  });
});

test('a Delete that fails brings the tile back in its place with a notice saying what failed', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch', 'Wave', 'Point'] });
  // Another program holds the Recorder's library lock, so the Recorder refuses the change.
  const lock = path.join(takes[0].folder, '.library.lock');
  await fs.writeFile(lock, '');
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    assert.deepEqual(await ui.evaluate(NAMES), ['Pinch', 'Wave', 'Point']);
    await ui.remove('Wave');
    await ui.until(`${NOTICE}.includes('Could not delete Wave: Recording library is busy; retry')`, 'the notice names the take and the reason');
    assert.deepEqual(await ui.evaluate(NAMES), ['Pinch', 'Wave', 'Point'], 'Wave is back between Pinch and Point');
    assert.equal(await exists(takes[1].file), true, 'its file is kept');
    await fs.rm(lock);
    await ui.remove('Wave');
    await ui.until(`!${tile('Wave')}`, 'Wave leaves on the next Delete');
    for (let i = 0; i < 100 && await exists(takes[1].file); i++) await sleep(20);
    assert.equal(await exists(takes[1].file), false, 'the second Delete removes it, with no reload');
  });
});

test('quick Deletes in a row each remove their own recording and nothing else', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots, takes } = await fixture(t, { user: ['Pinch', 'Wave'], photos: ['Lobby', 'Atrium', 'Garden'] });
  const store = panel.panel.screenshots, removeFile = store.remove.bind(store);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  store.remove = async (id: string) => { await held; return removeFile(id); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 5);
    await ui.remove('Lobby');
    await ui.until(`!${tile('Lobby')}`);
    await ui.remove('Pinch');
    await ui.until(`!${tile('Pinch')}`);
    await ui.remove('Garden');
    await ui.until(`!${tile('Garden')}`);
    assert.deepEqual(await ui.evaluate(NAMES), ['Wave', 'Atrium'], 'each tile left the moment its Delete was confirmed');
    release();
    const gone = [shots[0].file, takes[0].file, shots[2].file];
    for (let i = 0; i < 150 && (await Promise.all(gone.map(exists))).some(Boolean); i++) await sleep(20);
    assert.deepEqual(await Promise.all(gone.map(exists)), [false, false, false], 'Lobby, Pinch and Garden are removed');
    assert.deepEqual(await Promise.all([takes[1].file, shots[1].file].map(exists)), [true, true], 'Wave and Atrium stay');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Wave', 'Atrium'], ''], 'the drawer agrees, with no notice');
  });
});

test('older takes in the workspace folder delete the first time, and a removed folder takes its tiles away quietly', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch'], legacy: ['Untitled take', 'Wave', 'Point'] });
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 4);
    await ui.remove('Pinch');
    await ui.remove('Untitled take');
    await ui.until(`!${tile('Pinch')} && !${tile('Untitled take')}`);
    for (let i = 0; i < 100 && (await exists(takes[0].file) || await exists(takes[1].file)); i++) await sleep(20);
    assert.deepEqual([await exists(takes[0].file), await exists(takes[1].file)], [false, false], 'the newer take and the older Untitled take are both removed');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Wave', 'Point'], ''], 'neither comes back and nothing is refused');
    // The person removes the older folder while the panel runs, then deletes a tile still drawn from it.
    await fs.rm(path.dirname(takes[2].file), { recursive: true, maxRetries: 5 });
    await ui.remove('Wave');
    await ui.until(`!${tile('Wave')}`);
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[], ''], 'the folder\'s tiles go with no error');
  });
});

test('Show in folder opens the folder of a photo, an older take or a newer take with its file selected', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots, takes } = await fixture(t, { user: ['Pinch'], legacy: ['Untitled take'], photos: ['Lobby'] });
  const opened: [string, string | undefined][] = [];
  // The file manager stand-in: the folder and file the panel asks it to show.
  (panel.panel.screenshotService as unknown as { ports: { openFolder(folder: string, file?: string): Promise<void> } }).ports.openFolder = async (folder, file) => { opened.push([folder, file]); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    for (const name of ['Lobby', 'Untitled take', 'Pinch']) {
      const count = opened.length;
      await ui.choose(name, 'Show in folder');
      for (let i = 0; i < 100 && opened.length === count; i++) await sleep(20);
    }
    assert.deepEqual(opened, [[panel.panel.screenshots.photoRoot, shots[0].file], [takes[1].folder, takes[1].file], [takes[0].folder, takes[0].file]]);
    assert.equal(await ui.evaluate(NOTICE), '', 'no notice');
  });
});

// Intent: the request "In three dots menu i need Delete option with modal opens to confirm": Delete ends the viewer's
// menu in red and asks first; Cancel leaves the viewer as it was; after Delete the viewer shows the next recording, the
// previous one after the last, and closes after the only one. Hands takes get the menu with Show in folder and Delete.
const VIEWER = `document.querySelector('dialog.shot-viewer[open]')`;
const SHOWING = `(${VIEWER} ? [${VIEWER}.querySelector('.shot-title strong').textContent, ${VIEWER}.querySelector('.shot-count').textContent] : null)`;
const ROWS = `[...document.querySelectorAll('.ds-popover-menu:not([hidden]) [role=menuitem]')]`;

async function deleteInViewer(ui: Awaited<ReturnType<typeof drawer>>, from: [string, string], to: [string, string] | null) {
  await ui.until(`JSON.stringify(${SHOWING}) === ${JSON.stringify(JSON.stringify(from))}`, `the viewer shows ${from.join(', ')}`);
  await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
  await ui.until(`${ROWS}.at(-1)?.textContent === 'Delete'`, 'Delete is the last row');
  await ui.press(`${ROWS}.at(-1)`);
  const OK = `document.querySelector('dialog.ask[open] [data-confirm-ok]')`;
  await ui.until(`!!${OK}`, 'the confirmation opens');
  await ui.press(OK);
  if (to) await ui.until(`JSON.stringify(${SHOWING}) === ${JSON.stringify(JSON.stringify(to))}`, `the viewer moves to ${to.join(', ')}`);
  else await ui.until(`!${VIEWER}`, 'the viewer closes');
}

test('Delete in the photo viewer asks first, Cancel keeps the viewer, and the viewer moves on after the first, last and only photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots } = await fixture(t, { photos: ['Lobby', 'Atrium', 'Garden'] });
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.press(tile('Lobby'));
    await ui.until(`JSON.stringify(${SHOWING}) === '["Lobby","1 of 3"]'`);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
    await ui.until(`${ROWS}.length > 0`);
    assert.deepEqual(await ui.evaluate(`${ROWS}.map(row => [row.textContent, row.classList.contains('danger-item')])`), [['Save…', false], ['Delete', true]], 'Delete ends the menu in the danger tone');
    // The pointer rests on Copy image beside the open menu for longer than the tooltip delay.
    await ui.hover(`${VIEWER}.querySelector('button[aria-label="Copy image"]')`);
    await sleep(600);
    assert.equal(await ui.evaluate(`!!document.querySelector('.ds-tooltip')?.isConnected`), false, 'no tooltip covers the open menu');
    await ui.press(`${ROWS}.at(-1)`);
    const CANCEL = `document.querySelector('dialog.ask[open] [data-confirm-cancel]')`;
    await ui.until(`!!${CANCEL}`);
    assert.equal(await ui.evaluate(`(()=>{const r=${CANCEL}.getBoundingClientRect();return !!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('dialog.ask')})()`), true, 'the confirmation is drawn above the viewer');
    await ui.press(CANCEL);
    await ui.until(`!document.querySelector('dialog.ask[open]')`);
    assert.deepEqual([await ui.evaluate(SHOWING), await ui.evaluate(`document.activeElement === ${VIEWER}`), await exists(shots[0].file)], [['Lobby', '1 of 3'], true, true], 'Cancel leaves the viewer on Lobby with focus and keeps the photo');
    await deleteInViewer(ui, ['Lobby', '1 of 3'], ['Atrium', '1 of 2']);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="Next recording"]')`);
    await deleteInViewer(ui, ['Garden', '2 of 2'], ['Atrium', '1 of 1']);
    await deleteInViewer(ui, ['Atrium', '1 of 1'], null);
    for (let i = 0; i < 100 && (await Promise.all(shots.map(shot => exists(shot.file)))).some(Boolean); i++) await sleep(20);
    assert.deepEqual([await Promise.all(shots.map(shot => exists(shot.file))), await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[false, false, false], [], ''], 'all three photos are removed, with no notice');
  });
});

test('a Hands take viewer has Show in folder and Delete, and moves on after the first, last and only take', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch', 'Wave'], legacy: ['Untitled take'] });
  const opened: [string, string | undefined][] = [];
  (panel.panel.screenshotService as unknown as { ports: { openFolder(folder: string, file?: string): Promise<void> } }).ports.openFolder = async (folder, file) => { opened.push([folder, file]); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.press(tile('Pinch'));
    await ui.until(`JSON.stringify(${SHOWING}) === '["Pinch","1 of 3"]'`);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
    await ui.until(`${ROWS}.length > 0`);
    assert.deepEqual(await ui.evaluate(`${ROWS}.map(row => [row.textContent, row.classList.contains('danger-item')])`), [['Show in folder', false], ['Delete', true]]);
    await ui.press(`${ROWS}[0]`);
    for (let i = 0; i < 100 && !opened.length; i++) await sleep(20);
    assert.deepEqual(opened, [[takes[0].folder, takes[0].file]], 'Show in folder opens Pinch\'s own file');
    await deleteInViewer(ui, ['Pinch', '1 of 3'], ['Wave', '1 of 2']);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="Next recording"]')`);
    await deleteInViewer(ui, ['Untitled take', '2 of 2'], ['Wave', '1 of 1']);
    await deleteInViewer(ui, ['Wave', '1 of 1'], null);
    for (let i = 0; i < 100 && (await Promise.all(takes.map(take => exists(take.file)))).some(Boolean); i++) await sleep(20);
    assert.deepEqual([await Promise.all(takes.map(take => exists(take.file))), await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[false, false, false], [], ''], 'all three takes are removed, with no notice');
  });
});
