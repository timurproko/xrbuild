import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TILE, bands, tileLevel, pixelsLabel } from '../ui/features/apps/render-preview.ts';

// XR2-1266: the approved 16:9 preview keeps the Foveation band rule while Render scale changes tile size.
const W = 432, H = 243;
const fullDetailShare = (v: number, scale: number) => {
  const tile = TILE / scale;
  let full = 0, all = 0;
  for (let ty = 0; ty < H; ty += tile) for (let tx = 0; tx < W; tx += tile) {
    all++; if (tileLevel(W, H, v, tx, ty, tile) === 0) full++;
  }
  return Math.round(full / all * 100);
};

test('XR2-1266: the band rule covers the 16:9 view at each render scale', () => {
  assert.deepEqual([0, 0.3, 0.5, 1].map(v => fullDetailShare(v, 1)), [100, 84, 62, 19]);
  assert.deepEqual([0.5, 1, 2].map(scale => fullDetailShare(1, scale)), [18, 19, 20]);
});

test('XR2-1266: the centre stays sharp and the corner coarsens', () => {
  for (const scale of [0.5, 1, 2]) {
    const tile = TILE / scale;
    assert.equal(tileLevel(W, H, 1, W / 2 - tile / 2, H / 2 - tile / 2, tile), 0);
    assert.equal(tileLevel(W, H, 1, 0, 0, tile), 3);
    assert.equal(tileLevel(W, H, 0, 0, 0, tile), 0);
  }
});

test('XR2-1266: band thresholds and pixel labels retain the approved values', () => {
  const near = (actual: number[], expected: number[]) => actual.forEach((a, i) => assert.ok(Math.abs(a - expected[i]!) < 1e-9));
  near(bands(1), [0.5, 0.88, 1.05]);
  near(bands(0.5), [0.9, 1.28, 1.525]);
  assert.deepEqual(bands(0), [Infinity, Infinity, Infinity]);
  assert.deepEqual([0.5, 1, 2].map(pixelsLabel), ['0.25× pixels', '1× pixels', '4× pixels']);
});
