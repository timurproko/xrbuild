import * as THREE from 'three';

/** A shallow relief following the line icon's two 45° strokes. Round both caps and the
 * outside of the bend, then bevel the entire outline so it catches the hand's rim light. */
export function gestureCheck(size: number, hand: THREE.ShaderMaterial): THREE.Mesh<THREE.ExtrudeGeometry, THREE.ShaderMaterial> {
  const shape = new THREE.Shape();
  const r = 0.75, a = Math.PI / 4;
  shape.absarc(-8, 0, r, a, 5 * a, false);
  shape.absarc(-3, -5, r, 5 * a, 7 * a, false);
  shape.absarc(8, 6, r, -a, 3 * a, false);
  shape.lineTo(-3, -5 + Math.SQRT2 * r);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.6, bevelThickness: 1, bevelSize: 1, bevelSegments: 5, curveSegments: 8,
  }).center();
  const material = hand.clone();
  // Share the hand's live theme, but not its wrist mask or opacity.
  for (const key of ['uColor', 'uRim', 'uLight']) material.uniforms[key] = hand.uniforms[key];
  material.uniforms.uForearm.value.setScalar(0);
  material.uniforms.uLens.value = 0;
  const check = new THREE.Mesh(geometry, material);
  check.name = 'GestureCheck';
  check.userData.keepLook = true;
  check.scale.setScalar(size / 30);
  check.position.z = size * 0.07;
  check.renderOrder = 4;
  return check;
}
