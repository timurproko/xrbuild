// The small saved picture a Hands tile shows (`<id>.still.json`, beside the take), and the clean-up of the capture journal
// that becomes redundant once a take is published and verified.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseJSON, ordinaryDirectory } from './input-json.mjs';
import { boundedJSON, validateManifest } from './capture-journal.mjs';
import { HAND_BONES, sampleSkeleton } from './skeleton.mjs';
import { framingOf, readFrameTable } from './frame-table.mjs';

const STILL_BYTES = 64 * 1024;
export const stillPath = raw => raw.replace(/\.json$/, '.still.json');
export const journalDirectory = (root, id) => path.join(root, `.partial-${id}`);
const missing = error => { if (error.code === 'ENOENT') return null; throw error; };

/** The saved still when it is well formed and was made from the take file as it is now, otherwise null. */
export async function readStill(raw) {
  const file = stillPath(raw), stat = await fs.lstat(raw).catch(missing), info = await fs.lstat(file).catch(missing);
  if (!stat || !info?.isFile() || info.size > STILL_BYTES) return null;
  try {
    const value = parseJSON(await fs.readFile(file));
    if (value?.version !== 1 || value.size !== stat.size || !Array.isArray(value.hands) && value.hands !== null) return null;
    if (value.view !== null && !(value.view && ['x0', 'y0', 'size'].every(key => Number.isFinite(value.view[key])))) return null;
    if (value.hands && !value.hands.every(hand => hand && typeof hand.handedness === 'string' && Array.isArray(hand.k) && hand.k.length === 21 && hand.k.every(point => point === null || Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)))) return null;
    return value;
  } catch { return null; }
}
/**
 * The still as a viewer-ready skeleton: one frame, the take's clearest pose, or no frame when no hand was ever visible.
 * `view` is the framing the viewer draws the whole take in, so it can show this pose in place before the frames arrive.
 */
export const stillAnswer = (id, still) => ({ id, bones: HAND_BONES, frames: still.hands ? [{ t: 0, hands: still.hands }] : [], poster: still.hands ? 0 : null, view: still.view });

/**
 * Reads the take for its clearest pose and saves it with the framing of the whole take (`view`, passed when the caller
 * already read the frame table). The file is written whole and renamed in, so a half-written still is never seen.
 */
export async function writeStill(raw, reader, view) {
  const skeleton = await sampleSkeleton(reader), size = (await fs.lstat(raw)).size;
  if (view === undefined) view = framingOf(await readFrameTable(reader));
  const value = { version: 1, size, view, hands: skeleton.poster === null ? null : skeleton.frames[skeleton.poster].hands.map(({ handedness, k }) => ({ handedness: String(handedness), k })) };
  const file = stillPath(raw), temp = `${file}.partial-${randomUUID()}`;
  try { await fs.writeFile(temp, JSON.stringify(value) + '\n', { flag: 'wx' }); await fs.rename(temp, file); }
  catch (error) { await fs.rm(temp, { force: true }); throw error; }
  return value;
}

/**
 * Removes a take's `.partial-<id>` journal folder once it is redundant: the take was published, its manifest is released
 * and at its last stage, and the manifest's hash is the hash of the file now on disk. Anything else (a live capture, a
 * take recovery still has to assemble) is left exactly as it is. Returns whether a folder was removed.
 */
export async function removeVerifiedJournal(root, id, hash) {
  const dir = journalDirectory(root, id);
  if (!await fs.lstat(dir).catch(missing)) return false;
  await ordinaryDirectory(dir);
  const manifest = validateManifest((await boundedJSON(path.join(dir, 'manifest.json'))).value, id);
  if (!manifest.released || manifest.final?.stage !== 'metadata-published' || manifest.final.hash !== hash) return false;
  await fs.rm(dir, { recursive: true });
  return true;
}
