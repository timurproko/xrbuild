// The UI Kit loading sheet and the host confirmation share the same glass, rim, type metrics, and arrival motion.
import * as THREE from 'three';
import { withFrost, type Frost } from './frost.ts';
import { GlassEdge } from './glass-edge.ts';
import { approach, glass, roundedBox } from './theme.ts';
import { styleMesh } from './visual-theme.ts';

// Metres, in the sheet's own layout frame.
export const DIALOG_CHROME = Object.freeze({ radius: .014, depth: .006, bevel: .0005, filmInset: .002,
  filmOpacity: .14, headingInset: .022, headingSize: .011, headingWeight: 700, actionInset: .028, face: .0075,
  restingScale: .9, motionRate: 14, hidden: .02 });

export const dialogProgress = (current: number, target: number, dt: number) => approach(current, target, dt, DIALOG_CHROME.motionRate);
export const dialogScale = (progress: number) => DIALOG_CHROME.restingScale + (1 - DIALOG_CHROME.restingScale) * progress;

/** Authored surface for Dialog (including loading sheets). Recipes may turn it into satin or keep optical glass. */
export function dialogSurface(width: number, height: number, frost?: Frost, shape: { radius: number; depth: number } = DIALOG_CHROME) {
  const { radius, depth } = shape;
  const { bevel, filmInset, filmOpacity } = DIALOG_CHROME;
  const pane = [width, height, depth, radius, bevel] as const;
  const film = [width - filmInset, height - filmInset, bevel, radius - filmInset / 2] as const;
  const body = styleMesh(new THREE.Mesh(roundedBox(...pane), withFrost(glass(), frost)), 'dialogPane', { shape: 'box', args: pane });
  const veil = styleMesh(new THREE.Mesh(roundedBox(...film), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true,
    opacity: filmOpacity, depthWrite: false })), 'dialogFilm', { shape: 'box', args: film });
  veil.position.z = depth + .0002; veil.userData.keepLook = true;
  const edge = new GlassEdge({ width, height, radius }); edge.position.z = depth + .0005;
  return { pane: body, film: veil, edge };
}