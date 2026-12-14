import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor } from '@xr-build/sdk';
import * as Kit from '../src/index.ts';
import { setMuted } from '../src/sound.ts';

setMuted(true);
const DOWN = new THREE.Vector3(0, 0, -1);
const rayAt = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 1), DOWN);

function stage<T extends Kit.Control>(control: T) {
  let clock = 0;
  const ix = new Interactor({ now: () => clock }), scene = new THREE.Scene();
  scene.add(control); scene.updateMatrixWorld(true);
  control.attach(ix);
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { clock += 1000 / 60; ix.update([], 1); control.update(1 / 60); scene.updateMatrixWorld(true); } };
  const click = (x: number, y: number) => { const hit = ix.pointerDown(rayAt(x, y)); ix.pointerUp(); return hit; };
  return { ix, frame, click };
}
const events = (c: Kit.Control, types: string[]) => {
  const out: { type: string; detail: Record<string, unknown> }[] = [];
  for (const t of types) c.on(t, (detail) => out.push({ type: t, detail }));
  return out;
};
const meshes = (root: THREE.Object3D) => { const out: THREE.Mesh[] = []; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out;};
const transmissive = (root: THREE.Object3D) => meshes(root).filter((m) => (m.material as THREE.MeshPhysicalMaterial).transmission === 1);
const glassOf = (bar: Kit.GuideBar) => (bar as unknown as { pane: THREE.Mesh }).pane;
const glassBox = (bar: Kit.GuideBar) => { const pane = glassOf(bar); pane.geometry.computeBoundingBox(); return pane.geometry.boundingBox!.clone().applyMatrix4(pane.matrixWorld); };

test('guide bar: a slim bright pill with icon, tracked verb over a sentence, a round Next button; Next and the chevron answer the mouse', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', icon: Kit.Wipe, detail: 'Sweep a flat hand across the bench.', next: true, shown: true });
  const { frame, click } = stage(bar);
  const got = events(bar, ['next', 'change']);
  frame(30);
  assert.equal(Kit.GUIDE_BAR_HEIGHT, 0.04);
  const box = glassBox(bar), size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.y - Kit.GUIDE_BAR_HEIGHT) < 0.001 && Math.abs(size.x - 0.24) < 0.001, 'one 24 x 4 cm pill');
  assert.ok(size.x / size.y >= 5 && size.x / size.y <= 6.5, 'slim: its height about a fifth or sixth of its width');
  assert.equal(transmissive(bar).length, 0, 'bright frosted texture, not a dark transmissive slab');
  // Type hierarchy: small tracked capitals over a clearly larger sentence.
  assert.ok(Kit.GUIDE_TYPE.text / Kit.GUIDE_TYPE.label > 1.5 && Kit.GUIDE_TYPE.labelTracking > 0);
  // The round Next button and the chevron sit inside the pill.
  for (const button of [bar.nextButton, bar.chevronButton]) {
    const at = button.getWorldPosition(new THREE.Vector3());
    assert.ok(box.containsPoint(new THREE.Vector3(at.x, at.y, box.min.z)), 'inside the pill');
  }
  const next = bar.nextButton.getWorldPosition(new THREE.Vector3()), chevron = bar.chevronButton.getWorldPosition(new THREE.Vector3());
  assert.ok(next.x > chevron.x, 'Next is the rightmost');
  assert.ok(click(next.x, next.y), 'the mouse reaches Next');
  assert.equal(got.filter((e) => e.type === 'next').length, 1);
  assert.ok(click(chevron.x, chevron.y));
  assert.equal(bar.expanded, true, 'the chevron opens the detail');
  frame(40);
  const detail = (bar as unknown as { detailSheet: THREE.Group }).detailSheet;
  assert.equal(detail.visible, true);
  const detailPane = (bar as unknown as { detail: { pane: THREE.Mesh } }).detail.pane;
  detailPane.geometry.computeBoundingBox();
  assert.ok(detailPane.geometry.boundingBox!.clone().applyMatrix4(detailPane.matrixWorld).min.y > Kit.GUIDE_BAR_HEIGHT / 2, 'the detail opens above the bar');
  // A press on the bar's glass itself also toggles the detail (a large target for a hand).
  assert.ok(click(-0.05, 0));
  assert.equal(bar.expanded, false);
  bar.dispose();
});

test('guide bar: slides in and out, takes no input while hidden, crossfades a new instruction', () => {
  const bar = new Kit.GuideBar({ label: 'Press', text: 'Start', icon: Kit.Press, next: true });
  const { frame, click } = stage(bar);
  assert.equal(bar.visible, false, 'starts hidden unless `shown`');
  bar.show(); frame(40);
  const sheet = (bar as unknown as { sheet: THREE.Group }).sheet;
  assert.ok(Math.abs(sheet.position.y) < 1e-3 && sheet.position.z > 0.019, 'settled at its lift');
  bar.setContent({ label: 'Grab', text: 'Turn the molecule', icon: Kit.Rotate });
  assert.equal(bar.current.text, 'Turn the molecule');
  frame(2);
  const sentence = (bar as unknown as { sentence: Kit.Label }).sentence;
  assert.equal(sentence.value, 'Start', 'the old text first fades out');
  frame(30);
  assert.equal(sentence.value, 'Turn the molecule', 'then the new one is in');
  bar.hide();
  const next = bar.nextButton.getWorldPosition(new THREE.Vector3());
  assert.equal(click(next.x, next.y), false, 'no input once hiding');
  frame(60);
  assert.equal(bar.visible, false);
  bar.dispose();
});

test('guide bar: the progress fills along the lower edge inside the bar, eased, and hides without a value', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', icon: Kit.Wipe, progress: 0, shown: true });
  const { frame } = stage(bar);
  frame(10);
  const fill = (bar as unknown as { fill: { root: THREE.Group; bar: THREE.Mesh } }).fill;
  assert.equal(fill.root.visible, true);
  const glass = glassBox(bar);
  bar.setProgress(0.5); frame(60);
  const filled = new THREE.Box3().setFromObject(fill.bar);
  assert.ok(filled.min.y > glass.min.y && filled.max.y < glass.min.y + 0.012, 'inside the bar, along its lower edge');
  const ink = (fill.bar.material as THREE.MeshBasicMaterial).color;
  assert.ok(ink.b > ink.r && ink.b > 0.5, 'filled in the accent');
  const half = filled.max.x - filled.min.x;
  bar.setProgress(1); frame(60);
  const full = new THREE.Box3().setFromObject(fill.bar);
  assert.ok(full.max.x - full.min.x > half * 1.8, 'grows from the left');
  assert.ok(full.max.x < glass.max.x && full.min.x > glass.min.x, 'within the bar');
  bar.setProgress(null); frame();
  assert.equal(fill.root.visible, false);
  bar.dispose();
});

test('the card draws its surface as the theme draws the Board; the bar keeps its bright pill in every theme', () => {
  for (const theme of ['default', 'accent', 'glass', 'hardware'] as const) {
    const bar = new Kit.GuideBar({ text: 'Hello', detail: 'More', shown: true, theme });
    const card = new Kit.GlassCard({ title: 'Title', text: 'Body', actions: ['Later', 'OK'], theme });
    const board = new Kit.Board({ width: 0.2, height: 0.1, theme });
    bar.toggle(); bar.update(1);
    assert.equal(bar.themeId, theme); assert.equal(card.themeId, theme);
    // The largest solid (not a flat text plane) of each is its surface.
    const surface = (root: THREE.Object3D) => meshes(root).map((m) => ({ m, s: new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()) })).filter((e) => e.s.z > 0.001).sort((a, b) => b.s.x * b.s.y - a.s.x * a.s.y)[0].m.material as THREE.MeshPhysicalMaterial;
    const cardMaterial = surface(card), boardMaterial = surface(board);
    assert.equal(cardMaterial.type, boardMaterial.type, `${theme}: the card's surface is the Board's`);
    for (const key of ['transmission', 'roughness', 'opacity'] as const) assert.equal(cardMaterial[key], boardMaterial[key], `${theme}: same ${key}`);
    assert.equal(cardMaterial.color.getHexString(), boardMaterial.color.getHexString(), `${theme}: same tint`);
    assert.equal(transmissive(bar).length, 0, `${theme}: the bar stays a bright pill`);
    bar.dispose(); card.dispose(); board.dispose();
  }
});

test('the icon slot is flat line art: no glow, normal blending, the theme ink', () => {
  const bar = new Kit.GuideBar({ label: 'Pinch', text: 'Pick up the linker', icon: Kit.Pinch, shown: true, theme: 'glass' });
  bar.update(1);
  const icon = (bar as unknown as { icon: Kit.Icon }).icon;
  for (const mesh of meshes(icon)) {
    const m = mesh.material as THREE.MeshBasicMaterial;
    assert.ok(m instanceof THREE.MeshBasicMaterial, 'unlit');
    assert.equal(m.blending, THREE.NormalBlending, 'no additive glow');
  }
  bar.dispose();
});

test('gesture icons: Lucide line icons in the 24-unit box, drawn by the kit Icon', () => {
  assert.deepEqual(Object.keys(Kit.GESTURE_ICONS), ['press', 'wipe', 'grab', 'rotate', 'pinch']);
  assert.equal(new Set(Object.values(Kit.GESTURE_ICONS)).size, 5, 'five distinct icons');
  for (const [name, node] of Object.entries(Kit.GESTURE_ICONS)) {
    assert.ok(node.length >= 2, name);
    for (const [tag, attrs] of node) {
      assert.ok(['path', 'circle', 'rect', 'line', 'polyline', 'ellipse'].includes(tag), `${name}: ${tag}`);
      for (const value of Object.values(attrs)) for (const n of String(value).match(/-?(\d+\.?\d*|\.\d+)/g) ?? []) assert.ok(Math.abs(Number(n)) <= 24, `${name}: ${n} inside the box`);
    }
    const icon = new Kit.Icon(node); icon.dispose();
  }
});

test('glass card: title, wrapped body and right-aligned actions; an action emits its index and text', () => {
  const short = new Kit.GlassCard({ title: 'Benefits', text: 'One line.' });
  const card = new Kit.GlassCard({ title: 'Benefits', text: 'Flexible dosing. '.repeat(12), actions: ['Back', 'Continue'] });
  assert.ok(card.height > short.height, 'the card grows with its text');
  const { click } = stage(card);
  const got = events(card, ['action']);
  const primary = card.actions[1].getWorldPosition(new THREE.Vector3()), secondary = card.actions[0].getWorldPosition(new THREE.Vector3());
  assert.ok(primary.x > secondary.x, 'the primary action is at the right');
  assert.ok(click(primary.x, primary.y));
  assert.deepEqual(got.map((e) => [e.detail.index, e.detail.text]), [[1, 'Continue']]);
  assert.ok(click(-card.width / 2 + 0.03, card.height / 2 - 0.02), 'its surface takes the mouse');
  assert.equal(got.length, 1, 'but only actions act');
  short.dispose(); card.dispose();
});

test('label tracking spaces letters and uppercase draws capitals, keeping the given text', () => {
  const plain = new Kit.Label('clear', { size: 0.01 }), tracked = new Kit.Label('clear', { size: 0.01, tracking: 0.14, uppercase: true });
  const width = (l: Kit.Label) => new THREE.Box3().setFromObject(l).getSize(new THREE.Vector3()).x;
  assert.ok(width(tracked) > width(plain));
  assert.equal(tracked.value, 'clear');
  plain.dispose(); tracked.dispose();
});

test('guide bar: disposing releases each fill resource exactly once, also after the fill grew, and a second dispose does nothing', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', progress: 0, shown: true });
  const { frame } = stage(bar);
  const fill = (bar as unknown as { fill: { track: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; bar: THREE.Mesh<THREE.BufferGeometry, THREE.Material> } }).fill;
  const count = new Map<object, number>();
  const watch = (resource: THREE.BufferGeometry | THREE.Material) => resource.addEventListener('dispose', () => count.set(resource, (count.get(resource) ?? 0) + 1));
  const first = fill.bar.geometry;
  for (const resource of [fill.track.geometry, fill.track.material, first, fill.bar.material]) watch(resource);
  bar.setProgress(0.6); frame(60);
  const grown = fill.bar.geometry;
  assert.notEqual(grown, first, 'the fill was rebuilt wider');
  assert.equal(count.get(first), 1, 'the replaced fill geometry is released once');
  watch(grown);
  bar.dispose(); bar.dispose();
  for (const resource of [fill.track.geometry, fill.track.material, grown, fill.bar.material]) assert.equal(count.get(resource), 1, resource.type);
  assert.equal(count.get(first), 1);
});
