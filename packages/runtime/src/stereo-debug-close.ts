import * as THREE from 'three';
import type { DisplayInfo } from './host.ts';
import { markAppOverlay } from './app-ui-scope.ts';
import type { PanelFrame } from './stereo.ts';

export const CLOSE_INSET = 6;
export const CLOSE_HIT_SIZE = 48;
export const CLOSE_GLYPH_SIZE = 24;
export const CLOSE_BASE_OUTPUT_HEIGHT = 1080;
const CENTRE = CLOSE_INSET + CLOSE_HIT_SIZE / 2;

/** Size in device pixels relative to the 1080-line reference output. */
export function closeOutputScale(physicalHeight: number): number {
  return Math.min(3, Math.max(1, physicalHeight / CLOSE_BASE_OUTPUT_HEIGHT));
}

export interface EyeSize { width: number; height: number }

export function hitsCloseGlyph(u: number, v: number, eye: EyeSize, unitsPerBaselinePixel: number): boolean {
  const x = (1 - u) * eye.width, y = v * eye.height;
  const inset = CLOSE_INSET * unitsPerBaselinePixel, end = inset + CLOSE_HIT_SIZE * unitsPerBaselinePixel;
  return x >= inset && x <= end && y >= inset && y <= end;
}

/** Screen-plane artwork in the normal scene: both off-axis cameras see the same position in their own eye. */
export function stereoCloseGlyph(doc: Document, display: DisplayInfo) {
  const canvas = doc.createElement('canvas'), samples = 4;
  canvas.width = canvas.height = CLOSE_GLYPH_SIZE * samples;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2 * samples;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 2 * samples;
  ctx.beginPath();
  ctx.moveTo(3 * samples, 3 * samples);
  ctx.lineTo(21 * samples, 21 * samples);
  ctx.moveTo(21 * samples, 3 * samples);
  ctx.lineTo(3 * samples, 21 * samples);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  const root = new THREE.Group();
  root.name = 'app-debug-close-stereo';
  root.matrixAutoUpdate = false;
  root.renderOrder = Number.MAX_SAFE_INTEGER; // UI, then hands and the ordinary scene mouse cursor, in each eye.
  root.userData.ambientOcclusion = false;
  markAppOverlay(root);
  mesh.raycast = () => {}; // It is not a scene/hand target.
  root.add(mesh);
  let last: number | undefined, hoverScale = 1;
  return {
    update(scene: THREE.Scene, panel: PanelFrame, eye: EyeSize, unitsPerBaselinePixel: number, visible: boolean, hovered: boolean, now: number) {
      const dt = last === undefined ? 1000 / 60 : Math.max(0, now - last);
      last = now;
      const opacity = visible ? hovered ? 1 : .55 : 0;
      material.opacity += (opacity - material.opacity) * Math.min(1, dt / 160);
      hoverScale += ((hovered ? 1.15 : 1) - hoverScale) * Math.min(1, dt / 120);
      if (!visible && material.opacity < .005) { root.removeFromParent(); return; }
      const mx = display.widthM / eye.width * unitsPerBaselinePixel, my = display.heightM / eye.height * unitsPerBaselinePixel;
      root.matrix.copy(panel.toWorld);
      mesh.position.set(display.widthM / 2 - CENTRE * mx, display.heightM / 2 - CENTRE * my, 0);
      mesh.scale.set(CLOSE_GLYPH_SIZE * mx * hoverScale, CLOSE_GLYPH_SIZE * my * hoverScale, 1);
      if (root.parent !== scene) scene.add(root);
      root.matrixWorldNeedsUpdate = true;
    },
    detach() { root.removeFromParent(); material.opacity = 0; hoverScale = 1; last = undefined; },
    dispose() { root.removeFromParent(); mesh.geometry.dispose(); material.dispose(); texture.dispose(); },
  };
}
