import { managedSettingsEndpoint } from './component-settings-client.ts';
import { pollManagedSettings } from './managed-settings-poll.ts';
import { renderingChoiceErrors, selectRendering, type EyeWidthReport, type FoveationReport, type RenderingChoice, type UpscaleReport } from './rendering-settings.ts';

export type AppRenderingChoice = RenderingChoice;

/** A published or ordinary page has no managed endpoint and keeps its launch settings. */
export function appRenderingEndpoint(href: string): URL | null {
  return managedSettingsEndpoint(href, '/api/app-rendering');
}

type ReportResult = 'accepted' | 'retry' | 'rejected' | 'retired';

/** Report the app-owned inputs, not the current choice (which may already include panel overrides). */
export function reportAppRenderingBaseline(href: string, authored?: RenderingChoice, legacyScale?: number, stop?: AbortSignal, upscale?: UpscaleReport, eyeWidth?: EyeWidthReport, foveation?: FoveationReport): Promise<ReportResult> | undefined {
  const endpoint = appRenderingEndpoint(href);
  if (!endpoint) return;
  const timeout = AbortSignal.timeout(2000), signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
  return fetch(endpoint, { method: 'POST', credentials: 'omit', signal,
    body: JSON.stringify({ authored: selectRendering(authored), legacyScale, ...(upscale ? { upscale } : {}), ...(eyeWidth ? { eyeWidth } : {}), ...(foveation ? { foveation } : {}) }) }).then(response => {
    if (response.ok) return 'accepted';
    if (response.status === 404 || response.status === 410) return 'retired';
    return response.status >= 500 || response.status === 408 || response.status === 429 ? 'retry' : 'rejected';
  }, () => 'retry');
}

/** Keep one report in flight. Back off after transient failure, retaining only the newest unsent state. */
export function appRenderingReporter(href: string, legacyScale?: number) {
  const lifetime = new AbortController(), firstDelay = 250;
  // The upscale report travels with the authored choice so the panel reads both from one baseline.
  let upscale: UpscaleReport | undefined, eyeWidth: EyeWidthReport | undefined, foveation: FoveationReport | undefined, pending: RenderingChoice | undefined, sent: string | undefined, busy = false, delay = firstDelay;
  let retry: ReturnType<typeof setTimeout> | undefined;
  function dispose() {
    lifetime.abort();
    clearTimeout(retry);
    pending = undefined;
  }
  async function flush() {
    busy = true;
    try {
      while (pending && !lifetime.signal.aborted) {
        const choice = pending;
        pending = undefined;
        const key = JSON.stringify([choice, upscale, eyeWidth, foveation]);
        if (key === sent) continue;
        const result = await reportAppRenderingBaseline(href, choice, legacyScale, lifetime.signal, upscale, eyeWidth, foveation);
        if (lifetime.signal.aborted) return;
        if (result === 'retired') { dispose(); return; }
        if (result === 'retry') {
          // A lost response doesn't establish what the panel has seen. Resend even if a newer value reverts.
          sent = undefined;
          pending ??= choice;
          retry = setTimeout(() => { retry = undefined; void flush(); }, delay);
          delay = Math.min(delay * 2, 4000);
          return;
        }
        if (result === 'accepted') sent = key;
        delay = firstDelay;
      }
    } finally { busy = false; }
  }
  return {
    report(choice: RenderingChoice) { if (!lifetime.signal.aborted) { pending = choice; if (!busy && retry === undefined) void flush(); } },
    /** Reports which route applies Upscale and the types it runs; sent with the latest authored choice. */
    reportUpscale(report: UpscaleReport, choice: RenderingChoice) { if (!lifetime.signal.aborted) { upscale = report; this.report(choice); } },
    /** Reports the page's eye width and the width its window shows (null where the host does not say); sent with the latest authored choice. */
    reportEyeWidth(report: EyeWidthReport | null, choice: RenderingChoice) { if (!lifetime.signal.aborted) { eyeWidth = report ?? undefined; this.report(choice); } },
    /** Reports whether the headset's XR layer takes Foveation; sent with the latest authored choice. */
    reportFoveation(report: FoveationReport, choice: RenderingChoice) { if (!lifetime.signal.aborted) { foveation = report; this.report(choice); } },
    dispose,
  };
}

/** Poll a run's complete sparse snapshot, not resolved defaults from a previous preset. */
export function watchAppRendering(options: { href: string; initial: AppRenderingChoice; defaults?: AppRenderingChoice; apply(choice: AppRenderingChoice): void; fetch?: typeof fetch; intervalMs?: number }): (() => void) | null {
  const defaults = options.defaults ?? options.initial;
  let last = JSON.stringify(selectRendering(options.initial));
  return pollManagedSettings({ ...options, endpoint: appRenderingEndpoint(options.href), maxLength: 1024, apply(value) {
    if (!value || renderingChoiceErrors(value).length) return;
    const choice = selectRendering(value, defaults);
    const key = JSON.stringify(choice);
    if (key === last) return;
    last = key;
    options.apply(choice);
  } });
}
