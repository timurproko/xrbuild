// Shader hooks a theme recipe can put on a physical control material. Each hook sets its own program cache key,
// because three's default key is the hook's source text, which is the same for every parameter set.
import * as THREE from 'three';

const glsl = (c: THREE.ColorRepresentation) => { const v = new THREE.Color(c); return `vec3(${v.r.toFixed(4)}, ${v.g.toFixed(4)}, ${v.b.toFixed(4)})`; };
const num = (n: number) => n.toFixed(4);
/** The controls' disabled tint (control.ts), for housings that fade with them. */
const DISABLED = glsl('#5a606b');

export interface RimOptions {
  /** light added along grazing edges */
  color?: THREE.ColorRepresentation;
  strength?: number;
  /** fresnel exponent: higher keeps the light closer to the silhouette */
  power?: number;
  /** extra opacity at the silhouette, so a see-through body still has a visible edge */
  edgeAlpha?: number;
  /** flat white added across the face: glass that reads a little lighter than what is behind it */
  lift?: number;
  /** how much colour of what shows through survives (1 all, 0 grey): glass neutralises the room behind it */
  saturation?: number;
  /** darkening of the edges facing away from the key light, so a raised body has a lit top and a shaded bottom */
  shade?: number;
  /** light from below instead of above: a raised mesh drawn as a recess (dark upper lip, lit lower lip) */
  inset?: boolean;
  /**
   * Recolour by state: the control animates the material between `between[0]` and `between[1]` (e.g. a switch's
   * off and on colours); the body shows `from` .. `to` at the same progress, so an off channel can be dark and an
   * on channel light although the animated colours are something else.
   */
  ramp?: { between: [THREE.ColorRepresentation, THREE.ColorRepresentation]; from: THREE.ColorRepresentation; to: THREE.ColorRepresentation };
}
const luminance = (c: THREE.ColorRepresentation) => { const v = new THREE.Color(c); return v.r * 0.299 + v.g * 0.587 + v.b * 0.114; };
/**
 * Glass rim: a fresnel line of light around the silhouette, brightest where the edge faces the key light (upper left,
 * the same as GlassEdge) and shaded where it faces away; optionally desaturates what is seen through the body.
 */
export function rim<T extends THREE.Material>(material: T, o: RimOptions = {}): T {
  const color = glsl(o.color ?? '#ffffff'), strength = num(o.strength ?? 0.9), power = num(o.power ?? 3), edge = num(o.edgeAlpha ?? 0), lift = num(o.lift ?? 0);
  const saturation = num(o.saturation ?? 1), shade = num(o.shade ?? 0), light = o.inset ? 'vec3(0.45, -0.9, 0.4)' : 'vec3(-0.45, 0.9, 0.4)';
  const ramp = o.ramp ? `float rampT = clamp((dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) - ${num(luminance(o.ramp.between[0]))}) / ${num(Math.max(1e-4, luminance(o.ramp.between[1]) - luminance(o.ramp.between[0])))}, 0.0, 1.0);
diffuseColor.rgb = mix(${glsl(o.ramp.from)}, ${glsl(o.ramp.to)}, rampT);` : '';
  const key = `rim:${color}:${strength}:${power}:${edge}:${lift}:${saturation}:${shade}:${light}:${ramp}`;
  // A function, not an arrow: three calls the hook on the live material. The control's disabled fade turns
  // emissiveIntensity down; disabled glass then dims, loses its edge light and most of its colour.
  material.onBeforeCompile = function (this: THREE.Material, shader) {
    const level = this as unknown as { emissiveIntensity?: number };
    shader.uniforms.rimLevel = { get value() { return Math.min(1, level.emissiveIntensity ?? 1); } };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float rimLevel;');
    if (ramp) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
${ramp}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      {
        vec3 rimView = normalize(vViewPosition);
        float rimF = pow(1.0 - clamp(abs(dot(normal, rimView)), 0.0, 1.0), ${power});
        float rimFacing = dot(normal, normalize(${light}));
        float rimKey = clamp(rimFacing, 0.0, 1.0), rimAway = clamp(-rimFacing, 0.0, 1.0);
        outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.299, 0.587, 0.114))), outgoingLight, ${saturation} * rimLevel);
        outgoingLight *= 1.0 - rimF * rimAway * ${shade};
        outgoingLight += ${color} * (rimF * ${strength} * (0.25 + 0.75 * rimKey) * (0.25 + 0.75 * rimLevel) + ${lift} * rimLevel);
        outgoingLight *= 0.55 + 0.45 * rimLevel;
        diffuseColor.a = clamp(diffuseColor.a + rimF * ${edge}, 0.0, 1.0);
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** A soft contact shadow: black, its opacity carried per vertex by the `glow` attribute (1 under the body, 0 at the rim). */
export function softShadow<T extends THREE.Material>(material: T, strength = 0.35): T {
  const amount = num(strength), key = `shadow:${amount}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <opaque_fragment>', `outgoingLight = vec3(0.0);\ndiffuseColor.a = vGlow * vGlow * ${amount};\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Points around a rounded rectangle (counter-clockwise), the same count and spacing for any size. */
export function outline(w: number, h: number, r: number, perCorner = 12): THREE.Vector2[] {
  const hw = w / 2, hh = h / 2, rr = Math.min(r, hw, hh), points: THREE.Vector2[] = [];
  const corners: [number, number, number][] = [[hw - rr, hh - rr, 0], [-hw + rr, hh - rr, Math.PI / 2], [-hw + rr, -hh + rr, Math.PI], [hw - rr, -hh + rr, Math.PI * 1.5]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= perCorner; i++) { const a = a0 + (i / perCorner) * Math.PI / 2; points.push(new THREE.Vector2(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)); }
  return points;
}
/** A flat shadow under a rounded rectangle body: solid under it, fading to nothing `spread` beyond its outline. */
export function shadowPlate(w: number, h: number, r: number, spread: number, z: number, dy = 0): THREE.BufferGeometry {
  const inner = outline(w - spread, h - spread, Math.max(0, r - spread / 2)), outer = outline(w + spread, h + spread, r + spread / 2);
  const position: number[] = [], glow: number[] = [], n = inner.length;
  const push = (p: THREE.Vector2, g: number) => { position.push(p.x, p.y + dy, z); glow.push(g); };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    push(new THREE.Vector2(0, 0), 1); push(inner[i], 1); push(inner[j], 1);
    push(inner[i], 1); push(outer[i], 0); push(outer[j], 0);
    push(inner[i], 1); push(outer[j], 0); push(inner[j], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(position.length).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  return g;
}

export interface LedOptions {
  /** the fixed colour of every unlit part (glow 0); the material's own, animated colour drives the lit parts */
  housing: THREE.ColorRepresentation;
  /** emissive strength of a lit part */
  glow?: number;
  /** a fixed light colour for the lit parts, instead of the material's animated colour */
  light?: THREE.ColorRepresentation;
}
/** What a light looks like switched off (disabled control): dark glass, not a dimmed colour. */
const LED_OFF = glsl('#1b2029');
/**
 * Housing and indicator in one mesh. Vertices carry a `glow` attribute (0 housing, 1 light); housing parts take
 * a fixed colour, lit parts emit the material's colour. The controls animate that colour (switch on, selected key,
 * lit tick, disabled fade), so the indicator lights and dims while the housing stays as built.
 */
export function led<T extends THREE.Material>(material: T, o: LedOptions): T {
  const housing = glsl(o.housing), glow = num(o.glow ?? 1.6), light = o.light === undefined ? 'diffuseColor.rgb' : glsl(o.light), key = `led:${housing}:${glow}:${light}`;
  // A function, not an arrow: three calls the hook on the live material, while `material` here is the recipe's copy.
  material.onBeforeCompile = function (this: THREE.Material, shader) {
    // The control's disabled fade turns emissiveIntensity down: lights go out and the housing greys like every colour.
    const power = this as unknown as { emissiveIntensity?: number };
    shader.uniforms.ledPower = { get value() { return Math.min(1, power.emissiveIntensity ?? 1); } };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float ledPower;')
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 ledSource = ${light};
vec3 ledHousing = mix(${DISABLED}, ${housing}, 0.35 + 0.65 * ledPower);
diffuseColor.rgb = mix(ledHousing, mix(${LED_OFF}, ledSource * 0.35, ledPower), vGlow);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += ledSource * vGlow * ${glow} * ledPower;`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Tag every vertex of a part: 0 housing, 1 light. Parts must share an index layout to merge. */
export function paint(geometry: THREE.BufferGeometry, glow: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(glow), 1));
  return g;
}

/** Join painted parts into one non-indexed mesh (position, normal and glow only). */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = ['position', 'normal', 'glow'] as const, out = new THREE.BufferGeometry();
  for (const part of parts) if (!part.getAttribute('normal')) part.computeVertexNormals();
  for (const name of names) {
    const size = name === 'glow' ? 1 : 3, total = parts.reduce((n, p) => n + p.getAttribute('position').count, 0);
    const array = new Float32Array(total * size); let offset = 0;
    for (const part of parts) {
      const attribute = part.getAttribute(name);
      if (attribute) array.set((attribute.array as Float32Array).subarray(0, attribute.count * size), offset);
      offset += part.getAttribute('position').count * size;
    }
    out.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  }
  for (const part of parts) part.dispose();
  return out;
}

/**
 * A highlight that exists only when lit: its opacity follows the brightness of the material's animated colour, so a
 * dark (unselected) key vanishes and a bright (selected or hovered) one shows as a soft white fill.
 */
export function highlight<T extends THREE.Material>(material: T, maxOpacity = 0.3, from = 0.25): T {
  const top = num(maxOpacity), low = num(from), key = `highlight:${top}:${low}`;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      `float hlLevel = smoothstep(${low}, 1.0, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));\noutgoingLight = vec3(1.0);\ndiffuseColor.a = hlLevel * ${top};\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}
