import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryGroups } from '../browser/board.mjs';
const topic = { topic: 'device', title: 'Device', group: 'Input', kind: 'metrics', fields: [{ key: 'hz', label: 'Rate', unit: 'Hz' }] };

test('app topics group under the running app name and another app leaves preset topics unavailable', () => {
  const declaration = { ...topic, topic: 'app.example.score', group: 'Ignored app-supplied group', op: 'declare' };
  const groups = libraryGroups({ running: true, appName: 'Example game', declarations: new Map([[declaration.topic, declaration]]), cards: [declaration.topic, 'app.other.score'] });
  const own = groups.find(group => group.group === 'Example game').entries[0];
  assert.equal(own.available, true); assert.equal(own.checked, true);
  const other = groups.find(group => group.group === 'App').entries[0];
  assert.equal(other.topic, 'app.other.score'); assert.equal(other.available, false); assert.equal(other.checked, true);
  assert.match(other.reason, /Nothing in the running app/);
});
test('plugin library groups enabled topics with source reasons and omits disabled topics without changing presets', () => {
  const declaration = { ...topic, topic: 'plugin.tracker.device', op: 'declare' };
  const plugin = { id: 'tracker', title: 'Hand tracker', enabled: true, topics: [declaration] };
  const entry = options => libraryGroups({ plugins: [plugin], cards: [declaration.topic], ...options }).find(group => group.group === 'Hand tracker').entries[0];
  assert.match(entry({}).reason, /No app/);
  assert.match(entry({ running: true }).reason, /not selected/);
  const cards = [declaration.topic];
  const disabled = libraryGroups({ plugins: [{ ...plugin, enabled: false }], cards, running: true, declarations: new Map([[declaration.topic, declaration]]) });
  assert.ok(!disabled.some(group => group.group === 'Hand tracker'), 'live declarations cannot revive a disabled palette entry');
  assert.deepEqual(cards, [declaration.topic], 'source filtering preserves saved instances');
  assert.equal(entry({ cards }).checked, true, 're-enabling restores the saved selection');
  const declarations = new Map([[declaration.topic, declaration]]);
  assert.match(entry({ running: true, declarations }).reason, /not published/);
  const live = entry({ running: true, declarations, values: new Map([[declaration.topic, { hz: 60 }]]) });
  assert.equal(live.available, true); assert.equal(live.reason, null); assert.equal(live.checked, true);
});
