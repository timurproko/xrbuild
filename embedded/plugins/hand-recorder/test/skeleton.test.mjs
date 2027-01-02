// Intent: XR2-968: a Hands tile shows a real skeleton poster chosen from its own take, not just the first frame, and
// fabricates no pose when no hand is visible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { posterIndex } from '../skeleton.mjs';

const hand = score => ({ handedness: 'right', k: Array.from({ length: 21 }, (_, j) => [j / 100, j / 50, 0.3]), s: score });
const frames = scores => scores.map((score, index) => ({ t: index * 100, hands: score === 0 ? [] : [hand(score)] }));

test('the poster is the clearest frame nearest the middle, never merely the first', () => {
  assert.equal(posterIndex(frames([0.9, 0.2, 0.5, 0.9, 0.9, 0.3, 0.1])), 3, 'the equally clear frames at 0, 3 and 4 give way to the one nearest the middle of the take');
});

test('a take with no visible hand has no poster', () => {
  assert.equal(posterIndex(frames([0, 0, 0])), null);
});
