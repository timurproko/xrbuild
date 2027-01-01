import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { testNeeds } from '../ui/features/debug/test-needs.ts';

const app = { id: 'bundled:ui-kit', manifest: { scripts: { dev: 'vite' }, appSettings: [{ id: 'sceneDetail', type: 'enum' }] } };

// Prerequisites lists only what must be done or true before Play: every row the page adds has a state it reads, in every
// test, platform and step, and the connected Quest is the last of them.
test('every row the Debug Tests page adds to Prerequisites has a state, in every test, platform and step', () => {
  const tests = catalog();
  assert.equal(tests.length, 28);
  for (const spec of tests) for (const platform of spec.platforms) for (const part of ['all', ...spec.parts.map(p => p.id)]) {
    const { needs } = testNeeds(spec, platform, part, app, { id: 'exe', name: 'App.exe' });
    for (const need of needs) assert.ok(need.live === 'headset' || need.live === 'free', `${spec.id} ${platform} ${part}: ${need.text} has no state`);
    const quest = needs.findIndex(need => need.live === 'headset');
    if (quest >= 0) assert.equal(quest, needs.length - 1, `${spec.id} ${platform} ${part}: the Quest is the last row`);
  }
});
