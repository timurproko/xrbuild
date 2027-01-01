// The Recordings drawer over a disposable workspace and user folder, for the drawer and viewer browser tests: real photo
// files and Hands takes as the panel and the Recorder write them, and the drawer opened with real presses.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { decodeMessage, type HandsMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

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
type Rgba = [number, number, number, number];
/** A real PNG with one colour and alpha per column. */
function png(width: number, height: number, column: (x: number) => Rgba): Buffer {
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const row = Buffer.alloc(1 + width * 4);
  for (let x = 0; x < width; x++) row.set(column(x), 1 + x * 4);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}
const RED: Rgba = [255, 0, 0, 255], BLUE: Rgba = [0, 0, 255, 255], CLEAR: Rgba = [0, 0, 0, 0];
type PhotoKind = 'single' | 'stereo' | 'transparent';
/**
 * A photo as a run writes it, 640 x 360 per eye as on a desktop run. A stereo photo holds the left eye (red) and the right
 * eye (blue) side by side. A transparent one has no background, as a headset's app layer has: the left eye fills its
 * half, and the right eye only the band from 40 % to 70 % of its width.
 */
export function photoFile(kind: PhotoKind): Buffer {
  if (kind === 'single') return png(640, 360, x => x < 320 ? RED : BLUE);
  if (kind === 'stereo') return png(1280, 360, x => x < 640 ? RED : BLUE);
  return png(1280, 360, x => x < 640 ? RED : x >= 640 + 256 && x < 640 + 448 ? BLUE : CLEAR);
}

/**
 * A Hands take as the Recorder writes it, as a version 3 JSON input session. By default it is one second long with three provider
 * frames (at 0, 400 and 800 ms); any other `frames` makes a take of that many frames 5 ms apart, lasting `frames * 5` ms.
 */
/** Where the hand is in the last tenth of a take made with a frame count other than three. */
export const LATER_HAND: [number, number, number] = [0.15, 0, 0.2];
const takeDurationMs = (frames: number) => frames === 3 ? 1000 : frames * 5;
function takeDocument(id: string, createdUtc: string, frames = 3) {
  const offsets = frames === 3 ? [0, 400, 800] : Array.from({ length: frames }, (_, i) => i * 5), durationMs = takeDurationMs(frames);
  // A longer take ends with the hand moved aside, so a viewer that holds the first pose or draws the wrong frames shows it.
  const handAt = (i: number): [number, number, number] => frames !== 3 && i >= frames * 0.9 ? LATER_HAND : [0, 0, 0.2];
  const events = offsets.map((offsetMs, i) => {
    const frame = decodeMessage(handsMessage([{ id: 1, at: handAt(i) }], 1000 + offsetMs, i + 1)) as HandsMessage;
    return { trackId: 'hands', trackSequence: i + 1, clipSequence: i + 1, offsetMs, sourceSequence: i + 1, clocks: { captureMs: frame.captureTimeMs, publishMs: frame.hostTimeMs, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'publication', sample: { sequence: i + 1, captureTimeMs: frame.captureTimeMs, publishTimeMs: frame.hostTimeMs, frame } } };
  });
  return { kind: 'xrbuild-input-session', version: 3, id, createdUtc, durationMs, complete: true, stopReason: 'user', integrity: { endMs: durationMs, reason: null }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 }, tracks: [{ trackId: 'hands', kind: 'hands', schema: { id: 'provider-hands-v1', version: 1 }, source: { owner: 'fixture', id: 'hands', sourceEpoch: 'source', trackEpoch: 'track' }, capture: { stage: 'provider-publication', fidelity: 'provider-published' }, units: 'panel-metres:x-right,y-up,z-viewer', clock: { domain: 'synthetic-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: { known: false }, bounds: { eventBytes: 2097152, stateItems: 255, textBytes: 0 }, events }] };
}

/**
 * Writes a version 3 Hands take as the Recorder saves it, beside its metadata. By default (`frames` 3) it lasts one second;
 * any other `frames` makes a take of that many frames 5 ms apart with the hand moved aside in its last tenth, and the metadata's duration and Out equal the document's.
 * A `current` take carries the kinds and platform newer takes record; an older one has neither.
 */
export async function writeHandsTake(folder: string, name: string, createdUtc: string, current: boolean, frames = 3): Promise<{ id: string; file: string }> {
  const id = randomUUID(), file = path.join(folder, `${id}.json`);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(file, JSON.stringify(takeDocument(id, createdUtc, frames)));
  await fs.writeFile(path.join(folder, `${id}.meta.json`), JSON.stringify({ version: 1, id, name, duration: takeDurationMs(frames) / 1000, in: 0, out: takeDurationMs(frames) / 1000, createdUtc, ...(current ? { kinds: ['hands'], platform: 'desktop' } : {}) }, null, 2) + '\n');
  return { id, file };
}

/** Before any page opens: a known disposable Hands take in the panel's configured recordings root must be the Recorder's only entry, so a Recorder reading another library cannot pass; the take is then removed, leaving the root empty. */
export async function assertOwnRecordingsOnly(panel: ReturnType<typeof createServer>) {
  const root = panel.panel.recordingsUserRoot, entries = async () => (await panel.panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as { entries: { id: string }[] } | undefined)?.entries.map(entry => entry.id);
  assert.ok(root, 'the panel has a configured recordings root');
  const seeded = await writeHandsTake(path.join(root, 'recordings', 'hands'), 'Own check take', new Date(Date.now() - 60000).toISOString(), true);
  await panel.panel.extensions.refresh();
  assert.deepEqual(await entries(), [seeded.id], 'the Recorder reads only the recordings root the panel was given');
  await Promise.all([seeded.file, seeded.file.replace(/\.json$/, '.meta.json')].map(file => fs.rm(file)));
  await panel.panel.extensions.refresh();
  assert.deepEqual(await entries(), [], 'the checked take is gone and the root is empty again');
}

/** `at` is when it was made, in epoch milliseconds. */
export interface Seeded { id: string; name: string; folder: string; file: string; at: number }
interface Recordings { photos?: (string | { name: string; kind: PhotoKind })[]; legacy?: string[]; user?: string[]; large?: { name: string; frames: number } }
/**
 * A panel over a disposable workspace and user folder holding the named photos and takes. Older takes sit in the
 * workspace's flat `recordings` folder with metadata from before platforms were recorded; newer ones in the user folder's
 * `recordings/hands`. The Recorder binds to the temporary user folder, so only these takes are ever listed or deleted.
 */
export async function fixture(t: TestContext, { photos = [], legacy = [], user = [], large }: Recordings) {
  const root = await temporaryDirectory(t, { prefix: 'rec-delete' }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const recordingsRoot = await temporaryDirectory(t, { prefix: 'rec-delete-profile' });
  const takes: Seeded[] = [];
  const seedTake = async (name: string, folder: string, at: number, current: boolean, frames = 3) => {
    const { id, file } = await writeHandsTake(folder, name, new Date(at).toISOString(), current, frames);
    takes.push({ id, name, folder, file, at });
  };
  let at = Date.now() - 1000;
  for (const name of user) await seedTake(name, path.join(recordingsRoot, 'recordings', 'hands'), at -= 60000, true);
  if (large) await seedTake(large.name, path.join(recordingsRoot, 'recordings', 'hands'), at -= 60000, true, large.frames);
  for (const name of legacy) await seedTake(name, path.join(workspace, 'recordings'), at -= 60000, false);
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port, recordingsRoot });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await panel.panel.extensions.refresh();
  const listed = await panel.panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as { entries: { id: string }[] };
  assert.deepEqual(listed.entries.map(e => e.id).sort(), takes.map(take => take.id).sort(), 'the Recorder lists only the disposable takes');
  const store = panel.panel.screenshots;
  const shots: Seeded[] = [];
  for (const spec of photos) {
    const { name, kind } = typeof spec === 'string' ? { name: spec, kind: 'single' as const } : spec;
    const takenAt = at -= 60000, shot = await store.begin('sample', 'station', 'png', new Date(takenAt));
    await fs.writeFile(shot.target, photoFile(kind));
    const record = await store.commit({ ...shot, app: 'sample', appName: name, platform: 'station', layout: kind === 'single' ? 'single' : 'sbs', takenAt });
    shots.push({ id: record.id, name, folder: path.dirname(shot.target), file: shot.target, at: takenAt });
  }
  return { panel, workspace, takes, shots };
}

export const TILES = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
export const NAMES = `[...document.querySelectorAll('${TILES}')].map(t => t.querySelector('.ds-media-card-name')?.textContent)`;
export const tile = (name: string) => `[...document.querySelectorAll('${TILES}')].find(t => t.querySelector('.ds-media-card-name')?.textContent === ${JSON.stringify(name)})`;
export const NOTICE = `(document.querySelector('.ds-toasts')?.textContent ?? '')`;
export const exists = (file: string) => fs.access(file).then(() => true, () => false);
export type Session = Parameters<Parameters<typeof withBrowser>[0]>[0];

/** The drawer open with every tile drawn, and real presses through the browser's input pipeline. */
export async function drawer({ navigate, evaluate, send }: Session, url: string, count: number) {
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
  /** `beforeConfirm` runs while the confirmation is open, after the person chose Delete and before they confirm it. */
  const remove = async (name: string, beforeConfirm?: () => Promise<void>) => {
    await choose(name, 'Delete');
    await until(`!!${OK}`, `the Delete dialog opens for ${name}`);
    await beforeConfirm?.();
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

/** A picture of the page for the evidence folder when one is set, at 1280 wide and with `narrow` again at 420; the pointer rests on `pointer` (a selector) or the page's middle (true) so hover-only parts are drawn. */
export async function evidencePicture({ send, evaluate }: { send(method: string, params?: object): Promise<any>; evaluate(expression: string): Promise<any> }, name: string, { narrow = false, pointer = '' as string | true } = {}) {
  const dir = process.env.XRB_EVIDENCE_DIR;
  if (!dir) return;
  const resize = async (width: number) => { await send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false }); await sleep(400); };
  const take = async (suffix: string, width: number) => {
    if (pointer) {
      const at = pointer === true ? { x: width / 2, y: 400 } : await evaluate(`(() => { const r = document.querySelector('${pointer}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
    await fs.writeFile(path.join(dir, `${name}${suffix}.png`), Buffer.from(data, 'base64'));
  };
  await take('', 1280);
  if (!narrow) return;
  await resize(420);
  await take('-narrow', 420);
  await resize(1280);
}

/** A panel serving one app ("Sample") over a disposable workspace and recordings root, with its own recordings verified; closed with the test. */
export async function panelOverSampleApp(t: TestContext, prefix: string) {
  const root = await temporaryDirectory(t, { prefix }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port, recordingsRoot: await temporaryDirectory(t, { prefix: `${prefix}-profile` }) });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  // Registered before the isolation check, so a failing check never leaves the listener open; close() is safe to call again from a caller's own teardown.
  onTeardown(t, () => panel.close());
  await assertOwnRecordingsOnly(panel);
  return panel;
}
