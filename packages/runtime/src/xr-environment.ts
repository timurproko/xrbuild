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
export type EnvironmentChoice = { color: string };
export type HdrEnvironmentChoice = { view: 'hdr'; preset: EnvironmentPresetId; color?: string };
export const isEnvironmentColor = isPointerColor;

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

/** A stored or stamped choice, or undefined when it has no usable color, which keeps the app's own look. A View type or preset an older build saved is ignored. */
export function resolveEnvironment(value: unknown): EnvironmentChoice | undefined {
  const color = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).color : undefined;
  return isEnvironmentColor(color) ? { color: color.toLowerCase() } : undefined;
}

/** A poll reply as the page read it: what the host serves now, what it has confirmed, and the immersive session it serves. */
export type EnvironmentReply = { environment?: { requestId: string; color: string; remainingMs: number }; confirmed?: { requestId: string; color: string }; session: number; polledAt: number };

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
  /** the color the host last confirmed (first the saved one): what shows again when a pick is not confirmed */
  private known: string | undefined;
  private wanted: { requestId: string; color: string; until: number } | undefined;
  /** drawn, in order, and not answered yet */
  private awaiting: Array<{ requestId: string; color: string; until: number; session: number }> = [];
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
    if (accepted) { this.dispose(); this.known = entry!.color; }
    this.show();
  }

  /** Only the newest draw, if it is of this session and inside its own deadline, is painted; older draws stay only to be settled, and anything else is the last confirmed color. */
  private show(): void {
    const newest = this.awaiting.at(-1);
    const live = this.inSession && newest && newest.session === this.started && performance.now() <= newest.until;
    this.color = live ? newest.color : this.known;
    this.panoramaHidden = !!live;
  }

  /** What one poll read. A reply of another session changes nothing: neither its pick nor its omission. */
  reply(reply: EnvironmentReply): void {
    if (!this.inSession || reply.session !== 2 * this.started - 1) return;
    if (reply.confirmed && reply.polledAt >= this.settledAt) {
      this.dispose();
      this.known = reply.confirmed.color;
      const at = this.awaiting.findIndex(entry => entry.requestId === reply.confirmed!.requestId);
      if (at >= 0) this.awaiting.splice(0, at + 1);
    }
    this.show();
    const asked = reply.environment;
    if (!asked) { this.wanted = undefined; return; }
    if (this.retired.has(asked.requestId) || this.awaiting.some(entry => entry.requestId === asked.requestId)) return;
    // Counted from the start of the read, so the time the reply took only shortens what is left.
    if (this.wanted?.requestId !== asked.requestId) this.wanted = { requestId: asked.requestId, color: asked.color, until: reply.polledAt + asked.remainingMs };
  }

  private drop(): void {
    if (this.wanted) this.retired.add(this.wanted.requestId);
    this.wanted = undefined;
  }

  beforeFrame(owned: boolean): void {
    this.show();
    if (this.wanted && performance.now() > this.wanted.until) this.drop();
    if (owned && this.wanted) {
      this.panoramaHidden = true;
      this.color = this.wanted.color;
    } else if (owned && this.readyPanorama) {
      this.panorama?.dispose();
      this.panorama = this.readyPanorama;
      this.readyPanorama = undefined;
    }
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    if (this.awaiting.length >= 32) this.awaiting.shift();
    this.awaiting.push({ requestId: this.wanted.requestId, color: this.wanted.color, until: this.wanted.until, session: this.started });
    this.retired.add(this.wanted.requestId);
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
