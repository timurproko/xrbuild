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

test('guide bar: a slim pill of the Board\'s glass with icon, tracked verb over a sentence, kit round buttons; Next and the chevron answer the mouse', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', icon: Kit.Wipe, detail: 'Sweep a flat hand across the bench.', next: true, shown: true });
  const { frame, click } = stage(bar);
  const got = events(bar, ['next', 'change']);
  frame(30);
  assert.equal(Kit.GUIDE_BAR_HEIGHT, 0.04);
  const box = glassBox(bar), size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.y - Kit.GUIDE_BAR_HEIGHT) < 0.001 && Math.abs(size.x - 0.24) < 0.001, 'one 24 x 4 cm pill');
  assert.ok(size.x / size.y >= 5 && size.x / size.y <= 6.5, 'slim: its height about a fifth or sixth of its width');
  assert.ok(bar.nextButton instanceof Kit.Button && bar.chevronButton instanceof Kit.Button, 'Next and the chevron are the kit\'s round Buttons');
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

test('guide bar: the progress fills within the instruction column, eased, and hides without a value', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', icon: Kit.Wipe, detail: 'More', next: true, progress: 0, shown: true });
  const { frame } = stage(bar);
  frame(10);
  const meter = (bar as unknown as { meter: { root: THREE.Group } }).meter, fill = meter.root.children[1] as THREE.Mesh;
  assert.equal(bar.progressStyle, 'edge', 'the edge capsule by default');
  assert.equal(meter.root.visible, true);
  const glass = glassBox(bar);
  bar.setProgress(0.5); frame(60);
  const filled = new THREE.Box3().setFromObject(fill);
  assert.ok(filled.min.y > glass.min.y + 0.006 && filled.max.y < 0, 'breathing room below the meter');
  assert.ok(filled.max.y - filled.min.y >= 0.0035, 'a clearly visible capsule, not a hairline');
  const track = new THREE.Box3().setFromObject(meter.root.children[0]);
  const { textGroup, icon } = bar as unknown as { textGroup: THREE.Group; icon: Kit.Icon };
  assert.ok(Math.abs(track.getCenter(new THREE.Vector3()).x - textGroup.position.x) < 1e-6, 'track and instruction share a centre');
  assert.ok(track.min.x > icon.position.x + 0.016, 'the entire hand slot stays clear');
  assert.ok(Math.abs(filled.min.x - track.min.x) < 1e-6);
  assert.ok(Math.abs(filled.max.x - (track.min.x + track.max.x) / 2) < 0.0003);
  assert.ok(track.max.x < bar.chevronButton.getWorldPosition(new THREE.Vector3()).x, 'clear of the buttons');
  const ink = (fill.material as THREE.MeshBasicMaterial).color;
  assert.ok(ink.b > ink.r && ink.b > 0.5, 'filled in the accent');
  const half = filled.max.x - filled.min.x;
  bar.setProgress(1); frame(60);
  const full = new THREE.Box3().setFromObject(fill);
  assert.ok(full.max.x - full.min.x > half * 1.8, 'grows from the left');
  assert.ok(full.max.x < glass.max.x && full.min.x > glass.min.x, 'within the bar');
  bar.setProgress(null); frame();
  assert.equal(meter.root.visible, false);
  bar.dispose();
});

test('the type and progress form one centred stack as the eyebrow, detail and meter change', () => {
  const bar = new Kit.GuideBar({ text: 'Start', gesture: 'press', progress: 0.4, shown: true });
  const { frame } = stage(bar);
  const { meter, verb, sentence } = bar as unknown as { meter: { root: THREE.Group }; verb: Kit.Label; sentence: Kit.Label };
  for (const label of [undefined, 'Press']) {
    bar.setContent({ text: 'Start', gesture: 'press', label, detail: label && 'More' }); frame(50);
    const track = new THREE.Box3().setFromObject(meter.root.children[0]);
    const top = label ? verb.getWorldPosition(new THREE.Vector3()).y + Kit.GUIDE_TYPE.label * 0.375
      : sentence.getWorldPosition(new THREE.Vector3()).y + Kit.GUIDE_TYPE.text / 2;
    assert.ok(Math.abs(top + track.min.y) < 0.002, 'top and bottom margins match within the optical correction');
    const centre = track.getCenter(new THREE.Vector3()).x;
    assert.ok(Math.abs(centre - new THREE.Box3().setFromObject(sentence).getCenter(new THREE.Vector3()).x) < 1e-6);
    const right = label ? bar.chevronButton.position.x - 0.011 : bar.width / 2;
    assert.ok(Math.abs(centre - glassBox(bar).getCenter(new THREE.Vector3()).x) < 1e-6, 'centred on the whole pill');
    if (label) assert.ok(Math.abs(new THREE.Box3().setFromObject(verb).getCenter(new THREE.Vector3()).x - centre) < 0.001);
    assert.ok(track.max.y + 0.003 < sentence.getWorldPosition(new THREE.Vector3()).y - Kit.GUIDE_TYPE.text / 2);
    assert.ok(track.max.x < right);
  }
  bar.setContent({ text: 'A longer instruction for measuring the capsule', gesture: 'wipe' }); frame(50);
  const width = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).x;
  const ratio = width(meter.root.children[0]) / width(sentence);
  assert.ok(ratio > 0.4 && ratio < 0.55, `short track (${ratio})`);
  bar.setContent({ text: 'Start' }); bar.setProgress(null); frame(50);
  assert.ok(Math.abs(sentence.getWorldPosition(new THREE.Vector3()).y) < 0.001);
  bar.dispose();
});

test('a later long instruction widens both ends equally, keeping the well, controls and hit area attached', () => {
  const text = 'Sweep '.repeat(24);
  for (const progressStyle of Kit.GUIDE_PROGRESS_STYLES) {
    const bar = new Kit.GuideBar({ text: 'Start', gesture: 'wipe', shown: true, progress: 0.5, theme: 'glass', progressStyle });
    const { frame, click } = stage(bar);
    const { sentence, textGroup, edge, icon, check, meter } = bar as unknown as {
      sentence: Kit.Label; textGroup: THREE.Group; edge: Kit.GlassEdge; icon: Kit.Icon; check: Kit.Icon; meter: { root: THREE.Group };
    };
    const initial = glassBox(bar);
    bar.setContent({ text, gesture: 'wipe' }); frame(50);
    const grown = glassBox(bar), line = new THREE.Box3().setFromObject(sentence);
    assert.ok(grown.max.x > initial.max.x && grown.min.x < initial.min.x);
    assert.ok(Math.abs(grown.min.x + grown.max.x) < 1e-6 && Math.abs(line.min.x + line.max.x) < 1e-6);
    assert.equal(textGroup.scale.x, 1, 'grow before scaling the type');
    assert.ok(Math.abs(icon.position.x - grown.min.x - 0.022) < 1e-6);
    assert.equal(icon.position.x, check.position.x);
    const inkWidth = text.length * 10 / 64 * Kit.GUIDE_TYPE.text; // the test canvas measures 10 px per character
    assert.ok(-inkWidth / 2 - (icon.position.x + 0.016) >= 0.006 - 1e-6, 'at least 6 mm clear of the well');
    assert.ok(click(initial.max.x + 0.004, 0), 'the new end blocks input');
    if (progressStyle === 'ring') assert.equal(meter.root.position.x, icon.position.x);
    if (progressStyle === 'wash') assert.ok(new THREE.Box3().setFromObject(meter.root).min.x < initial.min.x);
    bar.setTheme('default'); bar.setTheme('glass'); frame();
    assert.equal(edge.material.uniforms.halfSize.value.x, bar.width / 2, 'rim follows the current width after a theme change');
    bar.dispose();
  }
  const withButtons = new Kit.GuideBar({ text, detail: 'More', next: true, shown: true });
  stage(withButtons).frame();
  const line = new THREE.Box3().setFromObject((withButtons as unknown as { sentence: Kit.Label }).sentence);
  assert.ok(Math.abs(line.min.x + line.max.x) < 1e-6);
  assert.ok(line.max.x < withButtons.chevronButton.position.x - 0.011, 'the larger right reservation is mirrored on the left');
  withButtons.dispose();
});

test('guide bar: the check settles before the default hold, exit and one callback, even on an early hide', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', icon: Kit.Wipe, progress: 0.2, shown: true });
  const { frame, click } = stage(bar);
  const got = events(bar, ['complete']);
  frame(10);
  const check = (bar as unknown as { check: Kit.Icon }).check;
  assert.equal(check.visible, false);
  bar.on('complete', () => bar.hide());
  const closes = events(bar, ['close']);
  assert.equal(bar.completeHold, 1.2);
  bar.setProgress(1); bar.hide();
  assert.equal(click(0, 0), false, 'early hide drops input before the visual exit');
  const opacity = () => (meshes(check)[0].material as THREE.Material).opacity;
  frame(28);
  assert.ok(check.visible && opacity() > 0 && opacity() < 1, 'crossfade first');
  frame(12); assert.ok(opacity() > 0.999);
  frame(66); assert.equal(got.length, 0, 'no complete during the settled hold');
  assert.equal(closes.length, 0); assert.ok(opacity() > 0.999);
  frame(6); assert.equal(got.length, 1); assert.equal(closes.length, 1, 'reentrant hide is harmless');
  frame(5); assert.ok(opacity() > 0 && opacity() < 1, 'check fades with the bar');
  for (let i = 0; i < 40; i++) { bar.setProgress(1); bar.show(); frame(); }
  assert.equal(bar.visible, false); assert.equal(got.length, 1, 'a repeated shown prop cannot restart the bar');
  bar.setProgress(0.4); bar.show(); frame(30); bar.setProgress(1); frame(120);
  assert.equal(got.length, 2, 'again after dropping and returning');
  bar.dispose();
});

test('a configured hold begins after the fade, even without an icon, and interrupted completions are cancelled', () => {
  for (const hold of [0, 1.5]) {
    const bar = new Kit.GuideBar({ text: 'Read', progress: 1, shown: true, completeHold: hold });
    const { frame } = stage(bar), got = events(bar, ['complete']);
    const check = (bar as unknown as { check: Kit.Icon }).check;
    frame(8); assert.equal(check.visible, true); assert.equal(got.length, 0);
    frame(3 + 60 * hold); assert.equal(got.length, 0);
    frame(3); assert.equal(got.length, 1);
    bar.dispose();
  }
  const interrupted = new Kit.GuideBar({ text: 'Read', shown: true, progress: 1 });
  const got = events(interrupted, ['complete']);
  for (const value of [null, 0.5]) {
    interrupted.setProgress(1); interrupted.update(0.2); interrupted.update(0.6);
    interrupted.setProgress(value); interrupted.update(2);
    assert.equal(interrupted.isShown, true); assert.equal(got.length, 0);
  }
  interrupted.setProgress(1); interrupted.update(0.2); interrupted.dispose(); interrupted.update(2);
  assert.equal(got.length, 0);
});

test('guide bar: the ring and wash progress styles fill too', () => {
  for (const progressStyle of Kit.GUIDE_PROGRESS_STYLES) {
    const bar = new Kit.GuideBar({ text: 'Wipe', icon: Kit.Wipe, progress: 0.5, shown: true, progressStyle });
    const { frame } = stage(bar);
    frame(60);
    const fill = (bar as unknown as { meter: { root: THREE.Group } }).meter.root.children.find((c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).visible && (c as THREE.Mesh).geometry.attributes.position?.count > 0);
    assert.ok(fill, `${progressStyle}: a visible fill`);
    bar.dispose();
  }
});

test('guide bar: one sentence without an eyebrow sits on the axis, and the bar grows to fit it', () => {
  const short = new Kit.GuideBar({ text: 'Start', icon: Kit.Press, next: true, shown: true });
  const bar = new Kit.GuideBar({ text: 'Sweep your hand slowly from left to right across the whole bench to clear every one of the molecules away from the reaction area', icon: Kit.Wipe, next: true, shown: true });
  const verb = (bar as unknown as { verb: Kit.Label }).verb, sentence = (bar as unknown as { sentence: Kit.Label }).sentence;
  assert.equal(verb.visible, false, 'no eyebrow');
  assert.ok(Math.abs(sentence.position.y) < 0.001, 'centred on the bar');
  assert.ok(Math.abs(short.width - 0.24) < 1e-9, 'short content keeps the 24 cm pill');
  assert.ok(bar.width > 0.24, 'a long sentence widens the bar instead of running under the buttons');
  short.dispose(); bar.dispose();
});

test('guide bar: everything it builds, the hidden base labels included, is released exactly once', () => {
  const counts = new Map<object, number>();
  const patch = <T extends { dispose(): void }>(proto: T) => { const original = proto.dispose; proto.dispose = function (this: object) { counts.set(this, (counts.get(this) ?? 0) + 1); return original.call(this); }; return () => { proto.dispose = original; }; };
  const restore = [patch(THREE.BufferGeometry.prototype), patch(THREE.Material.prototype), patch(THREE.Texture.prototype)];
  try {
    const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe', icon: Kit.Wipe, detail: 'More', next: true, progress: 0.3, shown: true });
    const owned = new Set<object>();
    bar.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) owned.add(m.geometry); for (const mat of [m.material].flat()) if (mat) { owned.add(mat); const map = (mat as THREE.MeshBasicMaterial).map; if (map) owned.add(map); } });
    for (const label of [bar.title, bar.status]) label.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) assert.ok(owned.has(m.geometry), 'the hidden base labels are part of the bar'); });
    // A Label re-uploads its texture on every redraw (it disposes the GPU copy); only disposal by dispose() counts here.
    counts.clear();
    bar.dispose(); bar.dispose();
    const missed = [...owned].filter((r) => (counts.get(r) ?? 0) === 0), twice = [...owned].filter((r) => (counts.get(r) ?? 0) > 1);
    assert.equal(missed.length, 0, `${missed.length} resources never released`);
    assert.equal(twice.length, 0, `${twice.length} resources released twice`);
  } finally { for (const undo of restore) undo(); }
});

test('the card and the bar draw their surface as the theme draws the Board, in every theme', () => {
  for (const theme of ['default', 'accent', 'glass', 'hardware'] as const) {
    const bar = new Kit.GuideBar({ text: 'Hello', detail: 'More', shown: true, theme, tone: 'dark', overlay: false });
    const light = new Kit.GuideBar({ text: 'Hello', shown: true, theme, overlay: false });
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
    const barMaterial = surface(bar);
    assert.equal(barMaterial.type, boardMaterial.type, `${theme}: the bar's glass is the Board's`);
    for (const key of ['transmission', 'roughness'] as const) assert.equal(barMaterial[key], boardMaterial[key], `${theme}: same ${key}`);
    // The default light tone: in glass, the Board's frosted glass with a pale tint that reads light over any scene;
    // solid themes keep the Board's own surface.
    const lightMaterial = surface(light);
    assert.equal(lightMaterial.roughness, boardMaterial.roughness, `${theme}: the light bar keeps the Board's frost`);
    if (theme === 'glass') {
      assert.equal(lightMaterial.transmission, boardMaterial.transmission, 'the light tint does not block the transmitted scene');
      assert.equal(lightMaterial.opacity, boardMaterial.opacity);
      assert.equal(lightMaterial.ior, boardMaterial.ior);
      assert.equal((light as unknown as { edge: Kit.GlassEdge }).edge.visible, true);
      const hsl = { h: 0, s: 0, l: 0 }; lightMaterial.color.getHSL(hsl);
      assert.ok(hsl.l > 0.85, 'glass: a pale tint');
    } else {
      assert.equal(lightMaterial.transmission, boardMaterial.transmission, `${theme}: same as the Board`);
      assert.equal(lightMaterial.color.getHexString(), boardMaterial.color.getHexString(), `${theme}: same tint`);
    }
    bar.dispose(); light.dispose(); card.dispose(); board.dispose();
  }
});

test('the overlay keeps Board transmission in the last pass, including nested controls and new detail', () => {
  const bar = new Kit.GuideBar({ text: 'Hello', shown: true, theme: 'glass', next: true, frost: 'strong' });
  const board = new Kit.Board({ width: 0.24, height: 0.04, color: '#e4f5ff', theme: 'glass', frost: 'strong' });
  const reference = meshes(board)[0].material as THREE.MeshPhysicalMaterial;
  const pane = glassOf(bar), material = pane.material as THREE.MeshPhysicalMaterial;
  bar.setContent({ text: 'Hello', detail: 'More' }); bar.update(1); bar.toggle(); bar.update(1);
  for (const mesh of meshes(pane.parent!)) {
    assert.ok((mesh.material as THREE.Material).transparent, 'no early opaque draws');
    assert.ok(!((mesh.material as THREE.MeshPhysicalMaterial).transmission > 0), 'no early transmission draws');
    let group = mesh.parent;
    while (group && !(group as THREE.Group).isGroup) group = group.parent;
    assert.ok(group && group.renderOrder > 1_000_000, 'after the scene');
    if (mesh !== pane) assert.ok(mesh.renderOrder > pane.renderOrder, 'pane captures and clears first');
  }
  assert.equal(material.color.getHex(), reference.color.getHex());
  assert.equal(material.roughness, reference.roughness);
  const shader = { ...THREE.ShaderLib.physical, uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms) };
  material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
  assert.equal(shader.uniforms.transmission.value, reference.transmission);
  assert.equal(shader.uniforms.thickness.value, reference.thickness);
  assert.match(shader.fragmentShader, /USE_TRANSMISSION/);
  assert.match(shader.vertexShader, /#define USE_TRANSMISSION/);
  bar.setTheme('default'); bar.update(1);
  const calls: string[] = [];
  const renderer = { state: { buffers: { depth: { setMask: (v: boolean) => calls.push(`mask ${v}`) } } }, clearDepth: () => calls.push('clear') };
  pane.onBeforeRender(renderer as never, new THREE.Scene(), new THREE.Camera(), pane.geometry, material, new THREE.Group());
  assert.deepEqual(calls, ['mask true', 'clear'], 'solid overlay also clears depth but needs no colour capture');
  bar.setTheme('glass'); bar.update(1);
  assert.equal(material.transmission, 0, 'late pass restored after retheming');
  bar.dispose(); board.dispose();
});

test('overlay capture uses one viewport at a time, restores renderer state and releases its target', () => {
  const bar = new Kit.GuideBar({ text: 'Start', shown: true, theme: 'glass' });
  const pane = glassOf(bar), camera = new THREE.Camera();
  let eye = 0, target: THREE.WebGLRenderTarget | null = null, releases = 0, readings = 0;
  const copies: number[][] = [];
  const renderer = {
    autoClear: true, xr: { enabled: true }, info: { autoReset: true }, outputColorSpace: THREE.SRGBColorSpace,
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; }, getContext: () => ({}),
    getCurrentViewport: (v: THREE.Vector4) => v.set(eye * 960, 0, 960, 1080),
    copyFramebufferToTexture(texture: THREE.Texture, origin: THREE.Vector2) {
      copies.push([origin.x, origin.y, texture.image.width, texture.image.height]);
      if (!eye) texture.addEventListener('dispose', () => releases++);
    },
    state: { viewport() {}, buffers: { depth: { setMask() {} } } }, clearDepth() {},
    render() {
      assert.equal(renderer.autoClear, false); assert.equal(renderer.xr.enabled, false);
      assert.ok(target);
      if (target.width === 1) readings++;
      else assert.ok(target.texture.generateMipmaps);
      if (!eye) target.addEventListener('dispose', () => releases++);
    },
  };
  const draw = () => pane.onBeforeRender(renderer as never, new THREE.Scene(), camera, pane.geometry, pane.material as THREE.Material, new THREE.Group());
  draw(); eye = 1; draw();
  assert.equal(readings, 1, 'both eyes use one ink colour decision');
  assert.deepEqual(copies, [[0, 0, 960, 1080], [960, 0, 960, 1080]]);
  renderer.render = () => { throw new Error('interrupted draw'); };
  assert.throws(draw, /interrupted draw/);
  assert.equal(target, null); assert.ok(renderer.autoClear && renderer.xr.enabled && renderer.info.autoReset);
  bar.dispose(); bar.dispose(); assert.equal(releases, 3);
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

test('guide bar: disposing releases each progress resource exactly once, also after the fill grew, and a second dispose does nothing', () => {
  const bar = new Kit.GuideBar({ label: 'Clear', text: 'Wipe the molecules away', progress: 0, shown: true });
  const { frame } = stage(bar);
  const meter = (bar as unknown as { meter: { root: THREE.Group; owned: Set<{ dispose(): void }> } }).meter;
  const fill = meter.root.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  const count = new Map<object, number>();
  const watch = (resource: THREE.BufferGeometry | THREE.Material | THREE.Texture) => resource.addEventListener('dispose', () => count.set(resource, (count.get(resource) ?? 0) + 1));
  const first = fill.geometry;
  watch(first);
  bar.setProgress(0.6); frame(60);
  const grown = fill.geometry;
  assert.notEqual(grown, first, 'the fill was rebuilt wider');
  assert.equal(count.get(first), 1, 'the replaced fill geometry is released once');
  const owned = [...meter.owned] as (THREE.BufferGeometry | THREE.Material | THREE.Texture)[];
  assert.ok(owned.includes(grown as never) && !owned.includes(first as never));
  for (const resource of owned) watch(resource);
  bar.dispose(); bar.dispose();
  for (const resource of owned) assert.equal(count.get(resource), 1, (resource as { type?: string }).type);
  assert.equal(count.get(first), 1);
});

test('completion is silent by default (the app\'s own sound marks it); completeSound opts in to the kit\'s click', () => {
  const quiet = new Kit.GuideBar({ text: 'Clear', progress: 0.9, shown: true });
  const loud = new Kit.GuideBar({ text: 'Clear', progress: 0.9, shown: true, completeSound: true });
  assert.equal(quiet.completeSound, false); assert.equal(loud.completeSound, true);
  let completed = 0;
  quiet.on('complete', () => { completed++; });
  quiet.setProgress(1);
  for (let i = 0; i < 90; i++) quiet.update(1 / 30);
  assert.equal(completed, 1, 'still completes once, silently');
  quiet.dispose(); loud.dispose();
});
