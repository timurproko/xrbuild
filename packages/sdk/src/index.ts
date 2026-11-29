/** @deprecated Apps should import @app/runtime. Compatibility is confined to core. */
import { AppRuntime, Runtime, createApp, type AppOptions, type AppFrame, type RuntimeOptions } from '../../runtime/src/index.ts';
export * from '../../runtime/src/index.ts';
export { Runtime as Xrb, type RuntimeOptions as XrbOptions, type RuntimeView as XrbView } from '../../runtime/src/index.ts';

export interface XrbAppFrame extends AppFrame { xrb: Runtime }
export type XrbAppOptions = Omit<AppOptions, 'setup' | 'frame'> & {
  xrb?: RuntimeOptions;
  setup?: (app: XrbAppRuntime) => void;
  frame?: (frame: XrbAppFrame) => void;
};
export type XrbAppRuntime = AppRuntime & { readonly xrb: Runtime };
export const XrbAppRuntime = AppRuntime as typeof AppRuntime & { new (...args: ConstructorParameters<typeof AppRuntime>): XrbAppRuntime };
// The neutral package never contains the old property or export names.
Object.defineProperty(AppRuntime.prototype, 'xrb', { configurable: true, get(this: AppRuntime) { return this.runtime; } });
export function legacyOptions(options: XrbAppOptions = {}): AppOptions {
  return { ...options, runtime: options.runtime ?? options.xrb,
    setup: options.setup ? app => options.setup!(app as XrbAppRuntime) : undefined,
    frame: options.frame ? frame => options.frame!({ ...frame, xrb: frame.runtime }) : undefined };
}
export function createXrb(renderer: ConstructorParameters<typeof Runtime>[0], options: RuntimeOptions = {}) { return new Runtime(renderer, options); }
export function createXrbApp(renderer: ConstructorParameters<typeof AppRuntime>[0], options: XrbAppOptions = {}): XrbAppRuntime {
  return createApp(renderer, legacyOptions(options)) as XrbAppRuntime;
}
