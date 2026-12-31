import type * as THREE from 'three';
import type { AppSetting } from './app-settings.ts';
import type { CursorStyle } from './cursor-style.ts';
import type { HandInputOptions } from './hands.ts';
import type { IconFactory } from './icon-object.ts';
import type { InteractorOptions } from './interaction/core/interactor.ts';
import { renderingFromLaunch, resolveRendering, selectRendering, type RenderingChoice, type RenderingSettings } from './rendering-settings.ts';
import type { PanelMapping } from './stereo.ts';
import type { XrOptions } from './webxr.ts';
import { multisamples } from './xr-layer.ts';

/** An app's own rendering defaults. `upscale: 'app'` declares that the app applies Upscale itself; the panel's Upscale still reaches it as `runtime.rendering.upscale`. */
export type RenderingOption = Omit<RenderingChoice, 'upscale'> & { upscale?: RenderingChoice['upscale'] | 'app' };

export interface RuntimeOptions {
  /** how panel metres map into the scene; default: panel in front of your camera */
  mapping?: PanelMapping;
  /** per-eye render resolution multiplier (1 = panel pixels); the app's Rendering > Render scale wins when set */
  resolutionScale?: number;
  /**
   * The app's own rendering defaults; the app's Rendering settings (launch parameters or a built page's stamp) win.
   * `passes: false`: the app draws its own post-processing, so the runtime only reports the settings (`runtime.rendering`).
   */
  rendering?: RenderingOption & { passes?: boolean };
  /** App-owned declarations, as in the project's app.json. */
  appSettings?: readonly AppSetting[];
  /**
   * `handsOverScene: false` lets the scene's depth occlude the hands (a hand reaching behind an object is hidden by it).
   * Default true: hands are drawn over everything, so fingers are never cut by app geometry. Also `handsObject.overScene`.
   */
  handsOverScene?: boolean;
  /** turn hands into pointer events on the canvas (pinch = click/drag); default true */
  pointer?: boolean;
  /** Enable mouse interaction and the managed app's round cursor; default true, subject to launch input selection. */
  mouse?: boolean;
  /**
   * Mouse cursor appearance; managed launch preference takes precedence. Default: auto (the scene arrow in 3D on a
   * display whose window spans the panel, the system pointer otherwise).
   */
  cursor?: CursorStyle;
  /** A factor on the drawn cursor's size, 0.5 to 3; managed launch preference takes precedence. Default 1. */
  cursorScale?: number;
  hands?: HandInputOptions;
  /** shared interaction core: tuning overrides (see DEFAULT_TUNING) */
  interaction?: InteractorOptions;
  /**
   * Expected delay from a frame's hand sample to the panel lighting up, ms, used where the host measures none (a browser
   * or an older host). A host that measures its display delay replaces it with the measured one.
   */
  displayLatencyMs?: number;
  /**
   * Icon view (page opened with `?app-icon`): Runtime draws the scene square on a transparent
   * background, answers the icon studio, and tells the host the frame is ready after `readyMs`.
   * Set `autoReady: false` and call iconReady() yourself when the icon frame needs loading first.
   * `create`: the app's 3D icon (the default export of its `src/icon.js`); the icon view then draws only that
   * object, fitted, through an orthographic camera, instead of the app's scene.
   */
  icon?: { autoReady?: boolean; readyMs?: number; create?: IconFactory };
  /** WebXR headset session (no host): session kind, Enter button, virtual panel size and placement */
  xr?: XrOptions;
  /**
   * In the fullscreen host, reveal a small close X when the mouse moves. Pressing it asks for confirmation. Default off;
   * the app's Debug > Close button and a built page's setting win. Not shown in a browser or over a launcher return control.
   */
  closeButton?: boolean;
  /** App display name for the close confirmation. By default the runtime uses the page title. */
  appName?: string;
}

/**
 * The app's rendering settings for this page: a panel run's launch parameters (`app-aa`, `app-render-scale`), else
 * what a built page carries (`__APP_RENDERING__`), else `fallback` (the app's own RuntimeOptions.rendering).
 */
export function pageRenderingChoice(fallback?: RenderingOption): RenderingChoice {
  const launch = new URLSearchParams(globalThis.location?.search ?? '');
  const page = (globalThis as { __APP_RENDERING__?: RenderingChoice }).__APP_RENDERING__;
  return selectRendering(renderingFromLaunch(key => launch.get(key)), page, fallback);
}
export function pageRendering(fallback?: RenderingOption): RenderingSettings {
  return resolveRendering(pageRenderingChoice(fallback));
}

/**
 * Recommended WebGLRenderer options. The app's Anti-aliasing: `auto` uses the browser's multisampling in a 2D view and
 * none side by side (the biggest GPU cost on a 3D display); On turns it on whatever the view; every other choice turns it off, because the runtime then
 * multisamples or filters each eye itself.
 */
export function rendererOptions(rendering?: RenderingOption): THREE.WebGLRendererParameters {
  return { antialias: multisamples(pageRendering(rendering).antialias), powerPreference: 'high-performance' };
}
