// App post-processing (grade, film grain, vignette, flares and the like) that the runtime always places last: after the
// scene's anti-aliasing and ambient occlusion, after Upscale has enlarged the scene, and after colour conversion. It runs
// at full output resolution, once per eye, folded into the runtime's last draw into the eye viewport. A direct draw (no
// passes) runs none of it, and `appliedIn` tells the app which eyes the runtime covers so it keeps its own on the rest.
import type * as THREE from 'three';

export type PostProcessEye = 'left' | 'right';

/**
 * One effect. `glsl` defines `vec3 postEffect(vec3 colour, vec2 uv, vec2 fragCoord)`, which receives and returns display
 * colour (tone mapped, in the output colour space). `postInput` is the finished sampler2D, so an effect that needs
 * neighbours (flares, bloom-style glow) samples it at any `uv`; every effect sees the input, not the previous effect's
 * result. `uniforms` names must be unique across effects and may not start with `post`.
 */
export interface PostProcessEffect {
  id: string;
  glsl: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Lower runs first; equal orders keep registration order. Default 0. */
  order?: number;
}

export interface PostProcessHandle { remove(): void }

/** Film grain's slot: after every default-order effect, so grain sits on top of the grade. */
const GRAIN_ORDER = 1000;

/** A static per-pixel hash; `postGrain` is the peak-to-peak spread per channel in display colour. */
const GRAIN_GLSL = `
float postGrainHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 postEffect(vec3 colour, vec2 uv, vec2 fragCoord) { return colour + (postGrainHash(fragCoord) - .5) * postGrain; }`;

const safe = (text: string): string => text.replace(/[^A-Za-z0-9_]/g, '_');

export class PostProcess {
  private readonly effects: { effect: PostProcessEffect; seq: number }[] = [];
  private readonly grainUniform: THREE.IUniform<number> = { value: 0 };
  private grainHandle: PostProcessHandle | null = null;
  private seq = 0;
  /** Bumped by every change of the effect list; passes rebuild their shader when it moves. */
  version = 0;
  /** Set by the runtime: whether its own passes draw the given eye, so the effects run there. */
  covers: (eye: PostProcessEye) => boolean = () => false;

  /** Adds an effect; calling again with the same id replaces it. */
  add(effect: PostProcessEffect): PostProcessHandle {
    this.drop(effect.id);
    const entry = { effect, seq: this.seq++ };
    this.effects.push(entry);
    this.version++;
    return { remove: () => { if (this.effects.includes(entry)) this.drop(effect.id); } };
  }

  private drop(id: string): void {
    const at = this.effects.findIndex((entry) => entry.effect.id === id);
    if (at >= 0) { this.effects.splice(at, 1); this.version++; }
  }

  /** Film grain of `strength` peak-to-peak per channel in output colour; 0 removes it. */
  setGrain(strength: number): void {
    const value = Number.isFinite(strength) && strength > 0 ? strength : 0;
    this.grainUniform.value = value;
    if (value > 0 && !this.grainHandle) this.grainHandle = this.add({ id: 'grain', glsl: GRAIN_GLSL, uniforms: { postGrain: this.grainUniform }, order: GRAIN_ORDER });
    else if (value === 0 && this.grainHandle) { this.grainHandle.remove(); this.grainHandle = null; }
  }

  get grain(): number { return this.grainUniform.value; }
  get active(): boolean { return this.effects.length > 0; }

  /** Whether the runtime adds the post-processing to this eye's frame (false: the app's own draw is all that runs). */
  appliedIn(eye: PostProcessEye): boolean { return this.active && this.covers(eye); }

  /**
   * The GLSL a final pass pastes before its `main`, and the call to make there: `postApply(colour, uv, fragCoord)`.
   * `input` names the sampler the pass reads, which effects see as `postInput`.
   */
  shader(input: string): { glsl: string; uniforms: Record<string, THREE.IUniform> } {
    const ordered = [...this.effects].sort((a, b) => (a.effect.order ?? 0) - (b.effect.order ?? 0) || a.seq - b.seq);
    const uniforms: Record<string, THREE.IUniform> = {};
    let glsl = `#define postInput ${input}\n`;
    const calls: string[] = [];
    ordered.forEach(({ effect }, index) => {
      const name = `post_${index}_${safe(effect.id)}`;
      for (const [key, uniform] of Object.entries(effect.uniforms ?? {})) {
        uniforms[key] = uniform;
        glsl += `uniform ${uniformType(uniform.value)} ${key};\n`;
      }
      glsl += `#define postEffect ${name}\n${effect.glsl}\n#undef postEffect\n`;
      calls.push(`colour = ${name}(colour, uv, fragCoord);`);
    });
    glsl += `vec3 postApply(vec3 colour, vec2 uv, vec2 fragCoord) { ${calls.join(' ')} return colour; }\n`;
    return { glsl, uniforms };
  }
}

function uniformType(value: unknown): string {
  if (typeof value === 'number') return 'float';
  const v = value as { isVector2?: boolean; isVector3?: boolean; isVector4?: boolean; isColor?: boolean; isTexture?: boolean };
  if (v?.isVector2) return 'vec2';
  if (v?.isVector3 || v?.isColor) return 'vec3';
  if (v?.isVector4) return 'vec4';
  if (v?.isTexture) return 'sampler2D';
  throw new Error('Post-processing uniforms are numbers, vectors, colours or textures.');
}
