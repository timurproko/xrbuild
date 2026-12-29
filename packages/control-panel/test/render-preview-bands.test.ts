import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TILE, bands, tileLevel } from '../ui/features/apps/render-preview.ts';

// The captain's ask (XR2-876 Render preview plan): the share of a 432 x 208 view drawn at full detail is 100, 86, 64 and 19%
// at Foveation 0, 0.3, 0.5 and 1, and Foveation 0 is sharp everywhere.
const W = 432, H = 208;
const fullDetailShare = (v: number) => {
  let full = 0, all = 0;
  for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) { all++; if (tileLevel(W, H, v, tx, ty) === 0) full++; }
  return Math.round(full / all * 100);
};

test('the band rule leaves 100, 86, 64 and 19% of a 432 x 208 view at full detail at Foveation 0, 0.3, 0.5 and 1', () => {
  assert.deepEqual([0, 0.3, 0.5, 1].map(fullDetailShare), [100, 86, 64, 19]);
});

test('the centre of the view stays at full detail and a corner coarsens at Foveation 1', () => {
  assert.equal(tileLevel(W, H, 1, W / 2 - TILE / 2, H / 2 - TILE / 2), 0);
  assert.equal(tileLevel(W, H, 1, 0, 0), 3);
  assert.equal(tileLevel(W, H, 0, 0, 0), 0);
});

test('the half, quarter and eighth bands start where the approved rule puts them, and none exists at Foveation 0', () => {
  const near = (actual: number[], expected: number[]) => actual.forEach((a, i) => assert.ok(Math.abs(a - expected[i]!) < 1e-9, `${actual} against ${expected}`));
  near(bands(1), [0.5, 0.88, 1.05]);
  near(bands(0.5), [0.9, 1.28, 1.525]);
  assert.deepEqual(bands(0), [Infinity, Infinity, Infinity]);
});
