import assert from 'node:assert/strict';
import test from 'node:test';
import { rebuildReads, rebuildRunning } from '../ui/shared/models/plugin-rebuild.ts';

test('a plugin list read while a Rebuild runs stays Refreshing until a list read after it is shown', () => {
  const jobs = new Map<number, { kind: string; state: string }>();
  const reads = rebuildReads(() => rebuildRunning(jobs.values()));
  assert.equal(reads.refreshing(), false);
  jobs.set(1, { kind: 'host-rebuild', state: 'queued' });
  assert.equal(reads.refreshing(), false, 'a queued rebuild has changed nothing yet');
  jobs.set(1, { kind: 'host-rebuild', state: 'running' });
  assert.equal(reads.refreshing(), true);
  const during = reads.begin();
  during();
  jobs.set(1, { kind: 'host-rebuild', state: 'done' });
  assert.equal(reads.refreshing(), true, 'the list shown was read while the rebuild ran');
  const after = reads.begin();
  after();
  assert.equal(reads.refreshing(), false);
  // A read begun before the rebuild whose answer comes while it runs may already lack a plugin.
  const before = reads.begin();
  jobs.set(2, { kind: 'update', state: 'running' });
  before();
  jobs.set(2, { kind: 'update', state: 'failed' });
  assert.equal(reads.refreshing(), true);
});
