import './dom-shim.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Interactor, type SceneHand } from '../src/index.ts';
import { accentThemeFor, Button, glassTheme, Label, setMuted } from '../src/ui/index.ts';

setMuted(true);
const ray = new THREE.Ray(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));
const override = { ...glassTheme, id: 'purple', colors: { ...glassTheme.colors, onCap: '#aabbdc', onCapPressed: '#551188' } };

for (const shape of ['pill', 'round'] as const) test(`${shape} cap ink follows press travel and theme without affecting other glyphs`, () => {
  const button = new Button({ shape, title: 'Title', text: 'Press', icon: [['line', { x1: 5, y1: 12, x2: 19, y2: 12 }]], theme: 'glass' });
  const ix = new Interactor({ now: () => clock });
  let clock = 0;
  button.attach(ix);
  const frame = (hands: SceneHand[] = [], dt = 1 / 60) => { clock += dt * 1000; ix.update(hands, 1); button.update(dt); };
  // The target only needs a tracked fingertip to exercise the poke travel.
  const finger = (z: number) => {
    const tip = new THREE.Vector3(0, 0, z);
    const hand: SceneHand = {
      hand: { id: 1, handedness: 'right', keypoints: [], rawKeypoints: [], pinching: false, grabbing: false, pinchStrength: 0, tip: [0, 0, z], pinchPoint: [0, 0, z], coasting: false, lastSeen: 0 },
      tip, pinchPoint: tip, points: [], palm: { position: tip, quaternion: new THREE.Quaternion() },
    };
    return [hand];
  };
  const settle = () => { for (let i = 0; i < 10; i++) frame([], 0.1); };
  const cap = (button as unknown as { cap: THREE.Group }).cap;
  const mesh = (object: THREE.Object3D) => object.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const glyph = mesh(cap.children[1]);
  const ink = () => glyph.material.color.getHexString();
  const glassInk = glassTheme.colors.onCapPressed!.slice(1);
  const originalTitle = mesh(button.title).material.color.clone();
  assert.equal(ink(), 'ffffff');
  frame(finger(0.06)); frame(finger(0.015));
  assert.equal(ink(), 'ffffff', 'a poke below the press threshold leaves the ink alone');
  frame(finger(0.014));
  assert.equal(ink(), new THREE.Color('white').lerp(new THREE.Color(glassTheme.colors.onCapPressed!), 2 / 3).getHexString());
  frame(finger(0.012));
  assert.equal(ink(), glassInk);
  assert.equal(cap.scale.z, (0.017 - 0.0045) / 0.017);

  button.setTheme(override);
  assert.equal(ink(), '551188', 'a held override applies without advancing time');
  assert.ok(mesh(button.title).material.color.equals(originalTitle));
  button.setTheme(accentThemeFor('#168aff'));
  assert.equal(ink(), 'ffffff', 'a non-white accent without the token keeps normal ink even while held');
  button.setTheme('glass');
  assert.equal(ink(), glassInk);
  assert.equal(button.clicks, 1);
  frame(finger(0.06));
  assert.notEqual(ink(), glassInk, 'the ink begins to return with the cap');
  assert.notEqual(ink(), 'ffffff', 'the ink does not jump to rest');
  settle();
  assert.equal(ink(), 'ffffff');

  for (const end of [() => ix.pointerUp(), () => ix.pointerCancel(), () => button.setEnabled(false)]) {
    assert.ok(ix.pointerDown(ray)); frame();
    assert.equal(ink(), glassInk);
    end(); settle(); button.setEnabled(true); settle();
    assert.equal(ink(), 'ffffff');
  }
  assert.equal(button.clicks, 4);
  assert.equal(button.children.filter(c => c instanceof Label).length, 2);
  button.dispose();
});
