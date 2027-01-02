// Glass: every control is frosted glass in the visionOS manner. Bodies are see-through, pillowy and lit along their
// silhouette; panels refract and blur what is behind them; the few solid parts (switch thumb, slider fill, marks) are
// white. Shapes only change inside each role's authored bounds; targets, layout and interaction stay untouched.
import { frostOf, type Frost } from './frost.ts';
import * as THREE from 'three';
import { slab, puck } from './accent-theme.ts';
import { highlight, led, rim, shadowPlate, softShadow } from './theme-shaders.ts';
import { iconStrokeFor } from './theme.ts';
import { referenceGeometry, type GeometryInput, type UiKitTheme, type VisualRole, type VisualRecipe } from './visual-theme.ts';

const COLORS = {
  background: '#15181d', base: '#3a4150', well: '#0d1015',
  // Body colours tint what shows through the glass; hover and press lift it toward white (and add a faint glow).
  cap: '#eef0f4', capDark: '#2a2a2a', track: '#6b727e', accent: '#ffffff',
  text: '#f4f7fb', muted: '#d3d9e2', done: '#5bd18b', onCap: '#ffffff', onCapPressed: '#566171', selected: '#ffffff',
} as const;

/** Panel glass tints (neutral unless the app authors a colour) and how much of the background's colour survives: all. */
export const PANEL_TINT = Object.freeze({ board: '#8d939d', pane: '#b9bec7' });
/** Panel glass per frost level: roughness (blur, with ior 1.5) and transmission (below 1 lets the tint read). */
export const PANEL_FROST: Readonly<Record<Frost, { roughness: number; transmission: number }>> = Object.freeze({
  light: Object.freeze({ roughness: 0.38, transmission: 0.99 }),
  regular: Object.freeze({ roughness: 0.5, transmission: 0.97 }),
  strong: Object.freeze({ roughness: 0.66, transmission: 0.94 }),
});
export const PANEL_SATURATION = 1;
export const DIALOG_GLASS_FILM = .06;

/** How much each glass part lifts what shows through it: raised glass is a little lighter than the space behind. */
const LIFT: Partial<Record<VisualRole, number>> = {
  buttonPill: 0.07, buttonRound: 0.07, segmentWell: 0, fieldWell: 0, switchTrack: 0.02, sliderTrack: 0, dialKnob: 0.07,
  dialTick: 0.25, sliderDetent: 0.2, robotHead: 0.08, robotNose: 0.08,
};
/** Recessed parts (trays and channels) are darker glass sunk into the panel; the rest are lighter, raised glass. */
/** Recessed like the slider channels: the tab tray too, so every track-like base is one dark, sunken glass. */
const recessed = new Set<VisualRole>(['sliderTrack', 'switchTrack', 'segmentWell', 'fieldWell']);
/** Solid white parts: switch thumb, slider fill, the marks drawn on glass. */
const solid = new Set<VisualRole>(['sliderFill', 'dialPointer']);
/** Wells become soft contact shadows under the raised glass. */
const shadows = new Set<VisualRole>(['buttonWellPill', 'buttonWellRound', 'dialWell']);
const flat = new Set<VisualRole>(['label', 'icon', 'touchCursor', 'glassEdge', 'trackballRing', 'trackballShell']);

/** Soft but shallow fillets: enough curve for the edge light to run along, flat faces like visionOS glass. */
const PILLOW = 0.0018;
const DIAL_TO_ROUND = 0.024 / 0.022;
/** Slider channel height and the inset of its fill and knob. */
const CHANNEL = 0.027, INSET = 0.002, KNOB = CHANNEL / 2 - INSET, PLATE = 0.0008;
const MARK_W = 0.00205, MARK_L = 0.011, MARK_D = 0.0006;

/** A round glass body with a fully rounded edge (no straight wall), turned about z (0..depth). */
function pebble(radius: number, depth: number): THREE.BufferGeometry {
  const f = Math.min(depth / 2, radius * 0.35), points = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; points.push(new THREE.Vector2(radius - f + Math.cos(a) * f, depth / 2 + Math.sin(a) * (depth / 2))); }
  // A slight dome on the face catches the light like a lens.
  points.push(new THREE.Vector2((radius - f) * 0.5, depth + depth * 0.04), new THREE.Vector2(0, depth + depth * 0.05));
  return new THREE.LatheGeometry(points.map(p => new THREE.Vector2(p.x, Math.min(p.y, depth))), 64).rotateX(Math.PI / 2);
}

function geometry(role: VisualRole, input: GeometryInput): THREE.BufferGeometry {
  const a = input.args;
  if (role === 'buttonWellPill') { const [w, h] = a, cw = w - 0.008, ch = h - 0.008; return shadowPlate(cw, ch, ch / 2, 0.0045, 0.0004, -0.0012); }
  if (role === 'buttonWellRound') { const c = (a[0] - 0.004) * 2; return shadowPlate(c, c, c / 2, 0.0045, 0.0004, -0.0012); }
  if (role === 'dialWell') { const c = (a[0] - 0.012) * DIAL_TO_ROUND * 2; return shadowPlate(c, c, c / 2, 0.006, 0.0004, -0.0015); }
  if (flat.has(role) || role.startsWith('robot') || role === 'dialogFilm') return referenceGeometry(input);
  // Tabs: the selected pill sits inset in the tray, a little smaller than its key.
  if (role === 'segmentCap') { const [w, h, d] = a, inset = 0.0018; return slab(w - inset, h - 2 * inset, d, (h - 2 * inset) / 2, 0.0008); }
  // The switch matches the slider: a recessed channel with a flat white knob sunk into it, concentric with its ends.
  // Channels are thin plates at the back: a pressed knob sinks toward the plate but never behind (and so through) its glass.
  if (role === 'switchTrack') { const [w, h] = a; return slab(w, h, PLATE, h / 2, 0.0003); }
  if (role === 'switchKnob') return puck(0.015 - INSET, 0.007, 0.0012).translate(0, 0, -0.0066);
  // The visionOS slider: a thick recessed channel, a wide light fill inside it and a small white knob riding in it.
  // The channel's rounded ends are centred on the knob's end positions, so at 0 and 1 the knob sits concentric in them.
  // The tab tray is the same thin channel plate as the slider's and the switch's.
  if (role === 'segmentWell') { const [w, h] = a; return slab(w, h, PLATE, h / 2, 0.0003); }
  // A text field's well keeps the reference's corners, so one line and several read as the same part.
  if (role === 'fieldWell') { const [w, h, , r] = a; return slab(w, h, PLATE, r, 0.0003); }
  if (role === 'sliderTrack') { const [l, h] = a; return slab(l - h + CHANNEL, CHANNEL, PLATE, CHANNEL / 2, 0.0003); }
  if (role === 'sliderFill') {
    if (input.shape === 'empty') return new THREE.BufferGeometry();
    // The fill is placed for the reference's thin fill; reach back to the channel's inner end.
    // Its left end matches the knob at 0 (slightly smaller), so it hides behind the knob there; its right end runs on
    // under the knob to the knob's centre-concentric cap, so it meets the knob with straight edges, not a rounded tip.
    const [w, h] = a, fill = KNOB * 2 - 0.0003, reach = (fill - h) / 2, under = KNOB - h / 2 - 0.0004;
    return slab(w + reach + under, fill, PLATE * 2, fill / 2, 0.0004).translate((under - reach) / 2, 0, 0);
  }
  // A flat-sided puck whose wall stands above the fill's top, so the fill never shows around it at an angle.
  if (role === 'sliderHandle') return puck(KNOB, 0.0071, 0.0012).translate(0, 0, -0.0035);
  if (role === 'sliderGrip') return new THREE.BufferGeometry();
  let result: THREE.BufferGeometry;
  switch (input.shape) {
    case 'box': {
      const [w, h, d, r = Math.min(w, h) / 2] = a;
      if (role === 'board' || role === 'dialogPane') return slab(w, h, d, r, Math.min(d * 0.45, 0.0025));
      // Pill buttons keep their authored radius.
      result = slab(w, h, d, r, PILLOW);
      break;
    }
    case 'roundedDisc': result = pebble(a[0] * (role === 'dialKnob' ? DIAL_TO_ROUND : 1), a[1]); break;
    case 'disc': {
      result = puck(a[0], a[1]);
      if (role === 'dialTick' && a.length >= 6) { const [r, , , angle, ring, outer] = a, out = outer - r - 0.0001 - ring; result.translate(Math.cos(angle) * out, Math.sin(angle) * out, 0); }
      break;
    }
    case 'plainBox': result = a[3] === 0 ? slab(MARK_W, MARK_L, MARK_D, MARK_W / 2) : new THREE.BufferGeometry(); break;
    default: return referenceGeometry(input);
  }
  return input.finish ? input.finish(result) : result;
}

function material(role: VisualRole, authored: THREE.Material): THREE.Material {
  if (!(authored instanceof THREE.MeshPhysicalMaterial)) {
    // The dialog's film is a faint white veil over the pane.
    if (role === 'dialogFilm' && authored instanceof THREE.MeshBasicMaterial) authored.opacity = DIALOG_GLASS_FILM;
    return authored;
  }
  if (shadows.has(role)) { authored.transparent = true; authored.depthWrite = false; return softShadow(authored, 0.28); }
  if (role === 'board' || role === 'dialogPane') {
    // Frosted, refracting glass: the scene behind shows through, blurred and slightly brightened, in its own colours:
    // panels blur but never desaturate, so a tint (an authored Board colour, kept over this neutral default) tints
    // the background's hues instead of greying them. Shared by the Board, the Dialog and the GlassCard.
    // The frost (frost.ts): three.js blurs transmitted light by roughness x clamp(2 ior - 2, 0, 1), so the panels use
    // ior 1.5 (full blur for their roughness; the old 1.2 cut it to 40%). Less transmission adds a touch of tint behind text.
    const frost = PANEL_FROST[frostOf(authored)];
    authored.color.set(role === 'board' ? PANEL_TINT.board : PANEL_TINT.pane);
    authored.transmission = frost.transmission; authored.thickness = 0.002; authored.ior = 1.5; authored.roughness = frost.roughness; authored.metalness = 0;
    authored.clearcoat = 0; authored.specularIntensity = 0.2;
    return rim(authored, { strength: 1.4, power: 4, lift: 0.015, saturation: PANEL_SATURATION });
  }
  // Tabs: the tray is one raised glass bar; a key has no body of its own, only a soft highlight when selected or hovered.
  if (role === 'segmentCap') { authored.transparent = true; authored.depthWrite = false; authored.transmission = 0; return highlight(authored, 0.26); }
  // The knob stays white whatever its animated body colour; hover and press still show as a glow.
  if (role === 'sliderHandle' || role === 'switchKnob') { authored.roughness = 0.35; authored.metalness = 0; return led(authored, { housing: '#f4f5f7' }); }
  if (solid.has(role)) {
    authored.color.set('#ffffff'); authored.roughness = 0.35; authored.metalness = 0; authored.clearcoat = 0.4; authored.clearcoatRoughness = 0.3;
    if (role === 'sliderFill') { authored.color.set('#dfe2e7'); authored.transparent = true; authored.opacity = 0.88; }
    return authored;
  }
  const lift = LIFT[role];
  if (lift !== undefined) {
    // Frosted bodies: clear glass, strongly blurred by its roughness, no milky reflection on the face; a thin bright
    // edge and a slight lift make it read as a raised pane. Recessed trays and channels darken what is behind instead.
    if (recessed.has(role)) authored.color.set(COLORS.track); else if (role.startsWith('robot')) authored.color.set(COLORS.cap);
    authored.transmission = 1; authored.thickness = 0.0008; authored.ior = 1.2;
    authored.roughness = 0.7; authored.metalness = 0; authored.clearcoat = 0; authored.specularIntensity = 0.25;
    // The switch channel turns from the dark channel to the slider's light fill as it switches on.
    const ramp = role === 'switchTrack' ? { between: [COLORS.track, COLORS.accent] as [string, string], from: COLORS.track, to: '#dfe2e7' } : undefined;
    return recessed.has(role)
      ? rim(authored, { strength: 0.9, power: 3, lift, saturation: 0.3, shade: 0.6, inset: true, ramp })
      : rim(authored, { strength: 2.2, power: 2.6, lift, saturation: 0.35, shade: 0.15 });
  }
  return authored;
}

export function createGlassTheme(reference: UiKitTheme, roles: readonly VisualRole[]): UiKitTheme {
  return Object.freeze({
    id: 'glass', colors: Object.freeze({ ...COLORS }),
    typography: Object.freeze({ ...reference.typography, color: COLORS.text }),
    icon: Object.freeze({ stroke: iconStrokeFor(MARK_W), lineCap: 'round', lineJoin: 'round' }),
    visuals: Object.freeze(Object.fromEntries(roles.map(role => [role, Object.freeze({
      geometry: (input: GeometryInput) => geometry(role, input), material: (authored: THREE.Material) => material(role, authored),
    })])) as Record<VisualRole, VisualRecipe>),
  });
}
