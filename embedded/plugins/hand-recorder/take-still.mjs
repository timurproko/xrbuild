// The small saved picture a Hands tile shows (`<id>.still.json`, beside the take), and the clean-up of the capture journal
// that becomes redundant once a take is published and verified.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseJSON, ordinaryDirectory, hashHandle } from './input-json.mjs';
import { demand, INPUT_LIMITS } from './input-format.mjs';
import { boundedJSON, validateManifest } from './capture-journal.mjs';
import { HAND_BONES, frameQuality, posterIndex } from './skeleton.mjs';
import { presentHands, round } from './frame-table.mjs';
import { PointSampler } from './framing.mjs';

const STILL_BYTES = 64 * 1024, KEEP_TIES = 64;
export const stillPath = raw => raw.replace(/\.(json|xrtake)$/, '.still.json');
export const journalDirectory = (root, id) => path.join(root, `.partial-${id}`);
const missing = error => { if (error.code === 'ENOENT') return null; throw error; };
/** What tells one version of a file from another: where it is stored, its size and both of its change times. */
export const identityOf = stat => ({ dev: stat.dev, ino: stat.ino, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs });
const KEYS = ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'], sameIdentity = (a, b, keys = KEYS) => !!a && keys.every(key => a[key] === b[key]);
// What decides that a claim or a folder is ours is read as bigints: a Windows file ID has 64 bits, and two IDs that differ only beyond
// a number's 53 bits read as the same number. A proof saved as numbers by an earlier version is still compared as it was saved.
const BIG = { bigint: true }, savedAs = (kept, id) => typeof kept === 'string' ? kept === String(id) : kept === Number(id);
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
    // The take may have changed while the sidecar was being read; the answer is only ever of the take as it is now.
    if (!sameIdentity(identityOf(stat), await fs.lstat(raw).catch(() => ({})))) return null;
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

/** The identity of `now` when it is the file a reader `verified`, otherwise null. */
export function boundIdentity(verified, now) { return sameIdentity(verified, now) ? identityOf(now) : null; }
/** The take changed, or is gone, between being read and its still being saved: the pose read is not the take's. */
export class TakeChangedError extends Error {}

/** The pose cut to the hands that fit the size a reader accepts: a frame may hold up to 255 hands, a tile's picture need not. */
function fitted(value) {
  let hands = value.hands;
  while (hands?.length && Buffer.byteLength(JSON.stringify({ ...value, hands })) > STILL_BYTES - 1024) hands = hands.slice(0, Math.floor(hands.length / 2));
  return hands?.length || value.hands === null ? { ...value, hands } : { ...value, hands: null };
}

/**
 * Saves the still `{ view, hands }` for the take a reader `verified` (device, file number, size, modification and change
 * and change time). The file is written whole and renamed in, so a half-written still is never seen. `publish` runs this where the
 * caller can keep a Delete from interleaving; inside it the take's file must still be the verified one, and the still is
 * stamped with the identity found there. A take that changed or is gone throws `TakeChangedError`, so its old pose is never
 * shown as the take's. A still that merely cannot be written is still returned, so a tile is never refused for it.
 */
export async function writeStill(raw, { view, hands }, verified, publish = work => work()) {
  const file = stillPath(raw), temp = `${file}.partial-${randomUUID()}`; let value = fitted({ version: 1, identity: null, view, hands });
  try {
    await publish(async () => {
      const now = await fs.lstat(raw).catch(() => null), bound = now && boundIdentity(verified, now);
      if (!bound) throw new TakeChangedError('The take changed while its still was made');
      value = { ...value, identity: bound };
      await fs.writeFile(temp, JSON.stringify(value) + '\n', { flag: 'wx' });
      await fs.rename(temp, file);
    });
    const after = await fs.lstat(raw).catch(() => null);
    if (!after || !boundIdentity(verified, after)) throw new TakeChangedError('The take changed while its still was made');
  } catch (error) {
    await fs.rm(temp, { force: true });
    if (error instanceof TakeChangedError) throw error;
    // Whatever kept the write from running (a Delete that won the library lock, a sidecar that cannot be written), a pose is
    // answered only while the take on disk is still the one it was read from.
    const now = await fs.lstat(raw).catch(() => null);
    if (!now || !boundIdentity(verified, now)) throw new TakeChangedError('The take changed while its still was made');
  }
  return value;
}

const removals = new Map();
/**
 * Removes a take's `.partial-<id>` journal folder once it is redundant: the take was published, its manifest is released
 * and at its last stage, and the manifest's hash is the hash of the file now on disk (`hash` when `identity` is the file's
 * identity as it is now, otherwise worked out from the file). Anything else is left exactly as it is: a live capture or one
 * under recovery (an owner or recovery lock is present), a journal recovery salvaged a torn prefix from, and any folder
 * that cannot be read as a valid journal. Removals of one folder run one after another, so a Delete never meets a tile's
 * clean-up half way. Returns whether a folder was removed.
 */
export function removeVerifiedJournal(root, id, args) {
  const dir = journalDirectory(root, id), before = removals.get(dir) ?? Promise.resolve();
  const run = before.catch(() => {}).then(() => removeOnce(root, id, args));
  removals.set(dir, run);
  const done = () => { if (removals.get(dir) === run) removals.delete(dir); };
  run.then(done, done);
  return run;
}
async function removeOnce(root, id, { raw, hash = null, identity = null, meta = null }) {
  const dir = journalDirectory(root, id), lockFile = path.join(dir, '.recovery.lock');
  await sweepRetired(root, id);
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
  let held;
  try { lock = await fs.open(lockFile, 'wx'); held = await lock.stat(BIG); } catch { await lock?.close(); return false; }
  // Only the claim file this clean-up created is ever removed: a claim at the same name in a folder that replaced this one belongs to someone else.
  const release = async () => {
    const now = await fs.lstat(lockFile, BIG).catch(() => null);
    if (now && now.dev === held.dev && now.ino === held.ino) await fs.rm(lockFile, { force: true });
  };
  // The folder that holds the claim is the one everything below is verified about; a folder put at the name later is another one.
  let claimed = null;
  try { claimed = await fs.lstat(dir, BIG); } catch { await lock.close(); await release(); return false; }
  let redundant = false, digest = null, verifiedRaw = null, orphan = false;
  try {
    const again = await eligible().catch(() => null);
    if (!again || again.snapshot !== first.snapshot) return false;
    const stat = await fs.lstat(raw).catch(missing);
    // A take deleted by an older version leaves its released journal: with the take and its metadata both gone it is redundant. A lone missing file is not.
    if (!stat) { orphan = redundant = meta !== null && !await fs.lstat(meta).catch(missing); digest = again.manifest.final.hash; if (!redundant) return false; }
    else {
      const known = hash !== null && sameIdentity(identity, stat) ? hash : await fileHash(raw);
      digest = known; verifiedRaw = identityOf(stat); redundant = again.manifest.final.hash === known && sameIdentity(verifiedRaw, await fs.lstat(raw).catch(() => ({}))); }
  } finally { await lock.close(); if (!redundant) await release(); }
  if (!redundant) return false;
  // The claim file stays in the folder, so it is held until the folder leaves its recoverable name in one step; only the
  // renamed folder is then deleted, which can fail or stop half way without recovery ever seeing it.
  const retired = path.join(retiredRoot(root), `${id}-${randomUUID()}`);
  // The proof that this copy was retired as redundant is written first and kept beside it, never inside it, where a partial removal could take it.
  try {
    await ordinaryDirectory(retiredRoot(root), true);
    await fs.writeFile(proofOf(retired), JSON.stringify({ version: 1, id, hash: digest, dev: String(claimed.dev), ino: String(claimed.ino) }), { flag: 'wx' });
    // Checked last, after the slow steps: the folder is still the claimed one and the raw file is still the one that was hashed.
    const rawNow = orphan ? null : await fs.lstat(raw), now = await fs.lstat(dir, BIG);
    demand(claimed.isDirectory() && !claimed.isSymbolicLink() && now.isDirectory() && !now.isSymbolicLink() && now.dev === claimed.dev && now.ino === claimed.ino, 'Journal folder changed after it was verified');
    if (orphan) demand(!await fs.lstat(raw).catch(missing) && !await fs.lstat(meta).catch(missing), 'Recording appeared after it was verified');
    else demand(sameIdentity(verifiedRaw, rawNow), 'Recording changed after it was verified');
    await fs.rename(dir, retired);
  } catch (error) { await fs.rm(proofOf(retired), { force: true }); await release(); throw error; }
  // A removal that fails leaves the copy where only this code looks, and the next clean-up of the take finishes it.
  await removeOwned(retired, id);
  return true;
}
const retiredRoot = root => path.join(root, '.retired');
const PROOF = '.retired.json', proofOf = copy => `${copy}${PROOF}`;
/**
 * Removes a retired copy only while it is the very directory its proof file names: an ordinary directory whose device and inode are
 * the ones recorded when it was retired, which survive a removal that stopped half way. A folder moved into the name later, or a
 * proof that cannot be read, authorizes nothing.
 */
async function removeOwned(copy, id) {
  const proofFile = proofOf(copy), proof = await fs.lstat(proofFile).catch(missing);
  if (!proof?.isFile() || proof.size > 1024) return;
  let value; try { value = (await boundedJSON(proofFile, 1024)).value; } catch { return; }
  // The directory is looked at only after the proof is read, and removed with nothing awaited in between.
  const stat = await fs.lstat(copy, BIG).catch(missing);
  if (!stat) { await fs.rm(proofFile, { force: true }); return; }
  const owned = value?.version === 1 && value.id === id && typeof value.hash === 'string' && stat.isDirectory() && !stat.isSymbolicLink() && savedAs(value.dev, stat.dev) && savedAs(value.ino, stat.ino);
  if (owned) { await fs.rm(copy, { recursive: true, force: true }); await fs.rm(proofFile, { force: true }); }
}
/** Finishes the removal of this take's own retired journal copies, which live only in the folder this code retires them into. */
async function sweepRetired(root, id) {
  const own = new RegExp(`^${id}-[0-9a-f-]{36}$`), folder = retiredRoot(root);
  try { await ordinaryDirectory(folder); } catch { return; }
  const copies = new Set((await fs.readdir(folder).catch(missing) ?? []).map(name => name.endsWith(PROOF) ? name.slice(0, -PROOF.length) : name).filter(name => own.test(name)));
  for (const name of copies) await removeOwned(path.join(folder, name), id);
}
/**
 * The content hash of a take's file and the identity it had, read through one open handle: the file must be a regular file
 * within the intake bound, the handle must be the file at the path, and it must not have changed while it was read.
 */
export async function pinnedRead(raw) {
  const named = await fs.lstat(raw);
  demand(named.isFile() && !named.isSymbolicLink() && named.nlink === 1 && named.size <= INPUT_LIMITS.bytes, 'Recording is not the expected file');
  const handle = await fs.open(raw, 'r');
  try {
    const before = await handle.stat();
    demand(before.isFile() && before.nlink === 1 && sameIdentity(identityOf(named), before), 'Recording is not the expected file');
    const hash = await hashHandle(handle, before.size), after = await handle.stat(), atPath = await fs.lstat(raw);
    demand(sameIdentity(identityOf(before), after) && sameIdentity(identityOf(after), atPath), 'Recording changed while it was read');
    return { hash, identity: identityOf(after) };
  } finally { await handle.close(); }
}
/** The content hash of a take's file, as the reader computes it. */
export async function fileHash(raw) { return (await pinnedRead(raw)).hash; }
