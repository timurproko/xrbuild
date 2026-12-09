import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installMissingNativeLibraries } from '../src/dev-preparation.ts';
import type { NativeDependencyStatus } from '../src/native-dependencies.ts';
import type { JobContext } from '../src/jobs.ts';

const status = (value: Partial<NativeDependencyStatus>): NativeDependencyStatus => ({ ready: false, root: '.cache/native-deps', revision: 'r', problem: null, blocked: false, ...value });
function harness(state: NativeDependencyStatus) {
  const lines: string[] = [], installs: string[][] = [];
  const ctx = { line: (text: string) => lines.push(text) } as unknown as JobContext;
  const deps = { status: async () => state, install: async (core: string, workspace: string) => { installs.push([core, workspace]); } };
  return { lines, installs, run: () => installMissingNativeLibraries('/core', '/snapshot', ctx, deps) };
}

test('a fresh checkout\'s development startup installs the pinned native libraries into its isolated workspace', async () => {
  const h = harness(status({ problem: 'Pinned core native libraries are not installed.' }));
  await h.run();
  assert.deepEqual(h.installs, [['/core', '/snapshot']]);
  assert.ok(h.lines.includes('Rebuild: install pinned core native libraries…'), 'the step names itself on the preparing page');
});

test('installed libraries are left alone and blocked state is refused, not repaired', async () => {
  const ready = harness(status({ ready: true }));
  await ready.run();
  assert.deepEqual(ready.installs, []); assert.deepEqual(ready.lines, []);
  const blocked = harness(status({ blocked: true, problem: 'Foreign or invalid native dependency receipt; preserve and review it' }));
  await assert.rejects(blocked.run(), /Foreign or invalid native dependency receipt/);
  assert.deepEqual(blocked.installs, []);
});
