import * as THREE from 'three';
import { ON_CAP, onCapColor, type UiKitTheme } from './visual-theme.ts';

type Ink = { color: THREE.Color; alpha: number };
const capInks = new WeakMap<UiKitTheme, { rest: Ink; pressed: Ink }>();
let inkContext: CanvasRenderingContext2D | null = null;

function cssInk(style: string, fallback: Ink): Ink {
  // Use the glyph canvases' CSS parser, including modern rgb() and other colour spaces.
  const ctx = inkContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;
  const fallbackAlpha = Math.round(fallback.alpha * 255).toString(16).padStart(2, '0');
  ctx.fillStyle = `#${fallback.color.getHexString()}${fallbackAlpha}`;
  ctx.fillStyle = style;
  if (/^#[\da-f]{6}$/i.test(ctx.fillStyle)) return { color: new THREE.Color(ctx.fillStyle), alpha: 1 };
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { color: new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace), alpha: a / 255 };
}

export function capInkEndpoints(theme: UiKitTheme, pressed: string) {
  let inks = capInks.get(theme);
  if (!inks) {
    const rest = cssInk(onCapColor(theme), { color: new THREE.Color(ON_CAP), alpha: 1 });
    inks = { rest, pressed: cssInk(pressed, rest) };
    capInks.set(theme, inks);
  }
  return inks;
}

type GlyphMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const channels = new WeakMap<THREE.BufferGeometry, { colors: THREE.BufferAttribute; base: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined; alpha?: number }>();

/** Vertex alpha multiplies the mask, leaving recipe/consumer material opacity untouched. */
export function tintCapGlyph(mesh: GlyphMesh, color: THREE.Color, alpha?: number): void {
  mesh.material.color.copy(color);
  if (alpha === undefined) return; // Opaque syntax does not alter the geometry or shader variant.
  const geometry = mesh.geometry;
  let channel = channels.get(geometry);
  if (!channel) {
    const count = geometry.getAttribute('position')?.count ?? 0;
    if (!count) return;
    const base = mesh.material.vertexColors ? geometry.getAttribute('color') : undefined;
    const colors = new THREE.BufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) colors.setXYZ(i, base?.getX(i) ?? 1, base?.getY(i) ?? 1, base?.getZ(i) ?? 1);
    geometry.setAttribute('color', colors);
    mesh.material.vertexColors = true;
    mesh.material.needsUpdate = true;
    channel = { colors, base };
    channels.set(geometry, channel);
  }
  if (alpha === channel.alpha) return;
  channel.alpha = alpha;
  const { colors, base } = channel;
  for (let i = 0; i < colors.count; i++) colors.setW(i, alpha * (base?.itemSize === 4 ? base.getW(i) : 1));
  colors.needsUpdate = true;
}
