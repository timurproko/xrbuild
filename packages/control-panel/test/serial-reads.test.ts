import assert from 'node:assert/strict';
import test from 'node:test';
import { serialReads } from '../ui/shared/models/serial-reads.ts';

/** A project-list read the test ends by hand, as the panel's answer arriving. */
function reads() {
  const started: { afterDiscovery: boolean; finish(): void }[] = [];
  const read = serialReads((afterDiscovery: boolean) => new Promise<void>(finish => { started.push({ afterDiscovery, finish }); }), (queued, added) => queued || added);
  return { started, read };
}

// Every promise callback waiting now has run once this resolves.
const drained = () => new Promise(resolve => setImmediate(resolve));

// The CI flake where Publish, pressed right after Unpublish, sent its request 4 to 8 s after the click: its fresh project
// read waited for every reload the Unpublish scheduled afterwards.
test('a call during a read gets the next read and is not held by calls made after it', async () => {
  const { started, read } = reads();
  void read(false);
  let publishRead = false;
  const publish = read(false).then(() => { publishRead = true; });
  started[0].finish();
  await drained();
  assert.equal(publishRead, false, 'the read in progress began before the call, so it cannot answer it');
  assert.equal(started.length, 2);
  const reload = read(false);
  started[1].finish();
  await drained();
  assert.equal(publishRead, true, 'a reload called afterwards does not hold it');
  assert.equal(started.length, 3, 'the reload called afterwards has its own read');
  started[2].finish();
  await reload;
});

// The same flake: an Unpublish's reloads and status events each started a project read before Publish's own.
test('calls during one read share the next read, which keeps the plugin discovery reload', async () => {
  const { started, read } = reads();
  void read(false);
  const calls = [read(false), read(true), read(false)];
  started[0].finish();
  await drained();
  assert.deepEqual(started.map(entry => entry.afterDiscovery), [false, true], 'three calls, one read, asking after discovery');
  started[1].finish();
  await Promise.all(calls);
});
