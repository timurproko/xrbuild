import assert from 'node:assert/strict';
import { writeSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { RecordingLibrary, handsPlace, LIBRARY_LOCK } from '../library.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { removeVerifiedJournal } from '../take-still.mjs';

// The parent supplies a disposable home and waits for this child to exit without running any finally blocks.
const [home, phase, id] = process.argv.slice(2);
const library = new RecordingLibrary(phase === 'delete-committed' ? handsPlace(home) : home);
const { raw, meta } = library.paths(id), dir = path.join(library.root, `.partial-${id}`), rename = fs.rename;
fs.rename = async (from, to) => {
  const result = await rename(from, to);
  if ((phase === 'delete-between' && from === raw) || (phase === 'delete-committed' && from === meta)) {
    writeSync(1, to.slice(from.length));
    process.exit(0);
  }
  if (phase === 'recover-journal' && to === path.join(dir, 'manifest.json')) process.exit(0);
  return result;
};
if (phase === 'delete-between') {
  // Use the pre-transaction-note lock format to exercise a Delete already interrupted before upgrade.
  const locked = library.locked.bind(library);
  library.locked = (work, create, take) => locked(work, create, take);
}
if (phase.startsWith('delete-')) await library.edit('delete', await library.entry(id));
if (phase === 'recover-journal') {
  const open = fs.open;
  fs.open = async (file, flags, ...rest) => {
    if (file === path.join(dir, '.recovery.lock') && flags === 'wx') {
      const lock = JSON.parse(await fs.readFile(path.join(library.root, LIBRARY_LOCK), 'utf8'));
      assert.equal(lock.id, id);
      assert.equal(lock.owner.pid, process.pid, 'recovery holds the library lock before claiming the journal');
    }
    return open(file, flags, ...rest);
  };
  await recoverCapture(home, id);
}
if (phase === 'clean-journal') {
  fs.rename = async (from, to) => { if (from === dir) process.exit(0); return rename(from, to); };
  await removeVerifiedJournal(library.root, id, { raw });
}
throw new Error(`Storage exit point was not reached: ${phase}`);
