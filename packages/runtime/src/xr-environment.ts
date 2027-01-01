// What Headset VR shows behind the app: its own background (no choice) or a solid Color.
// The panel stamps the saved choice into the page (`environment` of `__APP_XR_INPUTS__`) and, during a Run, changes it live.
import { isPointerColor } from './pointer-look.ts';

/** A live request that has not drawn within this long is dropped here, before the panel's own limit. */
const LIVE_MS = 8000;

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
  private wanted: { requestId: string; color: string; at: number } | undefined;
  private reported: string | undefined;
  private readonly retired = new Set<string>();

  enter(choice: EnvironmentChoice | undefined): void { this.color = choice?.color; }
  get shown(): string | undefined { return this.color; }

  /** What the host serves now: nothing means it holds no live request, so an unconfirmed one here is gone. */
  request(asked: { requestId: string; color: string } | undefined): void {
    if (!asked) { this.wanted = undefined; return; }
    if (asked.requestId === this.reported || this.retired.has(asked.requestId)) return;
    if (this.wanted?.requestId !== asked.requestId) this.wanted = { ...asked, at: performance.now() };
  }

  /** An immersive session ended: its unconfirmed request never draws, even if a late poll serves it again. */
  retire(): void {
    if (this.wanted) this.retired.add(this.wanted.requestId);
    this.wanted = undefined;
  }

  beforeFrame(owned: boolean): void {
    if (this.wanted && performance.now() - this.wanted.at > LIVE_MS) this.retire();
    if (owned && this.wanted) this.color = this.wanted.color;
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    this.reported = this.wanted.requestId;
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
