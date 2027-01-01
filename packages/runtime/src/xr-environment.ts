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
  private wanted: { requestId: string; color: string } | undefined;
  private reported: string | undefined;

  enter(choice: EnvironmentChoice | undefined): void { this.color = choice?.color; }
  get shown(): string | undefined { return this.color; }

  request(requestId: string, color: string): void {
    if (requestId !== this.reported) this.wanted = { requestId, color };
  }

  beforeFrame(owned: boolean): void {
    if (owned && this.wanted) this.color = this.wanted.color;
  }

  afterFrame(report: (stage: string) => void, owned: boolean): void {
    if (!owned || !this.wanted) return;
    this.reported = this.wanted.requestId;
    report(`environment:${this.wanted.requestId}:ok`);
    this.wanted = undefined;
  }
}
