// What Headset VR shows behind the app: its own background (no choice) or a solid Color.
// The panel stamps the saved choice into the page (`environment` of `__APP_XR_INPUTS__`) and, during a Run, changes it live.
import { isPointerColor } from './pointer-look.ts';

export type EnvironmentChoice = { color: string };
export const isEnvironmentColor = isPointerColor;

/** A stored or stamped choice, or undefined when it has no usable color, which keeps the app's own look. A View type or preset an older build saved is ignored. */
export function resolveEnvironment(value: unknown): EnvironmentChoice | undefined {
  const color = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).color : undefined;
  return isEnvironmentColor(color) ? { color: color.toLowerCase() } : undefined;
}

/**
 * The Color this page shows. A live request replaces it only on a frame that can show it (`beforeFrame`), and `afterFrame`
 * reports that request once, after the frame drew it. Until then the last confirmed color stays.
 */
export class XrEnvironment {
  private color: string | undefined;
  private wanted: { requestId: string; color: string; until: number } | undefined;
  private reported: string | undefined;
  private readonly retired = new Set<string>();
  /** the newest immersive-session count a reply carried, and the lowest a reply may carry to count after the last session ended */
  private seen = 0;
  private need = 0;

  enter(choice: EnvironmentChoice | undefined): void { this.color = choice?.color; }
  get shown(): string | undefined { return this.color; }

  /**
   * What the host serves now. `session` counts the immersive sessions the host has seen; a reply read before the last session
   * ended (held across exit and re-entry) is ignored whole, for its pick and for its absence alike. `polledAt` is when that
   * read began, so the pick's remaining time can only run out earlier here than on the host. Nothing served means the host
   * holds no live request: an unconfirmed one here is gone, the shown color stays.
   */
  request(asked: { requestId: string; color: string; remainingMs: number } | undefined, session: number, polledAt: number): void {
    if (session < this.need) return;
    this.seen = Math.max(this.seen, session);
    if (!asked) { this.wanted = undefined; return; }
    if (asked.requestId === this.reported || this.retired.has(asked.requestId)) return;
    if (this.wanted?.requestId !== asked.requestId) this.wanted = { requestId: asked.requestId, color: asked.color, until: polledAt + asked.remainingMs };
  }

  /** An immersive session ended: its unconfirmed request never draws. The host counts this exit and the next entry, so only a reply from after both counts. */
  endSession(): void {
    this.drop();
    this.need = this.seen + 2;
  }

  private drop(): void {
    if (this.wanted) this.retired.add(this.wanted.requestId);
    this.wanted = undefined;
  }

  beforeFrame(owned: boolean): void {
    if (this.wanted && performance.now() > this.wanted.until) this.drop();
    if (owned && this.wanted) this.color = this.wanted.color;
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    this.reported = this.wanted.requestId;
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
