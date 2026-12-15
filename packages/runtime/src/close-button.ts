import type { HostInfo } from './host.ts';
import { launchParameters } from './launch-parameters.ts';

/**
 * The optional close X (top-right of the app view, the launcher return control's look). A panel run passes the app's
 * Debug choice as `app-close-button` (1 or 0); a built page carries the app's setting (`__APP_SHELL__`); otherwise the
 * app's own RuntimeOptions.closeButton. Off by default.
 */
export const CLOSE_BUTTON_PARAMETER = 'app-close-button';

export interface ShellChoice { closeButton?: boolean }

export function closeButtonWanted(option?: boolean, href = globalThis.location?.href ?? '', page = (globalThis as { __APP_SHELL__?: ShellChoice }).__APP_SHELL__): boolean {
  let launch: string | null = null;
  try { launch = launchParameters(new URL(href).searchParams).get(CLOSE_BUTTON_PARAMETER); } catch { /* no page address */ }
  if (launch === '1' || launch === '0') return launch === '1';
  if (typeof page?.closeButton === 'boolean') return page.closeButton;
  return option === true;
}

/**
 * Only where closing works: a fullscreen app in the native host (a desktop run or a station build), whose close request
 * ends the host process so a station agent starts it again. A browser page cannot close its own tab, and a windowed
 * desktop run keeps its window's own close button, so the X is not shown there.
 */
export function closeButtonAvailable(host: HostInfo | null): boolean {
  return !!host && typeof host.requestClose === 'function' && host.fullscreen === true;
}

/** Launch parameters for a stored choice: nothing when unset (the built page or the app's option applies). */
export function closeButtonLaunchParameters(enabled: boolean | undefined): Array<[string, string]> {
  return typeof enabled === 'boolean' ? [[CLOSE_BUTTON_PARAMETER, enabled ? '1' : '0']] : [];
}

/** Bounded deployment metadata a built page carries (`__APP_SHELL__`), for station builds without launch parameters. */
export function shellDocument(html: string, choice: ShellChoice | undefined): string {
  const clean = html.replace(/<!--app-shell--><script>[\s\S]*?<\/script><!--\/app-shell-->/g, '');
  if (typeof choice?.closeButton !== 'boolean') return clean;
  const block = `<!--app-shell--><script>globalThis.__APP_SHELL__=${JSON.stringify({ closeButton: choice.closeButton })};</script><!--/app-shell-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + block) : block + clean;
}
