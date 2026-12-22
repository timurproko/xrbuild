import { launchParameters } from './launch-parameters.ts';
import { renderingFromLaunch, resolveRendering, selectRendering, type RenderingChoice, type RenderingSettings } from './rendering-settings.ts';

/** What `RuntimeOptions.rendering` accepts: the Render choices, with `upscale: 'app'` for an app that enlarges its own scene. */
export type RenderingOption = Omit<RenderingChoice, 'upscale'> & { upscale?: RenderingChoice['upscale'] | 'app' };

/**
 * The app's rendering settings for this page: a panel run's launch parameters (`app-aa`, `app-render-scale`), else
 * what a built page carries (`__APP_RENDERING__`), else `fallback` (the app's own RuntimeOptions.rendering).
 */
export function pageRenderingChoice(fallback?: RenderingOption): RenderingChoice {
  const launch = launchParameters(new URLSearchParams(globalThis.location?.search ?? ''));
  const page = (globalThis as { __APP_RENDERING__?: RenderingChoice }).__APP_RENDERING__;
  return selectRendering(renderingFromLaunch(launch.get), page, fallback);
}
export function pageRendering(fallback?: RenderingOption): RenderingSettings {
  return resolveRendering(pageRenderingChoice(fallback));
}

