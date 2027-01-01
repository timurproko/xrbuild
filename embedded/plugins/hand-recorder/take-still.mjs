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
/** What tells one version of a file from another: where it is stored, its size and both of its change times. */
export const identityOf = stat => ({ dev: stat.dev, ino: stat.ino, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs });
const KEYS = ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'], sameIdentity = (a, b, keys = KEYS) => !!a && keys.every(key => a[key] === b[key]);
const finiteView = view => view === null || !!view && [view.x0, view.y0].every(Number.isFinite) && Number.isFinite(view.size) && view.size > 0;

/** The saved still when it is well formed and was made from the take file as it is now, otherwise null. */
export async function readStill(raw) {
  const file = stillPath(raw), stat = await fs.lstat(raw).catch(missing), info = await fs.lstat(file).catch(missing);
  if (!stat || !info?.isFile() || info.size > STILL_BYTES) return null;
  try {
    // The bound is enforced on the bytes read, from the one open that reads them.
    const handle = await fs.open(file, 'r'); let bytes;
    try {
      const { size } = await handle.stat(); if (size > STILL_BYTES) return null;
      bytes = Buffer.alloc(size); const { bytesRead } = await handle.read(bytes, 0, size, 0); if (bytesRead !== size) return null;
    } finally { await handle.close(); }
    const value = parseJSON(bytes);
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

/** The pose cut to the hands that fit the size a reader accepts: a frame may hold up to 255 hands, a tile's picture need not. */
function fitted(value) {
  let hands = value.hands;
  while (hands?.length && Buffer.byteLength(JSON.stringify({ ...value, hands })) > STILL_BYTES - 1024) hands = hands.slice(0, Math.floor(hands.length / 2));
  return hands?.length || value.hands === null ? { ...value, hands } : { ...value, hands: null };
}

/**
 * Saves the still `{ view, hands }` for the take a reader `verified` (device, file number, size, modification and change
 * time; `relinked` leaves the change time out, for a file hard-linked into place after it was read, which changes only
 * that). The file is written whole and renamed in, so a half-written still is never seen. `publish` runs this where the
 * caller can keep a Delete from interleaving; inside it the take's file must still be the verified one, and the still is
 * stamped with the identity found there, or nothing is saved. A still that cannot be saved is still returned, so a tile is
 * never refused for it.
 */
export async function writeStill(raw, { view, hands }, verified, publish = work => work(), { relinked = false } = {}) {
  const file = stillPath(raw), temp = `${file}.partial-${randomUUID()}`; let value = fitted({ version: 1, identity: null, view, hands });
  try {
    await publish(async () => {
      const now = await fs.lstat(raw);
      if (!sameIdentity(verified, now, relinked ? KEYS.slice(0, 4) : KEYS)) throw new Error('The take changed while its still was made');
      value = { ...value, identity: identityOf(now) };
      await fs.writeFile(temp, JSON.stringify(value) + '\n', { flag: 'wx' });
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
export async function removeVerifiedJournal(root, id, { raw, hash = null, identity = null }) {
  const dir = journalDirectory(root, id), lockFile = path.join(dir, '.recovery.lock');
  if (!await fs.lstat(dir).catch(missing)) return false;
  const eligible = async () => {
    const { value, hash: snapshot } = await boundedJSON(path.join(dir, 'manifest.json')), manifest = validateManifest(value, id);
    if (!manifest.released || manifest.recovery || manifest.final?.stage !== 'metadata-published' || /^recovered-prefix/.test(manifest.final.header?.stopReason ?? '')) return null;
    if (await fs.lstat(path.join(dir, 'owner.json')).catch(missing)) return null;
    return { manifest, snapshot };
  };
  let first, lock = null;
  try { await ordinaryDirectory(dir); first = await eligible(); } catch { return false; }
  if (!first) return false;
  try { lock = await fs.open(lockFile, 'wx'); } catch { return false; }
  try {
    const again = await eligible().catch(() => null);
    if (!again || again.snapshot !== first.snapshot) return false;
    const stat = await fs.lstat(raw).catch(missing);
    if (!stat) return false;
    const known = hash !== null && sameIdentity(identity, stat) ? hash : await fileHash(raw);
    if (again.manifest.final.hash !== known || !sameIdentity(identityOf(stat), await fs.lstat(raw).catch(() => ({})))) return false;
    await lock.close(); lock = null;
    // A folder that cannot be removed must not keep our claim, which recovery would take for another owner's.
    for (let attempt = 1; ; attempt++) {
      try { await fs.rm(dir, { recursive: true, force: true }); break; }
      catch (error) {
        if (!await fs.lstat(dir).catch(missing)) break;
        if (attempt === 3) { await fs.rm(lockFile, { force: true }); throw error; }
      }
    }
    return true;
  } finally { if (lock) { await lock.close(); await fs.rm(lockFile, { force: true }); } }
}
/** The content hash of a take's file, as the reader computes it. */
export async function fileHash(raw) { const handle = await fs.open(raw); try { return await hashHandle(handle, (await handle.stat()).size); } finally { await handle.close(); } }
