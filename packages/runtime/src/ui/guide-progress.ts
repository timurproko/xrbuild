// The GuideBar's progress meters. Three styles share one contract: a soft track in the theme's muted colour and a crisp
// accent capsule eased toward the value, shaded by a subtle top-to-bottom tonal gradient with a very faint highlight line
// along its top edge. No glow, halo or flare: at 100% the whole fill brightens gently and settles a touch lighter. All are
// flat meshes on the bar's face, so both eyes of a 3D display draw them.
//   edge: a 3.6 mm capsule along the lower inside of the bar, centred with equal margins, clear of the controls (default);
//   ring: a ring around the gesture icon, filling clockwise from the top;
//   wash: the bar's inside fills from the left with a translucent accent behind the text.
import * as THREE from 'three';

export type GuideProgressStyle = 'edge' | 'ring' | 'wash';
export const GUIDE_PROGRESS_STYLES: readonly GuideProgressStyle[] = Object.freeze(['edge', 'ring', 'wash']);

/** Where a meter may draw, metres in the bar's face plane. */
export interface MeterFrame {
  /** the bar's width and height */
  width: number; height: number;
  /** the text's left edge and the controls' left edge (the edge style runs between them) */
  textLeft: number; controlsLeft: number;
  /** the gesture icon's centre (the ring style's centre) */
  iconX: number;
}

export interface MeterState {
  /** the shown value 0..1 (already eased) */
  value: number;
  /** 0..1: how fast it is advancing (kept for callers; the fill no longer lights a head) */
  moving: number;
  /** 0..1: the finish, decaying after 100% is reached (a gentle brightening of the whole fill) */
  pulse: number;
  /** 0..1: settled at 100% */
  done: number;
  /** the bar's own fade (shown x enabled) */
  opacity: number;
}

export interface Meter {
  readonly root: THREE.Group;
  /** every geometry, material and texture it made, for the bar to release once */
  readonly owned: Set<{ dispose(): void }>;
  setColors(accent: THREE.ColorRepresentation, muted: THREE.ColorRepresentation): void;
  update(state: MeterState): void;
}

/** A flat rounded rectangle (fully round ends) `w` x `h` metres, centred; its width is kept in userData. */
export function roundedRect(w: number, h: number, segments = 12): THREE.BufferGeometry {
  const r = Math.min(h / 2, w / 2), shape = new THREE.Shape(), x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y); shape.lineTo(x + w - r, y); shape.absarc(x + w - r, y + h / 2, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(x + r, y + h); shape.absarc(x + r, y + h / 2, r, Math.PI / 2, Math.PI * 1.5, false);
  const geometry = new THREE.ShapeGeometry(shape, segments);
  // UVs across the shape's box, so a vertical gradient map shades it top to bottom.
  const uv = geometry.attributes.uv as THREE.BufferAttribute, position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (position.getX(i) - x) / w, (position.getY(i) - y) / h);
  geometry.userData.width = w;
  return geometry;
}

const canvasTexture = (w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); if (x) paint(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
/**
 * The fill's tone, multiplied by the accent: a subtle gradient from the accent itself at the top to a slightly deeper
 * shade below, with a very faint lighter line along the top edge (the light catching the capsule's rim).
 */
const sheen = () => canvasTexture(4, 64, (x) => {
  const g = x.createLinearGradient?.(0, 0, 0, 64);
  if (!g) return;
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.08, '#ffffff'); g.addColorStop(0.12, '#f3f3f3'); g.addColorStop(1, '#cfcfcf');
  x.fillStyle = g; x.fillRect(0, 0, 4, 64);
});

/** The parts every style shares: track and fill (with its tone); colours and the gentle finish. */
function parts(owned: Set<{ dispose(): void }>) {
  const own = <T extends { dispose(): void }>(r: T) => { owned.add(r); return r; };
  const flat = (opacity: number, map?: THREE.Texture) => own(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity, depthWrite: false, ...(map ? { map } : {}) }));
  const track = new THREE.Mesh(own(new THREE.BufferGeometry()), flat(0.35));
  const fill = new THREE.Mesh(own(new THREE.BufferGeometry()), flat(1, own(sheen())));
  fill.position.z = 0.0001;
  for (const mesh of [track, fill]) mesh.userData.keepLook = true;
  const accent = new THREE.Color(), muted = new THREE.Color(), white = new THREE.Color('#ffffff');
  return {
    track, fill, own,
    setColors(a: THREE.ColorRepresentation, m: THREE.ColorRepresentation) { accent.set(a); muted.set(m); track.material.color.copy(muted); },
    /** Colours and opacities for this frame: at the finish the whole fill brightens gently, then settles a touch lighter. */
    paint(state: MeterState, trackOpacity = 0.35) {
      fill.material.color.copy(accent).lerp(white, 0.2 * state.pulse + 0.1 * state.done);
      fill.material.opacity = state.opacity;
      track.material.opacity = trackOpacity * state.opacity * (1 - 0.4 * state.done);
    },
    /** Replaces a mesh's geometry, releasing the old one. */
    reshape(mesh: THREE.Mesh, next: THREE.BufferGeometry) { owned.delete(mesh.geometry); mesh.geometry.dispose(); mesh.geometry = own(next); },
  };
}

/** The edge capsule: 3.6 mm, its bottom 6.4 mm above the bar's lower edge (balanced with the text block above it). */
const EDGE_H = 0.0036, EDGE_BOTTOM = 0.0064, EDGE_GAP = 0.002;
function edgeMeter(frame: MeterFrame): Meter {
  const owned = new Set<{ dispose(): void }>(), p = parts(owned), root = new THREE.Group();
  // Centred in the bar with equal margins: as wide as the room up to the controls allows on both sides (the round ends
  // without controls), so it sits under the content as one symmetric line.
  const half = Math.max(0.01, Math.min(frame.controlsLeft - EDGE_GAP, frame.width / 2 - frame.height / 2));
  const width = 2 * half;
  root.position.set(0, -frame.height / 2 + EDGE_BOTTOM + EDGE_H / 2, 0);
  p.reshape(p.track, roundedRect(width, EDGE_H));
  p.reshape(p.fill, roundedRect(EDGE_H, EDGE_H));
  root.add(p.track, p.fill);
  return {
    root, owned, setColors: p.setColors,
    update(state) {
      const w = Math.max(EDGE_H, state.value * width);
      if (Math.abs(w - (p.fill.geometry.userData.width as number)) > 0.0002) p.reshape(p.fill, roundedRect(w, EDGE_H));
      p.fill.visible = state.value > 0.003;
      p.fill.position.x = -width / 2 + (p.fill.geometry.userData.width as number) / 2;
      p.paint(state);
    },
  };
}

const RING_R = 0.0145, RING_W = 0.0024;
function ringMeter(frame: MeterFrame): Meter {
  const owned = new Set<{ dispose(): void }>(), p = parts(owned), root = new THREE.Group();
  root.position.set(frame.iconX, 0, 0);
  p.reshape(p.track, new THREE.RingGeometry(RING_R - RING_W / 2, RING_R + RING_W / 2, 64));
  root.add(p.track, p.fill);
  let built = -1;
  return {
    root, owned, setColors: p.setColors,
    update(state) {
      const v = THREE.MathUtils.clamp(state.value, 0, 1);
      if (Math.abs(v - built) > 0.002) {
        built = v;
        const length = Math.max(0.0001, v * Math.PI * 2);
        p.reshape(p.fill, new THREE.RingGeometry(RING_R - RING_W / 2, RING_R + RING_W / 2, Math.max(3, Math.ceil(64 * v)), 1, Math.PI / 2 - length, length));
      }
      p.fill.visible = v > 0.003;
      p.paint(state, 0.3);
    },
  };
}

const WASH_INSET = 0.0022;
function washMeter(frame: MeterFrame): Meter {
  const owned = new Set<{ dispose(): void }>(), p = parts(owned), root = new THREE.Group();
  const h = frame.height - 2 * WASH_INSET, width = frame.width - 2 * WASH_INSET;
  root.position.set(0, 0, -0.0006);  // behind the text
  p.reshape(p.track, new THREE.BufferGeometry());
  p.reshape(p.fill, roundedRect(h, h, 16));
  root.add(p.fill);
  return {
    root, owned, setColors: p.setColors,
    update(state) {
      const w = Math.max(h, state.value * width);
      if (Math.abs(w - (p.fill.geometry.userData.width as number)) > 0.0002) p.reshape(p.fill, roundedRect(w, h, 16));
      p.fill.visible = state.value > 0.003;
      p.fill.position.x = -width / 2 + (p.fill.geometry.userData.width as number) / 2;
      p.paint(state, 0);
      // A translucent wash, so the text over it keeps its contrast; the finish lifts it a little.
      p.fill.material.opacity = state.opacity * (0.32 + 0.12 * state.done + 0.25 * state.pulse);
    },
  };
}

export function createMeter(style: GuideProgressStyle, frame: MeterFrame): Meter {
  return style === 'ring' ? ringMeter(frame) : style === 'wash' ? washMeter(frame) : edgeMeter(frame);
}
