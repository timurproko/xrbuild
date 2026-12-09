import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PreparationList, type Preparation, type PreparationRequest } from '../src/preparations.ts';

function entry(id: string, state: { ready: boolean; calls: string[] }, options: Partial<Preparation<string[]>> = {}): Preparation<string[]> {
  return {
    id, label: id,
    check: async () => state.ready ? { ready: true } : { ready: false, reason: `${id} is not ready` },
    preparedBy: () => true,
    prepare: async (_request, log) => { state.calls.push(id); log.push(id); state.ready = true; },
    ...options,
  };
}

test('pending lists every entry that is not ready, in list order, and prepare runs only those', async () => {
  const calls: string[] = [], log: string[] = [];
  const a = { ready: false, calls }, b = { ready: true, calls }, c = { ready: false, calls };
  const list = new PreparationList([entry('a', a), entry('b', b), entry('c', c)]);
  const request: PreparationRequest = { action: 'rebuild' };
  const pending = await list.pending(request);
  assert.deepEqual(pending.map(item => [item.entry.id, item.reason]), [['a', 'a is not ready'], ['c', 'c is not ready']]);
  assert.equal(await list.prepare(pending, request, log), false);
  assert.deepEqual(log, ['a', 'c']);
  assert.deepEqual(await list.pending(request), []);
});

test('an action refuses with the first entry it cannot prepare, and prepares nothing it is not allowed to', async () => {
  const calls: string[] = [], log: string[] = [];
  const list = new PreparationList([
    entry('packages', { ready: false, calls }, { preparedBy: request => request.action === 'rebuild' }),
    entry('services', { ready: false, calls }),
  ]);
  const build: PreparationRequest = { action: 'package' };
  const pending = await list.pending(build);
  assert.equal(list.refusal(pending, build)?.reason, 'packages is not ready');
  await list.prepare(pending, build, log);
  assert.deepEqual(log, ['services']);
  assert.equal(list.refusal(await list.pending({ action: 'rebuild' }), { action: 'rebuild' }), null);
});

test('a restart result from any entry is reported, a throwing check is pending with its message, and only selected ids are checked', async () => {
  const calls: string[] = [];
  const list = new PreparationList([
    entry('broken', { ready: true, calls }, { check: async () => { throw new Error('unsafe state'); } }),
    entry('restarts', { ready: false, calls }, { prepare: async () => ({ restart: true }) }),
  ]);
  const pending = await list.pending({ action: 'rebuild' });
  assert.deepEqual(pending.map(item => item.reason), ['unsafe state', 'restarts is not ready']);
  assert.equal(await list.prepare(pending.slice(1), { action: 'rebuild' }, []), true);
  assert.deepEqual((await list.pending({ action: 'rebuild' }, ['restarts'])).map(item => item.entry.id), ['restarts']);
  assert.throws(() => new PreparationList([entry('x', { ready: true, calls }), entry('x', { ready: true, calls })]), /duplicate preparation x/);
});

test('with timing, each prepared entry writes its duration, also when it fails, and the steps are collected', async () => {
  const calls: string[] = [], lines: string[] = [], steps: { label: string; ms: number }[] = [];
  const list = new PreparationList([
    entry('first', { ready: false, calls }),
    entry('skipped', { ready: false, calls }, { preparedBy: () => false }),
    entry('failing', { ready: false, calls }, { prepare: async () => { throw new Error('package build failed'); } }),
    entry('never', { ready: false, calls }),
  ]);
  const request: PreparationRequest = { action: 'rebuild' };
  await assert.rejects(list.prepare(await list.pending(request), request, [], undefined, { line: text => lines.push(text), steps }), /package build failed/);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^first: \d+\.\d s$/);
  assert.match(lines[1], /^failing: \d+\.\d s$/);
  assert.deepEqual(steps.map(step => step.label), ['first', 'failing']);
  const quiet: string[] = [];
  await list.prepare(await list.pending(request, ['never']), request, quiet);
  assert.deepEqual(quiet, ['never'], 'without timing nothing is written');
});

test('skipped names each current entry with a current line, and only those the request asked for', async () => {
  const calls: string[] = [];
  const list = new PreparationList([
    entry('services', { ready: true, calls }, { current: 'Services are current: skipped.' }),
    entry('native', { ready: false, calls }, { current: 'Native is current: skipped.' }),
    entry('plain', { ready: true, calls }),
    entry('host', { ready: true, calls }, { current: 'Host is current: skipped.' }),
  ]);
  const pending = await list.pending({ action: 'rebuild' });
  assert.deepEqual(list.skipped(pending), ['Services are current: skipped.', 'Host is current: skipped.']);
  assert.deepEqual(list.skipped(pending, ['host', 'native']), ['Host is current: skipped.']);
});
