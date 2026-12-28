import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PostProcess } from '../src/post-process.ts';

// Source: the captain's request that post-processing always run after upscaling (the Upscale noise plan), so ordering
// and per-eye coverage are the runtime's, not one effect's.
test('effects run in order, with grain after every default-order effect', () => {
  const post = new PostProcess();
  post.setGrain(0.017);
  post.add({ id: 'vignette', glsl: 'vec3 postEffect(vec3 c, vec2 uv, vec2 f) { return c; }' });
  post.add({ id: 'grade', glsl: 'vec3 postEffect(vec3 c, vec2 uv, vec2 f) { return c; }', order: -1 });
  const { glsl } = post.shader('colour');
  const calls = [...glsl.matchAll(/colour = (post_\d+_\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(calls, ['post_0_grade', 'post_1_vignette', 'post_2_grain']);
  assert.match(glsl, /#define postInput colour/);
});

test('an effect added with a taken id replaces it, and removing it drops its uniform', () => {
  const post = new PostProcess();
  const flare = post.add({ id: 'flare', glsl: 'vec3 postEffect(vec3 c, vec2 uv, vec2 f) { return c * strength; }', uniforms: { strength: { value: 1 } } });
  post.add({ id: 'flare', glsl: 'vec3 postEffect(vec3 c, vec2 uv, vec2 f) { return c * gain; }', uniforms: { gain: { value: 2 } } });
  assert.deepEqual(Object.keys(post.shader('colour').uniforms), ['gain']);
  flare.remove(); // the replaced registration's handle must not remove its successor
  assert.equal(post.active, true);
  post.setGrain(0.02); post.setGrain(0);
  assert.equal(post.grain, 0);
});

test('the runtime covers an eye only while it has effects and draws that eye through its passes', () => {
  const post = new PostProcess();
  post.covers = (eye) => eye === 'left';
  assert.equal(post.appliedIn('left'), false, 'no effects: nothing is added');
  post.setGrain(0.017);
  assert.equal(post.appliedIn('left'), true);
  assert.equal(post.appliedIn('right'), false, 'a direct-drawn eye keeps the app\'s own grain');
});
