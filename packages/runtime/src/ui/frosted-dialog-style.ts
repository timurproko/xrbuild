// The raised glass UI recipe: metre dimensions, colours and the authored cap finish used by settings sheets.
import * as THREE from 'three';
import { glassTheme, type UiKitTheme } from './visual-theme.ts';
import { roundedBox } from './theme.ts';

export const FROSTED_SHEET = Object.freeze({ radius: .016, depth: .007, paneZ: -.003, rimZ: .0045, faceZ: .006,
  titleSize: .017, titleWeight: 600, titleInset: .041, inset: .026,
  primary: '#055c9d', neutral: '#424750', tint: '#e4f5ff', ink: '#102f50', lift: .32, coverage: .84,
  pillScale: [1.18, 1.18, .72] as const });

const frost = (material: THREE.Material) => {
  const pane = material as THREE.MeshPhysicalMaterial;
  pane.color.set(FROSTED_SHEET.tint);
  pane.emissive.copy(new THREE.Color(FROSTED_SHEET.tint)).multiplyScalar(FROSTED_SHEET.lift);
  pane.transparent = true; pane.depthWrite = false;
  return pane;
};

export const frostedDialogTheme: UiKitTheme = {
  ...glassTheme, typography: { ...glassTheme.typography, color: FROSTED_SHEET.ink },
  visuals: { ...glassTheme.visuals, dialogPane: { ...glassTheme.visuals.dialogPane, material(m) {
    return frost(glassTheme.visuals.dialogPane.material(m));
  } } },
};

/** Same shallow rounded cap with the Kit Button's actual face position, press travel, and text scale. */
export function frostedPillTheme(variant: 'primary' | 'neutral'): UiKitTheme {
  const color = FROSTED_SHEET[variant];
  return {
    ...glassTheme,
    // Settings' Close uses the neutral cap with the ordinary glass hover/press highlight, not the blue menu accent.
    colors: { ...glassTheme.colors, cap: color, onCap: '#ffffff' },
    visuals: { ...glassTheme.visuals, buttonPill: {
      geometry: ({ args: [w, h, face] }) => roundedBox(w, h, h / 8, h / 2).translate(0, 0, face - h / 8),
      material(m) {
        const cap = m as THREE.MeshPhysicalMaterial;
        cap.setValues({ color, roughness: .48, metalness: 0, transmission: 0,
          transparent: true, opacity: 1, envMapIntensity: .25 });
        return cap;
      },
    } },
  };
}
