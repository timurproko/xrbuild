import assert from 'node:assert/strict';
import test from 'node:test';
import { serialReads } from '../ui/shared/models/serial-reads.ts';

/** A project-list read the test ends by hand, as the panel's answer arriving; `dropped` is set when it is to show nothing. */
function reads() {
  const started: { afterDiscovery: boolean; dropped: boolean; finish(): void }[] = [];
  const list = serialReads((afterDiscovery: boolean) => new Promise<void>(finish => { started.push({ afterDiscovery, dropped: false, finish }); }),
    (queued, added) => queued || added, () => { started[started.length - 1].dropped = true; });
  return { started, list };
}

// Every promise callback waiting now has run once this resolves.
const drained = () => new Promise(resolve => setImmediate(resolve));

// The CI flake where Publish, pressed right after Unpublish, sent its request 4 to 8 s after the click: its fresh project
// read waited for every reload the Unpublish's timers and status events started afterwards.
test('a read for a change waits for the read in progress and the next one, not for reloads asked after it', async () => {
  const { started, list } = reads();
  void list.inBackground(false);
  let publishRead = false;
  const publish = list.afterChange(false).then(() => { publishRead = true; });
  started[0].finish();
  await drained();
  assert.equal(publishRead, false, 'the read in progress began before the call, so it cannot answer it');
  assert.equal(started.length, 2);
  const reload = list.inBackground(false);
  started[1].finish();
  await drained();
  assert.equal(publishRead, true, 'a reload asked afterwards does not hold it');
  assert.deepEqual(started.map(read => read.dropped), [true, false, false], 'only the change drops a read');
  started[2].finish();
  await Promise.all([publish, reload]);
});

// The same flake: an Unpublish's reloads and status events each started a project read before Publish's own.
test('calls during one read share the next read, which keeps the plugin discovery reload', async () => {
  const { started, list } = reads();
  void list.inBackground(false);
  const calls = [list.inBackground(false), list.inBackground(true), list.afterChange(false)];
  started[0].finish();
  await drained();
  assert.deepEqual(started.map(read => read.afterDiscovery), [false, true], 'three calls, one read, asking after discovery');
  started[1].finish();
  await Promise.all(calls);
});

// A CI failure of this change's first version: the package version field showed the version from before its save, put
// back by a project read answered while the save was being written.
test('a change drops the read in progress, whose callers get the next read', async () => {
  const { started, list } = reads();
  let reloadRead = false;
  const reload = list.inBackground(false).then(() => { reloadRead = true; });
  const saved = list.afterChange(false);
  assert.equal(started[0].dropped, true, 'the read under way may predate the save, so it shows nothing');
  started[0].finish();
  await drained();
  assert.equal(reloadRead, false, 'the dropped read answers nobody');
  assert.equal(started.length, 2);
  started[1].finish();
  await Promise.all([reload, saved]);
  assert.equal(started[1].dropped, false);
});
