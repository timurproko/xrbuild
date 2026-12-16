import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
// @ts-expect-error The pinned JS package has no declarations.
import { N8AOPostPass } from 'n8ao';
import { configureN8AO, disposeN8AO } from '../src/ambient-occlusion.ts';

test('N8AO never enables its transparency replay and only retires owned resources', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const geometry = new THREE.PlaneGeometry(), material = new THREE.MeshBasicMaterial({ transparent: true });
  const hidden = new THREE.Mesh(geometry, material); hidden.visible = false; scene.add(hidden);
  const depth = new THREE.DepthTexture(32, 24);
  const pass = configureN8AO(N8AOPostPass, scene, camera, 'half', depth);
  const internals = pass as unknown as { detectTransparency(): void; transparencyRenderTargetDWFalse?: unknown;
    depthMipAtlas: { resize(w: number, h: number): void; target: THREE.WebGLRenderTarget } };
  assert.equal(pass.configuration.halfRes, true);
  assert.equal(pass.configuration.accumulate, false);
  assert.equal(pass.autoDetectTransparency, false);
  internals.detectTransparency();
  assert.equal(pass.configuration.transparencyAware, false, 'hidden transparent mesh cannot enable the library pass');
  scene.add(new THREE.Mesh(geometry, material)); internals.detectTransparency();
  assert.equal(pass.configuration.transparencyAware, false, 'late transparent mesh cannot enable the library pass');
  assert.equal(internals.transparencyRenderTargetDWFalse, undefined);
  internals.depthMipAtlas.resize(16, 12);
  const counts = { depth: 0, atlas: 0, copy: 0, ao: 0 };
  depth.addEventListener('dispose', () => counts.depth++);
  internals.depthMipAtlas.target.addEventListener('dispose', () => counts.atlas++);
  pass.copyQuad.material.addEventListener('dispose', () => counts.copy++);
  pass.effectShaderQuad.material.addEventListener('dispose', () => counts.ao++);
  disposeN8AO(pass);
  assert.deepEqual(counts, { depth: 0, atlas: 1, copy: 1, ao: 1 });
  assert.equal(internals.depthMipAtlas.target, null);
  depth.dispose(); assert.equal(counts.depth, 1, 'the original owner can still release its attachment');
  geometry.dispose(); material.dispose();
});