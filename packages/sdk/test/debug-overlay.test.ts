import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DebugOverlay, overlayEyes } from '../src/debug-overlay.ts';

const config = { shortcut: 'Ctrl+KeyD', module: '/cards.mjs', charts: '/charts/index.js', preset: { cards: ['core.frame'] } };
test('no import or watch until shown; hide and disposal release watches', async () => {
  let loads = 0, watchers = 0, placement = false;
  const overlay = new DebugOverlay(config, 'ws://host', false, async () => {
    loads++; watchers++;
    return { rebuild(stereo) { placement = stereo; }, dispose() { watchers--; } };
  });
  assert.equal(loads, 0); assert.equal(watchers, 0);
  await overlay.setVisible(false); assert.equal(loads, 0);
  await overlay.setVisible(true); assert.equal(loads, 1); assert.equal(watchers, 1);
  overlay.setStereo(true); assert.equal(placement, true); assert.equal(watchers, 1);
  await overlay.setVisible(false); assert.equal(watchers, 0);
  await overlay.setVisible(true); assert.equal(watchers, 1);
  overlay.dispose(); assert.equal(watchers, 0);
});
test('hide during async import never leaves a mount or watch behind', async () => {
  let complete!: (value: { rebuild(): void; dispose(): void }) => void, disposed = false;
  const overlay = new DebugOverlay(config, 'ws://host', false, () => new Promise(resolve => { complete = resolve; }));
  const loading = overlay.setVisible(true);
  await overlay.setVisible(false);
  complete({ rebuild() {}, dispose() { disposed = true; } });
  await loading; assert.equal(disposed, true);
});
test('each eye uses the same local sheet coordinates in mono and stereo', () => {
  assert.deepEqual(overlayEyes(false), [{ left: '0%', width: '100%' }]);
  assert.deepEqual(overlayEyes(true), [{ left: '0%', width: '50%' }, { left: '50%', width: '50%' }]);
});
