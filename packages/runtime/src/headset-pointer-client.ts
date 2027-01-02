import { componentSettingsEndpoint } from './component-settings-client.ts';
import { isPointerColor, isPointerDotStyle, resolvePointerLook, type PointerLook } from './pointer-look.ts';
import { isCursorScale } from './cursor-style.ts';
import { isEnvironmentColor, isMrLook, type EnvironmentReply, type MrLook } from './xr-environment.ts';

export interface HeadsetPointerChoice { controllerModels: 'off' | 'simple' | 'realistic'; handRay: boolean; pointer: PointerLook;
  /** a realistic model's beam; absent reads as on (`controllerRayOn`) */
  controllerRay?: boolean;
  /** Input, live in a Run from the panel; absent keeps what the page started with */
  hands?: boolean; controllers?: boolean; mode?: { requestId: string; mode: 'mr' | 'vr' }; modeProbe?: { requestId: string };
  /** The Environment part of the reply, read on every poll (see `XrEnvironment.reply`): a temporary color of this Run, the one the host confirmed, and the host's count of this page's immersive sessions */
  environment?: { requestId: string; color?: string; mr?: MrLook; remainingMs: number }; environmentConfirmed?: { requestId: string; color?: string; mr?: MrLook }; environmentSession?: number; environmentPage?: string;
  /** A still of both eyes the panel waits for (Recordings, Headset photo) */ capture?: { requestId: string } }

/** Where a run started from the panel reads these while it runs: the same managed launch scope as its cursor. */
export function headsetPointerEndpoint(href: string): URL | null {
  const endpoint = componentSettingsEndpoint(href);
  if (endpoint) { endpoint.pathname = '/api/headset-pointer'; endpoint.searchParams.set('eyes', '1'); }
  return endpoint;
}

/** A live Environment request names a Color, an MR look or both, and nothing else. */
function validLook(v: Record<string, unknown>): boolean {
  return (v.color !== undefined || v.mr !== undefined) && (v.color === undefined || isEnvironmentColor(v.color)) && (v.mr === undefined || isMrLook(v.mr));
}

function validChoice(value: unknown): value is HeadsetPointerChoice {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>, p = c.pointer as Record<string, unknown> | undefined;
  const optional = (...values: unknown[]) => values.every(v => v === undefined || typeof v === 'boolean');
  const mode = c.mode as Record<string, unknown> | undefined, probe = c.modeProbe as Record<string, unknown> | undefined, capture = c.capture as Record<string, unknown> | undefined;
  const validId = (id: unknown) => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
  const environment = c.environment as Record<string, unknown> | undefined;
  const validEnvironment = environment === undefined || !!environment && typeof environment === 'object' && validId(environment.requestId) && validLook(environment) && typeof environment.remainingMs === 'number' && Number.isFinite(environment.remainingMs) && (c.environmentSession === undefined || Number.isSafeInteger(c.environmentSession)) && (c.environmentPage === undefined || typeof c.environmentPage === 'string');
  const confirmed = c.environmentConfirmed as Record<string, unknown> | undefined;
  const validConfirmed = confirmed === undefined || !!confirmed && typeof confirmed === 'object' && validId(confirmed.requestId) && validLook(confirmed);
  return validEnvironment && validConfirmed && (capture === undefined || !!capture && typeof capture === 'object' && validId(capture.requestId)) && (probe === undefined || !!probe && typeof probe === 'object' && validId(probe.requestId)) && (mode === undefined || !!mode && typeof mode === 'object' && (mode.mode === 'mr' || mode.mode === 'vr') && validId(mode.requestId)) && ['off', 'simple', 'realistic'].includes(c.controllerModels as string) && typeof c.handRay === 'boolean' && optional(c.hands, c.controllers, c.controllerRay) && !!p && typeof p === 'object'
    && isPointerColor(p.rayColor) && typeof p.rayDot === 'boolean' && isPointerDotStyle(p.dotStyle) && isCursorScale(p.dotScale) && isPointerColor(p.dotColor) && optional(p.handDot, p.controllerDot);
}

/**
 * Serial bounded polling, as for the app cursor: each change made in the panel reaches `apply` within about a second. It
 * stops when the panel says the run is over (404) or the returned function is called.
 */
export function watchHeadsetPointer(options: { href: string; page?(): string | undefined; apply(choice: HeadsetPointerChoice): void; environment?(reply: EnvironmentReply): void; status?(): { frameAgeMs: number | null; hidden: boolean }; fetch?: typeof fetch; intervalMs?: number }): (() => void) | null {
  const endpoint = headsetPointerEndpoint(options.href), request = options.fetch ?? globalThis.fetch;
  if (!endpoint || typeof request !== 'function') return null;
  let stopped = false, last = '', timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
  const read = async () => {
    controller = new AbortController();
    const status = options.status?.();
    if (status) {
      if (status.frameAgeMs !== null) endpoint.searchParams.set('frameAge', String(Math.round(status.frameAgeMs))); else endpoint.searchParams.delete('frameAge');
      endpoint.searchParams.set('hidden', status.hidden ? '1' : '0');
    }
    const page = options.page?.();
    if (page) endpoint.searchParams.set('page', page); else endpoint.searchParams.delete('page');
    const timeout = setTimeout(() => controller?.abort(), 2000), polledAt = performance.now();
    try {
      const response = await request(endpoint, { signal: controller.signal, cache: 'no-store' });
      if (response.status === 404) { stopped = true; return; }
      if (!response.ok) return;
      const text = await response.text();
      if (stopped || text.length > 1024) return;
      const value: unknown = JSON.parse(text);
      if (!validChoice(value)) return;
      // Every read counts for the Environment (a pick's time runs out and an unconfirmed one is judged by later reads), not only a changed one.
      // Only an answer the host gave to this page counts: one without the page's own name (or a page that named none) says nothing about its Environment.
      if (page && value.environmentPage === page && value.environmentSession !== undefined) options.environment?.({ ...(value.environment ? { environment: value.environment } : {}), ...(value.environmentConfirmed ? { confirmed: value.environmentConfirmed } : {}), session: value.environmentSession, polledAt });
      if (text === last) return;
      last = text;
      options.apply({ controllerModels: value.controllerModels, handRay: value.handRay, pointer: resolvePointerLook(value.pointer), ...(value.controllerRay !== undefined ? { controllerRay: value.controllerRay } : {}),
        ...(value.hands !== undefined ? { hands: value.hands } : {}), ...(value.controllers !== undefined ? { controllers: value.controllers } : {}), ...(value.mode ? { mode: value.mode } : {}), ...(value.modeProbe ? { modeProbe: value.modeProbe } : {}), ...(value.capture ? { capture: value.capture } : {}), });
    } catch { /* keep the current look while the panel is unavailable */ }
    finally { clearTimeout(timeout); controller = undefined; }
  };
  const poll = async () => {
    await read();
    if (!stopped) timer = setTimeout(poll, options.intervalMs ?? 1000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
