// Hardware: controls as real panel hardware. Dark machined housings, a white dome push button in a bezel with a lit
// ring, a toggle with an indicator window, a black knob with radial lit ticks, and a block thumb on a bare rail.
// Lights are part of each housing (see `led`): they follow the controls' animated colours, so state shows as light.
// Shapes only change inside each role's authored bounds; targets, layout and interaction stay untouched.
import * as THREE from 'three';
import { slab } from './accent-theme.ts';
import { led, merge, paint } from './theme-shaders.ts';
import { iconStrokeFor } from './theme.ts';
import { referenceGeometry, type GeometryInput, type UiKitTheme, type VisualRole, type VisualRecipe } from './visual-theme.ts';

const LIGHT = '#59e3ff';
const COLORS = {
  background: '#1b1e24', base: '#2a2f3a', well: '#14171c',
  // cap: the buttons' and dial's animated body colour (their housings are fixed); capDark: an unlit key light.
  cap: '#e4e7ec', capDark: '#1f2836', track: '#1d2636', accent: LIGHT,
  text: '#e8ecf2', muted: '#8a94a6', done: '#5bd18b', onCap: '#e8ecf2', selected: LIGHT,
} as const;
const HOUSING = '#262c38', BEZEL = '#2e3442', RAIL = '#0c0e12', THUMB = '#1a1e26', KNOB = THUMB;

const DIAL_TO_ROUND = 0.024 / 0.022;
/** The corner radius of every key-like body (switch housing, buttons). */
const CORNER = 0.0022;
/** The dial pointer's light (width, length), shared by the slider thumb's slot. */
const POINTER_W = 0.00185, POINTER_L = 0.0121;

/** A turned profile (x radius, y height) about z, spanning z 0..max height. */
const turn = (points: [number, number][], segments = 64) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments).rotateX(Math.PI / 2);

/** A square bezel around a key of (w - 8 mm) x (h - 8 mm), with a lit outline standing just above it around the key. */
function keyBezel(w: number, h: number, depth: number): THREE.BufferGeometry {
  const capW = w - 0.008, capH = h - 0.008;
  return merge([paint(slab(w, h, depth, CORNER + 0.002, 0.0008), 0), paint(slab(capW + 0.0032, capH + 0.0032, depth + 0.0002, CORNER + 0.0016, 0.0004), 1)]);
}
/** A machined knob: tall wall with a chamfer into a flat top. */
function knob(radius: number, depth: number): THREE.BufferGeometry {
  return turn([[0, 0], [radius, 0], [radius, depth * 0.82], [radius * 0.9, depth], [0, depth]], 48);
}

function geometry(role: VisualRole, input: GeometryInput): THREE.BufferGeometry {
  const a = input.args;
  switch (role) {
    case 'board': return slab(a[0], a[1], a[2], Math.min(a[3], 0.006), 0.0008);
    // Buttons share the switch's shape: square bodies with small rounded corners, in a bezel with a lit outline.
    case 'buttonWellRound': { const c = (a[0] - 0.004) * 2; return keyBezel(c + 0.008, c + 0.008, a[1]); }
    case 'buttonWellPill': return keyBezel(a[0], a[1], a[2]);
    case 'buttonRound': return slab(a[0] * 2, a[0] * 2, a[1], CORNER, 0.0016);
    case 'buttonPill': { const [w, h, d] = a; return slab(w, h, d, CORNER, 0.0016); }
    case 'switchTrack': {
      // A housing with an indicator strip along its lower edge, below the sliding thumb.
      const [w, h, d] = a;
      const window = slab(w * 0.62, 0.0011, 0.0005, 0.0005, 0.0001).translate(0, -h / 2 + 0.0021, d);
      return merge([paint(slab(w, h, d, CORNER, 0.0008), 0), paint(window, 1)]);
    }
    // The switch thumb is the slider thumb's block without a light: the strip below shows the state.
    case 'switchKnob': { const [r, d] = a, size = r * 1.8; return slab(size, size, d, 0.0014, 0.0008); }
    case 'segmentWell': { const [w, h, d] = a; return slab(w, h, d, 0.0024, 0.0008); }
    case 'segmentCap': {
      // A key with its own indicator strip along the lower edge, like the switch's. The body sits a little higher
      // than the label, so the label reads centred on the key rather than high.
      const [w, h, d] = a, lift = 0.0009;
      // The strip is sunk into the face so it stands no higher than the label above the key.
      const light = slab(w * 0.62, 0.0011, 0.0005, 0.0005, 0.0001).translate(0, -h / 2 + 0.0021, d - 0.0002);
      return merge([paint(slab(w, h, d, 0.0018, 0.0009), 0), paint(light, 1)]).translate(0, lift, 0);
    }
    case 'sliderTrack': {
      // A bare rail on standoffs.
      const [l, h, d] = a, rail = slab(l, h * 0.4, d * 0.5, h * 0.12, 0.0004).translate(0, 0, d * 0.5), parts = [paint(rail, 0)];
      for (const x of [-0.42, -0.14, 0.14, 0.42]) parts.push(paint(new THREE.CylinderGeometry(0.0012, 0.0012, d * 0.5, 12).rotateX(Math.PI / 2).translate(x * l, 0, d * 0.25), 0));
      return merge(parts);
    }
    case 'sliderFill': { if (input.shape === 'empty') return new THREE.BufferGeometry(); const [w, h, d] = a; return paint(slab(w, h * 0.28, d, h * 0.14, 0.0002), 1); }
    case 'sliderHandle': {
      // A block thumb with a light slot in its face: the dial pointer's size and light.
      const [w, h, d] = a, slot = slab(POINTER_W, POINTER_L, 0.0005, POINTER_W / 2, 0.0002).translate(0, 0, d);
      return merge([paint(slab(w, h, d, 0.0014, 0.0008), 0), paint(slot, 1)]);
    }
    case 'sliderGrip': return new THREE.BufferGeometry();
    case 'sliderDetent': return turn([[0, 0], [a[0] * 0.9, 0], [a[0] * 0.9, a[1] * 0.5], [a[0] * 0.6, a[1]], [0, a[1]]], 16);
    case 'dialWell': return new THREE.BufferGeometry();
    case 'dialKnob': return knob(a[0] * DIAL_TO_ROUND, a[1]);
    case 'dialPointer': return paint(slab(POINTER_W, POINTER_L, a[2], POINTER_W / 2, 0.0002), 1);
    case 'dialTick': {
      // Radial bars instead of dots, at the outer edge of the dial's footprint.
      if (a.length < 6) return referenceGeometry(input);
      const [r, d, , angle, ring, outer] = a, length = 0.0042, mid = outer - length / 2 - ring;
      // The whole bar is a light: the dial animates its colour from unlit to lit as the value passes it.
      return paint(new THREE.BoxGeometry(length, r * 0.7, d).rotateZ(angle).translate(Math.cos(angle) * mid, Math.sin(angle) * mid, d / 2), 1);
    }
    case 'glassEdge': return new THREE.BufferGeometry();
    default: return referenceGeometry(input);
  }
}

function material(role: VisualRole, authored: THREE.Material): THREE.Material {
  if (role === 'dialogFilm' && authored instanceof THREE.MeshBasicMaterial) { authored.color.set(LIGHT); authored.opacity = 0.04; return authored; }
  if (!(authored instanceof THREE.MeshPhysicalMaterial) || role.startsWith('robot')) return authored;
  const finish = (color: string | null, roughness: number, metalness: number) => {
    if (color) authored.color.set(color); authored.roughness = roughness; authored.metalness = metalness;
  };
  switch (role) {
    case 'board': finish('#1e2229', 0.55, 0.5); return authored;
    case 'dialogPane':
      authored.transmission = 0; authored.thickness = 0; finish('#20252e', 0.5, 0.45); authored.clearcoat = 0.3; authored.clearcoatRoughness = 0.4; return authored;
    // Lit housings: the material's colour is the light (fixed or animated by the control); the housing stays as built.
    case 'buttonWellRound': case 'buttonWellPill': finish(LIGHT, 0.45, 0.4); return led(authored, { housing: BEZEL, glow: 2.2 });
    case 'switchTrack': finish(null, 0.45, 0.4); return led(authored, { housing: HOUSING, glow: 2.4 });
    case 'segmentCap': finish(null, 0.45, 0.35); return led(authored, { housing: HOUSING, glow: 2.4 });
    case 'sliderHandle': finish(null, 0.4, 0.4); return led(authored, { housing: THUMB, glow: 1.4, light: LIGHT });
    case 'dialTick': finish(null, 0.4, 0); return led(authored, { housing: '#000000', glow: 2.2 });
    // The knob is the slider thumb's housing (colour and finish); hover and press still show as a faint emissive.
    case 'dialKnob': finish(null, 0.4, 0.4); return led(authored, { housing: KNOB });
    case 'dialPointer': finish(null, 0.3, 0); return led(authored, { housing: KNOB, glow: 1.4, light: LIGHT });
    case 'sliderFill': finish(null, 0.3, 0); return led(authored, { housing: RAIL, glow: 1.2, light: LIGHT });
    // Buttons are dark keys like the tabs' (a fixed housing); hover and press still show as the cyan emissive tint.
    case 'buttonRound': case 'buttonPill': finish(null, 0.45, 0.35); return led(authored, { housing: HOUSING });
    case 'switchKnob': finish(null, 0.4, 0.4); return led(authored, { housing: THUMB });
    case 'segmentWell': finish('#14181f', 0.6, 0.4); return authored;
    case 'sliderTrack': finish(RAIL, 0.35, 0.6); return authored;
    case 'sliderDetent': finish('#5b6372', 0.3, 0.8); return authored;
    default: return authored;
  }
}

export function createHardwareTheme(reference: UiKitTheme, roles: readonly VisualRole[]): UiKitTheme {
  return Object.freeze({
    id: 'hardware', colors: Object.freeze({ ...COLORS }),
    typography: Object.freeze({ ...reference.typography }),
    icon: Object.freeze({ stroke: iconStrokeFor(POINTER_W), lineCap: 'round', lineJoin: 'round' }),
    visuals: Object.freeze(Object.fromEntries(roles.map(role => [role, Object.freeze({
      geometry: (input: GeometryInput) => geometry(role, input), material: (authored: THREE.Material) => material(role, authored),
    })])) as Record<VisualRole, VisualRecipe>),
  });
}
