// What Headset VR shows behind the app: its own background (no choice) or a solid Color.
// The panel stamps the saved choice into the page (`environment` of `__APP_XR_INPUTS__`) and, during a Run, changes it live.
import type { Texture } from 'three';
import { isPointerColor } from './pointer-look.ts';

export const ENVIRONMENT_PRESETS = Object.freeze([
  { id: 'studio', label: 'Studio', file: 'studio.hdr' },
  { id: 'overcast', label: 'Overcast field', file: 'overcast.hdr' },
  { id: 'coast', label: 'Coastal dusk', file: 'coast.hdr' },
] as const);
export type EnvironmentPresetId = typeof ENVIRONMENT_PRESETS[number]['id'];
export const ENVIRONMENT_FOLDER = 'xr-environments';
/** What MR shows over the room: Brightness dims it (100 is the room as it is), Tint fades it toward a colour by Strength. */
export type MrLook = { brightness: number; tint: string; strength: number };
export const MR_LOOK_DEFAULT: Readonly<MrLook> = Object.freeze({ brightness: 100, tint: '#ff9a4a', strength: 0 });
export type EnvironmentChoice = { color?: string; mr?: MrLook };
export type HdrEnvironmentChoice = { view: 'hdr'; preset: EnvironmentPresetId; color?: string; mr?: MrLook };
export const isEnvironmentColor = isPointerColor;
const percent = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
export function isMrLook(v: unknown): v is MrLook {
  const o = v as Record<string, unknown> | null;
  return !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => k === 'brightness' || k === 'tint' || k === 'strength') && percent(o.brightness) && percent(o.strength) && isEnvironmentColor(o.tint);
}
/** The room as it is: nothing is drawn over it. */
export const mrLookIsNeutral = (look: MrLook): boolean => look.brightness >= 100 && look.strength <= 0;

const hexRgb = (hex: string): [number, number, number] => {
  const h = hex.length === 4 ? `${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex.slice(1, 7);
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
};
/**
 * The one colour MR clears to. The headset shows room x (1 - alpha) + colour, so dimming to Brightness b and then fading toward the Tint T by
 * Strength s leaves room x b(1 - s) + s.T: coverage 1 - b(1 - s), premultiplied colour s.T. `color` is straight sRGB (colour / coverage), as `setClearColor` takes it.
 */
export function mrClear(look: MrLook): { color: [number, number, number]; alpha: number } | undefined {
  const b = look.brightness / 100, s = look.strength / 100, alpha = 1 - b * (1 - s);
  if (alpha <= 0) return undefined;
  const tint = hexRgb(look.tint);
  return { color: [s * tint[0] / alpha, s * tint[1] / alpha, s * tint[2] / alpha], alpha };
}

async function loadPanorama(url: string): Promise<Texture> {
  const [THREE, { RGBELoader }] = await Promise.all([import('three'), import('three/examples/jsm/loaders/RGBELoader.js')]);
  const texture = await new RGBELoader().setDataType(THREE.HalfFloatType).loadAsync(url);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * A stored or stamped choice, or undefined when it has no usable color and no MR look, which keeps the app's own look. A View type or preset an older build saved is ignored.
 * The MR look is stored as `brightness`, `tint` and `tintStrength`, each left out at its default, and stamped as `mr`; it is kept only while it changes the room.
 */
export function resolveEnvironment(value: unknown): EnvironmentChoice | undefined {
  const o = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const color = isEnvironmentColor(o.color) ? o.color.toLowerCase() : undefined;
  const stamped = isMrLook(o.mr) ? o.mr : undefined;
  const look: MrLook = stamped ? { ...stamped, tint: stamped.tint.toLowerCase() } : { brightness: percent(o.brightness) ? o.brightness : MR_LOOK_DEFAULT.brightness, tint: isEnvironmentColor(o.tint) ? o.tint.toLowerCase() : MR_LOOK_DEFAULT.tint, strength: percent(o.tintStrength) ? o.tintStrength : MR_LOOK_DEFAULT.strength };
  const mr = mrLookIsNeutral(look) ? undefined : look;
  return color || mr ? { ...(color ? { color } : {}), ...(mr ? { mr } : {}) } : undefined;
}

/** A poll reply as the page read it: what the host serves now, what it has confirmed, and the immersive session it serves. */
export type EnvironmentReply = { environment?: { requestId: string; color?: string; mr?: MrLook; remainingMs: number }; confirmed?: { requestId: string; color?: string; mr?: MrLook }; session: number; polledAt: number };

/**
 * The Color this page shows. A live request replaces it only on a frame that can show it (`beforeFrame`), and `afterFrame`
 * reports that request once, after the frame drew it. The host decides whether that report counted and says so in its answer to that
 * very report (`settle`) or, later, in a poll. A drawn pick shows in the session that drew it until then; a new session starts from the
 * last confirmed color, never from an unanswered draw of the old one, and takes that draw's color only once the host says it counted.
 * A refused one gives way to the last confirmed color. What may be painted and what the host's answer may still settle are separate:
 * a draw stops showing at its own deadline, but its answer, however late, still settles it (unless a newer answer did). A poll that
 * began before the last answer cannot overwrite what that answer settled.
 * A reply counts only if it names the host's count for this page's current session: the host counts each session start and
 * exit once (so start k is 2k-1 and exit k is 2k), the page counts the same two events, and anything read before the last
 * of them reached the host is from another session.
 */
export class XrEnvironment {
  private color: string | undefined;
  private mr: MrLook | undefined;
  /** the color and MR look the host last confirmed (first the saved ones): what shows again when a pick is not confirmed */
  private known: string | undefined;
  private knownMr: MrLook | undefined;
  private wanted: { requestId: string; color?: string; mr?: MrLook; until: number } | undefined;
  /** drawn, in order, and not answered yet */
  private awaiting: Array<{ requestId: string; color?: string; mr?: MrLook; until: number; session: number }> = [];
  private settledAt = -Infinity;
  private readonly retired = new Set<string>();
  private started = 0;
  private inSession = false;
  private panorama: Texture | undefined;
  private readyPanorama: Texture | undefined;
  private panoramaGeneration = 0;
  private loadDuration: number | undefined;
  private panoramaHidden = false;
  private readonly loadPanorama: (url: string) => Promise<Texture>;

  constructor(options: { loadPanorama?: (url: string) => Promise<Texture> } = {}) { this.loadPanorama = options.loadPanorama ?? loadPanorama; }

  enter(choice: EnvironmentChoice | HdrEnvironmentChoice | undefined): void {
    this.dispose();
    this.color = this.known = choice?.color;
    this.mr = this.knownMr = choice?.mr;
    if (choice && 'view' in choice && choice.view === 'hdr') {
      const generation = ++this.panoramaGeneration;
      const file = ENVIRONMENT_PRESETS.find(preset => preset.id === choice.preset)!.file;
      const base = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI;
      const started = performance.now();
      void this.loadPanorama(new URL(`${ENVIRONMENT_FOLDER}/${file}`, base).href).then(texture => {
        if (generation !== this.panoramaGeneration) { texture.dispose(); return; }
        this.readyPanorama = texture;
        this.loadDuration = Math.max(0, Math.round(performance.now() - started));
      }, () => {});
    }
  }
  get shown(): string | undefined { return this.color; }
  get shownMr(): MrLook | undefined { return this.mr; }
  get shownPanorama(): Texture | undefined { return this.panoramaHidden ? undefined : this.panorama; }
  takeLoadDuration(): number | undefined {
    if (!this.shownPanorama) return undefined;
    const duration = this.loadDuration; this.loadDuration = undefined; return duration;
  }

  dispose(): void {
    this.panoramaGeneration++;
    this.panorama?.dispose();
    if (this.readyPanorama !== this.panorama) this.readyPanorama?.dispose();
    this.panorama = this.readyPanorama = undefined;
    this.loadDuration = undefined;
  }

  /** The session the host is counting has begun here (after this page reported it). */
  sessionStarted(): void { this.started++; this.inSession = true; this.show(); }

  /** An immersive session ended: its unconfirmed request never draws, and an unanswered draw is no longer painted (its answer still settles it). */
  endSession(): void {
    this.inSession = false;
    this.drop();
    this.show();
  }

  /** What the host answered to the report of one drawn pick (on the report itself, so no poll is needed). Older draws were answered before it, in order. */
  settle(requestId: string, accepted: boolean): void {
    const at = this.awaiting.findIndex(entry => entry.requestId === requestId);
    if (at < 0) return;
    this.settledAt = performance.now();
    const [entry] = this.awaiting.splice(0, at + 1).slice(-1);
    if (accepted) { this.dispose(); this.accept(entry!); }
    this.show();
  }

  /** A confirmed request becomes what is known: its Color and its MR look each replace the earlier one. */
  private accept(request: { color?: string; mr?: MrLook }): void {
    if (request.color !== undefined) this.known = request.color;
    if (request.mr !== undefined) this.knownMr = request.mr;
  }

  /** Only the newest draw, if it is of this session and inside its own deadline, is painted; older draws stay only to be settled, and anything else is the last confirmed color or MR look. */
  private show(): void {
    const newest = this.awaiting.at(-1);
    const live = this.inSession && newest && newest.session === this.started && performance.now() <= newest.until;
    this.color = live ? newest.color ?? this.known : this.known;
    this.mr = live ? newest.mr ?? this.knownMr : this.knownMr;
    this.panoramaHidden = !!live;
  }

  /** What one poll read. A reply of another session changes nothing: neither its pick nor its omission. */
  reply(reply: EnvironmentReply): void {
    if (!this.inSession || reply.session !== 2 * this.started - 1) return;
    if (reply.confirmed && reply.polledAt >= this.settledAt) {
      this.dispose();
      this.accept(reply.confirmed);
      const at = this.awaiting.findIndex(entry => entry.requestId === reply.confirmed!.requestId);
      if (at >= 0) this.awaiting.splice(0, at + 1);
    }
    this.show();
    const asked = reply.environment;
    if (!asked) { this.wanted = undefined; return; }
    if (this.retired.has(asked.requestId) || this.awaiting.some(entry => entry.requestId === asked.requestId)) return;
    // Counted from the start of the read, so the time the reply took only shortens what is left.
    if (this.wanted?.requestId !== asked.requestId) this.wanted = { requestId: asked.requestId, ...(asked.color !== undefined ? { color: asked.color } : {}), ...(asked.mr ? { mr: asked.mr } : {}), until: reply.polledAt + asked.remainingMs };
  }

  private drop(): void {
    if (this.wanted) this.retired.add(this.wanted.requestId);
    this.wanted = undefined;
  }

  /** `mrOwned`: this frame is MR over the room, which the MR look is drawn on. */
  beforeFrame(owned: boolean, mrOwned = false): void {
    this.show();
    if (this.wanted && performance.now() > this.wanted.until) this.drop();
    if (mrOwned && this.wanted?.mr) this.mr = this.wanted.mr;
    if (owned && this.wanted) {
      this.panoramaHidden = true;
      this.color = this.wanted.color ?? this.known;
    } else if (owned && this.readyPanorama) {
      this.panorama?.dispose();
      this.panorama = this.readyPanorama;
      this.readyPanorama = undefined;
    }
  }

  afterFrame(report: (stage: string) => void, owned: boolean, mrOwned = false): void {
    if (!this.wanted || !(owned && this.wanted.color !== undefined || mrOwned && this.wanted.mr)) return;
    if (this.awaiting.length >= 32) this.awaiting.shift();
    this.awaiting.push({ requestId: this.wanted.requestId, ...(this.wanted.color !== undefined ? { color: this.wanted.color } : {}), ...(this.wanted.mr ? { mr: this.wanted.mr } : {}), until: this.wanted.until, session: this.started });
    this.retired.add(this.wanted.requestId);
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
