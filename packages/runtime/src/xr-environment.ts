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

/** How long a drawn pick's report may wait in the ordered report queue (the lease) before nobody is assumed to answer it. */
const REPORT_WAIT_MS = 5000;

/**
 * The Color this page shows. A live request replaces it only on a frame that can show it (`beforeFrame`), and `afterFrame`
 * reports that request once, after the frame drew it. The host decides whether that report counted and says so in its answer to that
 * very report (`settle`) or, later, in a poll. A drawn pick shows in the session that drew it until then; a new session starts from the
 * last confirmed color, never from an unanswered draw of the old one, and takes that draw's color only once the host says it counted.
 * A refused one gives way to the last confirmed color. Only if no answer ever comes does a pick's deadline, plus the time a report can
 * wait, end it. A poll that began before the last answer cannot overwrite what that answer settled.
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

  enter(choice: EnvironmentChoice | undefined): void { this.color = this.known = choice?.color; }
  get shown(): string | undefined { return this.color; }

  /** The session the host is counting has begun here (after this page reported it). */
  sessionStarted(): void { this.started++; this.inSession = true; this.show(); }

  /** An immersive session ended: its unconfirmed request never draws. A pick already drawn keeps showing until the host answers its report, so one it accepted is not replaced by the older color while the page re-enters. */
  endSession(): void {
    this.inSession = false;
    this.drop();
    this.lapse();
    this.show();
  }

  /** What the host answered to the report of one drawn pick (on the report itself, so no poll is needed). Older draws were answered before it, in order. */
  settle(requestId: string, accepted: boolean): void {
    const at = this.awaiting.findIndex(entry => entry.requestId === requestId);
    if (at < 0) return;
    this.settledAt = performance.now();
    const [entry] = this.awaiting.splice(0, at + 1).slice(-1);
    if (accepted) this.known = entry!.color;
    this.show();
  }

  private show(): void { this.color = (this.inSession ? this.awaiting.filter(entry => entry.session === this.started).at(-1)?.color : undefined) ?? this.known; }

  /** A drawn pick nobody answered, long after its deadline and the time a report can wait, is retired. */
  private lapse(): void {
    const now = performance.now(), before = this.awaiting.length;
    this.awaiting = this.awaiting.filter(entry => now <= entry.until + REPORT_WAIT_MS || !this.retired.add(entry.requestId));
    if (this.awaiting.length !== before) this.show();
  }

  /** What one poll read. A reply of another session changes nothing: neither its pick nor its omission. */
  reply(reply: EnvironmentReply): void {
    if (!this.inSession || reply.session !== 2 * this.started - 1) return;
    if (reply.confirmed && reply.polledAt >= this.settledAt) {
      this.known = reply.confirmed.color;
      const at = this.awaiting.findIndex(entry => entry.requestId === reply.confirmed!.requestId);
      if (at >= 0) this.awaiting.splice(0, at + 1);
    }
    // An unconfirmed pick a poll started after its deadline still does not confirm was refused.
    this.awaiting = this.awaiting.filter(entry => reply.polledAt <= entry.until || !this.retired.add(entry.requestId));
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
    this.lapse();
    if (this.wanted && performance.now() > this.wanted.until) this.drop();
    if (owned && this.wanted) this.color = this.wanted.color;
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    this.awaiting.push({ requestId: this.wanted.requestId, color: this.wanted.color, until: this.wanted.until, session: this.started });
    this.retired.add(this.wanted.requestId);
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
