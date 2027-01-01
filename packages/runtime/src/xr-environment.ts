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

/** A poll reply as the page read it: what the host serves now, what it has confirmed, and the immersive session it serves. */
export type EnvironmentReply = { environment?: { requestId: string; color: string; remainingMs: number }; confirmed?: { requestId: string; color: string }; session: number; polledAt: number };

/**
 * The Color this page shows. A live request replaces it only on a frame that can show it (`beforeFrame`), and `afterFrame`
 * reports that request once, after the frame drew it. The host decides whether that report counted, and only a poll tells the page:
 * a drawn pick stays (also across an Exit, so an accepted one is still there on the first frame of the next session) until the host
 * confirms it or its own deadline passes on a frame, whichever poll happens to arrive, and then the last confirmed color comes back.
 * A reply counts only if it names the host's count for this page's current session: the host counts each session start and
 * exit once (so start k is 2k-1 and exit k is 2k), the page counts the same two events, and anything read before the last
 * of them reached the host is from another session.
 */
export class XrEnvironment {
  private color: string | undefined;
  /** the color the host last confirmed (first the saved one): what shows again when a pick is not confirmed */
  private known: string | undefined;
  private wanted: { requestId: string; color: string; until: number } | undefined;
  private awaiting: { requestId: string; until: number } | undefined;
  private readonly retired = new Set<string>();
  private started = 0;
  private inSession = false;

  enter(choice: EnvironmentChoice | undefined): void { this.color = this.known = choice?.color; }
  get shown(): string | undefined { return this.color; }

  /** The session the host is counting has begun here (after this page reported it). */
  sessionStarted(): void { this.started++; this.inSession = true; }

  /** An immersive session ended: its unconfirmed request never draws. A pick already drawn keeps showing until its deadline, so one the host accepted is not replaced by the older color while the page re-enters. */
  endSession(): void {
    this.inSession = false;
    this.drop();
    this.lapse();
  }

  /** A drawn pick the host did not confirm by its deadline is retired, and the last confirmed color returns. */
  private lapse(): void {
    if (!this.awaiting || performance.now() <= this.awaiting.until) return;
    this.retired.add(this.awaiting.requestId);
    this.awaiting = undefined;
    this.color = this.known;
  }

  /** What one poll read. A reply of another session changes nothing: neither its pick nor its omission. */
  reply(reply: EnvironmentReply): void {
    if (!this.inSession || reply.session !== 2 * this.started - 1) return;
    if (reply.confirmed) this.known = reply.confirmed.color;
    if (this.awaiting) {
      if (reply.confirmed?.requestId === this.awaiting.requestId) this.awaiting = undefined;
      else if (reply.polledAt > this.awaiting.until) { this.retired.add(this.awaiting.requestId); this.awaiting = undefined; }
    }
    if (!this.awaiting) this.color = this.known;
    const asked = reply.environment;
    if (!asked) { this.wanted = undefined; return; }
    if (this.retired.has(asked.requestId) || this.awaiting?.requestId === asked.requestId) return;
    // Counted from the start of the read, so the time the reply took only shortens what is left.
    if (this.wanted?.requestId !== asked.requestId) this.wanted = { requestId: asked.requestId, color: asked.color, until: reply.polledAt + asked.remainingMs };
  }

  private drop(): void {
    if (this.wanted) this.retired.add(this.wanted.requestId);
    this.wanted = undefined;
  }

  beforeFrame(owned: boolean): void {
    this.lapse();
    if (this.wanted && performance.now() > this.wanted.until) this.drop();
    if (owned && this.wanted) this.color = this.wanted.color;
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    this.awaiting = { requestId: this.wanted.requestId, until: this.wanted.until };
    this.retired.add(this.wanted.requestId);
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
