import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error the page module is plain JavaScript
import { movedPreset } from '../ui/features/hands/hands-runtime-target.js';

// Review of the layer stack: a choice of preset made while an earlier write is still in flight must win over that write's late answer.
const edit = (moved: any) => ({ started: moved.epoch(), url: '/api/hands/correction?presetId=p-old' });

test('a first edit of a saved preset sends the requests queued behind it to Custom and answers them under the saved id', () => {
  const moved = movedPreset();
  assert.equal(moved.note('p-old', 'default'), true);
  const sent = moved.request('/api/hands/correction?presetId=p-old', { presetId: 'p-old', layers: [] });
  assert.deepEqual(sent, { redirected: true, endpoint: '/api/hands/correction?presetId=default', body: { presetId: 'default', layers: [] } });
  assert.deepEqual(moved.answer({ presetId: 'default' }, true), { presetId: 'p-old' });
});

test('a write that started before a preset choice cannot move the editors to Custom afterwards', () => {
  const moved = movedPreset(), write = edit(moved);
  moved.clear();
  assert.equal(moved.note('p-old', 'default', write.started), false, 'the late answer is refused');
  assert.equal(moved.request(write.url, null).redirected, false, 'the chosen preset is read as itself');
});

test('a choice of preset ends a move that was already noted', () => {
  const moved = movedPreset();
  moved.note('p-old', 'default');
  const before = moved.epoch();
  moved.clear();
  assert.notEqual(moved.epoch(), before, 'queued follow-ups of the earlier move see a new epoch');
  assert.equal(moved.request('/api/hands/correction?presetId=p-old', null).endpoint, '/api/hands/correction?presetId=p-old');
});

test('another browser selecting a preset ends the move, except when it names the Custom the move leads to', () => {
  const moved = movedPreset();
  moved.note('p-old', 'default');
  moved.adopt('default');
  assert.equal(moved.request('/api/hands?presetId=p-old', null).redirected, true, 'the move to Custom stays');
  moved.adopt('p-old');
  assert.equal(moved.request('/api/hands?presetId=p-old', null).redirected, false, 'reselecting the saved preset reads it as itself');
});
