// The small saved picture a Hands tile shows (`<id>.still.json`, beside the take), and the clean-up of the capture journal
// that becomes redundant once a take is published and verified.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseJSON, ordinaryDirectory, hashHandle } from './input-json.mjs';
import { boundedJSON, validateManifest } from './capture-journal.mjs';
import { HAND_BONES, frameQuality, posterIndex } from './skeleton.mjs';
import { presentHands, round } from './frame-table.mjs';
import { PointSampler } from './framing.mjs';

const STILL_BYTES = 64 * 1024, KEEP_TIES = 64;
export const stillPath = raw => raw.replace(/\.json$/, '.still.json');
export const journalDirectory = (root, id) => path.join(root, `.partial-${id}`);
const missing = error => { if (error.code === 'ENOENT') return null; throw error; };
/** What tells one version of a file from another: its size and both of its change times. */
export const identityOf = stat => ({ size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs });
const sameIdentity = (a, b) => ['size', 'mtimeMs', 'ctimeMs'].every(key => a?.[key] === b[key]);
const finiteView = view => view === null || !!view && [view.x0, view.y0].every(Number.isFinite) && Number.isFinite(view.size) && view.size > 0;

/** The saved still when it is well formed and was made from the take file as it is now, otherwise null. */
export async function readStill(raw) {
  const file = stillPath(raw), stat = await fs.lstat(raw).catch(missing), info = await fs.lstat(file).catch(missing);
  if (!stat || !info?.isFile() || info.size > STILL_BYTES) return null;
  try {
    const value = parseJSON(await fs.readFile(file));
    if (value?.version !== 1 || !sameIdentity(value.identity, stat) || !finiteView(value.view) || !Array.isArray(value.hands) && value.hands !== null) return null;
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
 * Collects a tile's picture during the one pass of an open (`openRecording(file, { observe })`): the clearest pose and the
 * framing of every valid joint. Only the best-scoring frames are kept, thinned to a bounded few, because which of them is
 * nearest the middle is known only once the take's length is.
 */
export function stillCollector() {
  const sampler = new PointSampler(); let best = [], bestScore = 0, stride = 1, seen = 0;
  return {
    observe: () => event => {
      const hands = presentHands(event); if (!hands) return;
      for (const hand of hands) for (const point of hand.joints) if (point) sampler.push(point[0], point[1]);
      const frame = { t: event.offsetMs, hands: hands.map(hand => ({ handedness: hand.side, k: hand.joints.map(point => point ? point.map(round) : null), s: round(hand.score) })) };
      const score = frameQuality(frame);
      if (score <= 0 || score < bestScore - 1e-9) return;
      if (score > bestScore + 1e-9) { best = []; bestScore = score; stride = 1; seen = 0; }
      if (seen++ % stride) return;
      best.push(frame);
      if (best.length >= KEEP_TIES * 2) { best = best.filter((_, index) => index % 2 === 0); stride *= 2; }
    },
    result(durationMs) {
      const poster = posterIndex(best, durationMs);
      return { view: sampler.framing(), hands: poster === null ? null : best[poster].hands.map(({ handedness, k }) => ({ handedness: String(handedness), k })) };
    },
  };
}

/**
 * Saves the still `{ view, hands }` for the take whose file had `identity` when it was read. The file is written whole and
 * renamed in, so a half-written still is never seen. `publish` runs the rename where the caller can keep a Delete from
 * interleaving; inside it the take's file must still be the one the still was made from, or nothing is saved. A still that
 * cannot be saved is still returned, so a tile is never refused for it.
 */
export async function writeStill(raw, { view, hands }, identity, publish = work => work()) {
  const value = { version: 1, identity, view, hands }, file = stillPath(raw), temp = `${file}.partial-${randomUUID()}`;
  try {
    await fs.writeFile(temp, JSON.stringify(value) + '\n', { flag: 'wx' });
    await publish(async () => {
      if (!sameIdentity(identity, await fs.lstat(raw))) throw new Error('The take changed while its still was made');
      await fs.rename(temp, file);
    });
  } catch { await fs.rm(temp, { force: true }); }
  return value;
}

/**
 * Removes a take's `.partial-<id>` journal folder once it is redundant: the take was published, its manifest is released
 * and at its last stage, and the manifest's hash is the hash of the file now on disk (`hash`, or a function that works it
 * out, called only when the manifest alone does not rule the folder out). Anything else is left exactly as it is: a live
 * capture or one under recovery (an owner or recovery lock is present), a journal recovery salvaged a torn prefix from,
 * and any folder that cannot be read as a valid journal. Returns whether a folder was removed.
 */
export async function removeVerifiedJournal(root, id, hash) {
  const dir = journalDirectory(root, id);
  if (!await fs.lstat(dir).catch(missing)) return false;
  let manifest;
  try { await ordinaryDirectory(dir); manifest = validateManifest((await boundedJSON(path.join(dir, 'manifest.json'))).value, id); } catch { return false; }
  if (!manifest.released || manifest.recovery || manifest.final?.stage !== 'metadata-published' || /^recovered-prefix/.test(manifest.final.header?.stopReason ?? '')) return false;
  for (const busy of ['owner.json', '.recovery.lock']) if (await fs.lstat(path.join(dir, busy)).catch(missing)) return false;
  if (manifest.final.hash !== (typeof hash === 'function' ? await hash() : hash)) return false;
  await fs.rm(dir, { recursive: true });
  return true;
}
/** The content hash of a take's file, as the reader computes it. */
export async function fileHash(raw) { const handle = await fs.open(raw); try { return await hashHandle(handle, (await handle.stat()).size); } finally { await handle.close(); } }
