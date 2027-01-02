import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArrowRight } from 'lucide';
import * as Kit from '../src/index.ts';
import { referenceGeometry } from '../src/visual-theme.ts';

export const controls = [
  () => new Kit.Button({ title: 'Pill', shape: 'pill', text: 'Press' }),
  () => new Kit.Button({ title: 'Round', shape: 'round', text: '', icon: ArrowRight }),
  () => new Kit.Switch('Switch'),
  () => new Kit.Segmented('Segments', ['Full', 'X', 'Y', 'Z']),
  () => new Kit.Slider({ title: 'Slider', value: 0.5 }),
  () => new Kit.Slider({ title: 'Stepped', value: 0.25, steps: 5 }),
  () => new Kit.Dial('Dial'),
  () => new Kit.Trackball('Trackball', 0.056),
  () => new Kit.Dialog({ title: 'Dialog', text: 'Body' }),
  () => new Kit.TextField({ title: 'Field', placeholder: 'Type' }),
  () => new Kit.Swatches('Swatches', [{ value: 'red', label: 'Red', color: '#d9443b' }, { value: 'gold', label: 'Gold', color: '#d8a93b' }], 1),
  () => new Kit.OptionTiles('Tiles', [{ value: 'a', label: 'A', caption: 'First', model: new THREE.Group() }, { value: 'b', label: 'B', caption: 'Second', model: new THREE.Group() }], 0),
  () => new Kit.StepBar(['Gift', 'Card', 'Done']),
  () => new Kit.Stepper('Quantity', 2, 1, 5),
  () => new Kit.Keyboard(),
];
function graphics(object: THREE.Object3D): unknown[] {
  const result: unknown[] = [];
  object.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) result.push({ type: mesh.geometry.type, position: Array.from(mesh.geometry.getAttribute('position')?.array ?? []), material: (mesh.material as THREE.Material).type });
  });
  return result;
}
function targets(object: Kit.Control) {
  return (object as any).targets.map((target: any) => ({ kind: target.kind, top: target.top, travel: target.travel, radius: target.radius, position: target.position?.toArray(), centre: target.centre?.toArray(), inside: target.inside ? [[0,0],[0.1,0],[0.025,0.01]].map(([x,y]) => target.inside(x,y)) : undefined }));
}

test('Default contract covers every visual role without constructing graphics on import', () => {
  assert.equal(Kit.resolveUiKitTheme(), Kit.defaultTheme);
  assert.equal(Kit.resolveUiKitTheme('default'), Kit.defaultTheme);
  assert.equal(Kit.visualRoles.length, 34);
  for (const role of Kit.visualRoles) {
    assert.equal(typeof Kit.defaultTheme.visuals[role].geometry, 'function');
    assert.equal(typeof Kit.defaultTheme.visuals[role].material, 'function');
  }
  assert.throws(() => Kit.resolveUiKitTheme('missing' as any), /unknown/);
  assert.throws(() => Kit.resolveUiKitTheme({ ...Kit.defaultTheme, visuals: {} } as any), /Incomplete/);
});

for (const [i, make] of controls.entries()) test(`Default ${i}: theme resolution cannot alter target definitions or current graphics`, () => {
  const object = make(), before = graphics(object), bounds = targets(object);
  object.setTheme('default');
  assert.deepEqual(graphics(object), before);
  assert.deepEqual(targets(object), bounds);
  assert.throws(() => object.setTheme({ ...Kit.defaultTheme, visuals: {} } as any), /Incomplete/);
  assert.deepEqual(graphics(object), before);
  assert.deepEqual(targets(object), bounds);
  object.dispose();
});

for (const [i, make] of controls.entries()) test(`Accent ${i}: meshes differ while interaction targets and fixed hosts survive`, () => {
  const object = make(); object.update(1/60);
  const before = graphics(object), bounds = targets(object), children = object.children.slice();
  const envelope = new THREE.Box3().setFromObject(object);
  const oldGeometries = new Set<THREE.BufferGeometry>(); object.traverse(node => { if ((node as THREE.Mesh).geometry) oldGeometries.add((node as THREE.Mesh).geometry); });
  let disposed = 0; for (const geometry of oldGeometries) geometry.addEventListener('dispose', () => disposed++);
  object.setTheme('accent');
  assert.equal(object.themeId, 'accent');
  assert.notDeepEqual(graphics(object), before);
  const styled = new THREE.Box3().setFromObject(object);
  for (const axis of ['x','y','z'] as const) {
    assert.ok(styled.min[axis] >= envelope.min[axis]-0.00001, `${axis} lower visual bound`);
    assert.ok(styled.max[axis] <= envelope.max[axis]+0.00001, `${axis} upper visual bound`);
  }
  assert.deepEqual(targets(object), bounds); assert.deepEqual(object.children, children);
  assert.equal(disposed, oldGeometries.size);
  object.setTheme('default');
  assert.deepEqual(graphics(object), before);
  assert.equal(disposed, oldGeometries.size);
  object.dispose(); object.dispose();
});

test('both built-ins are complete and custom geometry failure leaves the old style live', () => {
  assert.equal(Kit.resolveUiKitTheme('accent'), Kit.accentTheme);
  for (const theme of [Kit.defaultTheme, Kit.accentTheme]) for (const role of Kit.visualRoles) assert.ok(theme.visuals[role]);
  const object = new Kit.Button({title:'button',shape:'pill',text:'Press'}), before = graphics(object);
  let stagedDisposed = 0;
  const visuals = { ...Kit.accentTheme.visuals,
    buttonWellPill: { ...Kit.accentTheme.visuals.buttonWellPill, geometry: () => { throw new Error('staged failure'); } },
    label: { ...Kit.accentTheme.visuals.label, geometry: (input: Kit.GeometryInput) => { const g=referenceGeometry(input); g.addEventListener('dispose',()=>stagedDisposed++); return g; } },
  };
  assert.throws(() => object.setTheme({...Kit.accentTheme, id:'broken', visuals}), /staged failure/);
  assert.ok(stagedDisposed > 0); assert.equal(object.themeId,'default'); assert.deepEqual(graphics(object),before); object.dispose();
});

test('reference geometry keeps plain grip boxes and exact rounded shape builders', () => {
  const box = referenceGeometry({shape:'plainBox',args:[0.0012,0.0224,0.0012]});
  assert.equal(box.type, 'BoxGeometry'); box.dispose();
  const a = Kit.roundedBox(0.07,0.028,0.008,0.014), b = referenceGeometry({shape:'box',args:[0.07,0.028,0.008,0.014]});
  assert.deepEqual(b.getAttribute('position').array,a.getAttribute('position').array); a.dispose(); b.dispose();
});

/**
 * Glass widens the slider channel to the switch's height (27 mm) with its rounded ends centred on the knob's end
 * positions, so the channel runs up to 7.5 mm past the slider's original track at each end; every other control and
 * axis stays inside its footprint.
 */
const allowance = (theme: string, index: number, axis: 'x' | 'y' | 'z') => theme === 'glass' && (index === 4 || index === 5) && axis === 'x' ? 0.0076 : 0;
/** The trackball keeps its model's geometry in these styles (only materials change). */
const TRACKBALL = 7;
for (const theme of ['glass', 'hardware'] as const) for (const [i, make] of controls.entries()) test(`${theme} ${i}: visuals change inside the footprint while targets and hosts survive`, () => {
  const object = make(); object.update(1/60);
  const before = graphics(object), bounds = targets(object), children = object.children.slice();
  const envelope = new THREE.Box3().setFromObject(object);
  object.setTheme(theme);
  assert.equal(object.themeId, theme);
  if (i !== TRACKBALL) assert.notDeepEqual(graphics(object), before);
  const styled = new THREE.Box3().setFromObject(object);
  for (const axis of ['x','y','z'] as const) {
    assert.ok(styled.min[axis] >= envelope.min[axis] - 0.00001 - allowance(theme, i, axis), `${axis} lower visual bound`);
    assert.ok(styled.max[axis] <= envelope.max[axis] + 0.00001 + allowance(theme, i, axis), `${axis} upper visual bound`);
  }
  assert.deepEqual(targets(object), bounds); assert.deepEqual(object.children, children);
  object.update(1/60);
  object.setTheme('default');
  assert.deepEqual(graphics(object), before);
  object.dispose();
});

test('glass and hardware are complete built-ins listed as theme choices', () => {
  assert.equal(Kit.resolveUiKitTheme('glass'), Kit.glassTheme);
  assert.equal(Kit.resolveUiKitTheme('hardware'), Kit.hardwareTheme);
  for (const theme of [Kit.glassTheme, Kit.hardwareTheme]) for (const role of Kit.visualRoles) assert.ok(theme.visuals[role]);
});

test('Accent builds around any accent colour, one cached definition per colour', () => {
  assert.equal(Kit.accentThemeFor(undefined), Kit.accentTheme);
  assert.equal(Kit.accentThemeFor('#4A7DFF'), Kit.accentTheme);
  assert.equal(Kit.accentThemeFor('orange'), Kit.accentTheme);
  const warm = Kit.accentThemeFor('#ff6a3d');
  assert.equal(Kit.accentThemeFor('#FF6A3D'), warm);
  assert.equal(warm.id, 'accent');
  assert.equal(warm.colors.cap, '#ff6a3d');
  assert.equal(warm.colors.selected, '#ff6a3d');
  assert.notEqual(warm.colors.accent, Kit.accentTheme.colors.accent);
  assert.equal(Kit.resolveUiKitTheme(warm), warm);
  const button = new Kit.Button({ title: 'Press', shape: 'pill', text: 'Press', theme: warm }); button.update(1/60);
  const before = targets(button);
  button.setTheme(Kit.accentTheme); button.update(1/60);
  assert.deepEqual(targets(button), before);
  button.dispose();
});

test('glass panels blur the background but keep its colour, tinted by an authored Board colour', () => {
  const fragment = (material: THREE.Material) => {
    const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' } as never as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile.call(material, shader, null as never);
    return shader.fragmentShader;
  };
  const board = new Kit.Board({ width: 0.3, height: 0.2, color: '#3a7bd5', theme: 'glass' });
  const mesh = board.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  assert.equal(mesh.material.transmission, Kit.PANEL_FROST.regular.transmission, 'frosted: the background shows through, blurred');
  assert.equal(mesh.material.color.getHexString(), '3a7bd5', 'the authored tint');
  // The rim's colour mix keeps all of the background's colour (1.0), where it used to keep 30 % (grey glass).
  assert.match(fragment(mesh.material), /outgoingLight, 1\.0000 \* rimLevel\)/);
  const dialog = new Kit.Dialog({ title: 'Glass', text: 'hi', theme: 'glass' });
  const panes: THREE.MeshPhysicalMaterial[] = [];
  dialog.traverse((o) => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0 && m.roughness === Kit.PANEL_FROST.regular.roughness) panes.push(m); });
  assert.ok(panes.length);
  for (const pane of panes) assert.match(fragment(pane), /outgoingLight, 1\.0000 \* rimLevel\)/);
  board.dispose(); dialog.dispose();
});

test('glass panels frost: ior 1.5 so roughness fully blurs, three levels per component or as the kit default', () => {
  const pane = (object: THREE.Object3D) => { let found: THREE.MeshPhysicalMaterial | undefined; object.traverse((o) => { const m = (o as THREE.Mesh).material; if (!found && m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0 && m.thickness === 0.002) found = m; }); return found!; };
  // three.js blurs transmitted light by roughness x clamp(2 ior - 2, 0, 1): at 1.2 only 40% of the roughness blurred.
  const board = new Kit.Board({ width: 0.3, height: 0.2, theme: 'glass' });
  assert.equal(pane(board).ior, 1.5);
  assert.equal(pane(board).roughness, Kit.PANEL_FROST.regular.roughness, 'regular by default');
  assert.ok(Kit.PANEL_FROST.light.roughness < Kit.PANEL_FROST.regular.roughness && Kit.PANEL_FROST.regular.roughness < Kit.PANEL_FROST.strong.roughness);
  assert.ok(Kit.PANEL_FROST.strong.transmission < Kit.PANEL_FROST.light.transmission, 'stronger frost lets more tint read behind text');
  const strong = new Kit.Board({ width: 0.3, height: 0.2, theme: 'glass', frost: 'strong' });
  const card = new Kit.GlassCard({ title: 'T', text: 'x', theme: 'glass', frost: 'light' });
  const dialog = new Kit.Dialog({ title: 'D', text: 'x', theme: 'glass', frost: 'strong' });
  assert.equal(pane(strong).roughness, Kit.PANEL_FROST.strong.roughness);
  assert.equal(pane(card).roughness, Kit.PANEL_FROST.light.roughness);
  assert.equal(pane(dialog).roughness, Kit.PANEL_FROST.strong.roughness);
  // A component's own frost survives a theme change; the kit default applies to panels without one.
  strong.setTheme('default'); strong.setTheme('glass');
  assert.equal(pane(strong).roughness, Kit.PANEL_FROST.strong.roughness);
  Kit.setDefaultFrost('light');
  try {
    const lighter = new Kit.Board({ width: 0.3, height: 0.2, theme: 'glass' });
    assert.equal(pane(lighter).roughness, Kit.PANEL_FROST.light.roughness);
    lighter.dispose();
  } finally { Kit.setDefaultFrost('regular'); }
  assert.throws(() => Kit.setDefaultFrost('heavy' as never), /frost must be one of light, regular, strong/);
  board.dispose(); strong.dispose(); card.dispose(); dialog.dispose();
});
