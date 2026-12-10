import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrationStorage } from '../samples/hand-tracking/calibration-storage.mjs';
const key = 'handtracking.fusion-calibrations.v1';

test('browser storage adapter only updates its snapshot after acknowledged persistence and needs explicit conflict reload', async () => {
  let revision = 'r1', text = 'old', fail = false, reads = 0;
  const storage = calibrationStorage(async (_url: string, options?: any) => {
    if (!options) { reads++; return { revision, values: { [key]: text } }; }
    const body = JSON.parse(options.body); if (fail || body.revision !== revision) throw new Error('Preferences changed; reload');
    text = body.value; revision = 'r2'; return { revision, values: { [key]: text } };
  });
  await storage.prepare(); storage.setItem(key, 'new'); assert.equal(storage.getItem(key), 'old'); await storage.flush(); assert.equal(storage.getItem(key), 'new');
  fail = true; storage.setItem(key, 'failed'); await assert.rejects(storage.flush(), /reload/); assert.equal(text, 'new'); assert.equal(storage.ready, false); assert.throws(() => storage.getItem(key), /reload/);
  fail = false; await storage.prepare(); assert.equal(reads, 2); assert.equal(storage.getItem(key), 'new');
});
