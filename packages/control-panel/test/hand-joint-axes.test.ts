import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error plain browser module
import { jointAxisSegments } from '../ui/hands-joint-axes.js';

// Intent: the viewer's Joint axes checkbox draws each joint's frame as short axes.
test('a joint turned a quarter about z points its x axis along y', () => {
  const s = Math.SQRT1_2;
  const segments = jointAxisSegments([{ x: 1, y: 2, z: 3 }], [[0, 0, s, s]], 0.5);
  assert.equal(segments.length, 3);
  const x = segments[0].to.map((v: number, i: number) => +(v - segments[0].from[i]).toFixed(6) + 0);
  assert.deepEqual(x, [0, 0.5, 0]);
  const y = segments[1].to.map((v: number, i: number) => +(v - segments[1].from[i]).toFixed(6) + 0);
  assert.deepEqual(y, [-0.5, 0, 0]);
});

test('a joint without a rotation draws no axes', () => {
  assert.equal(jointAxisSegments([{ x: 0, y: 0, z: 0 }], [], 1).length, 0);
});
