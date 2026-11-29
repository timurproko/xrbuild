/** @deprecated Apps should import @app/runtime. Compatibility is confined to core. */
import { AppRuntime, Runtime, type AppOptions, type AppFrame, type RuntimeOptions } from '../../runtime/src/index.ts';
export * from '../../runtime/src/index.ts';
export { Runtime as Xrb, type RuntimeOptions as XrbOptions, type RuntimeView as XrbView } from '../../runtime/src/index.ts';

export interface XrbAppFrame extends AppFrame { xrb: Runtime }
export type XrbAppOptions = Omit<AppOptions, 'setup' | 'frame'> & {
  xrb?: RuntimeOptions;
  setup?: (app: XrbAppRuntime) => void;
  frame?: (frame: XrbAppFrame) => void;
};
export class XrbAppRuntime extends AppRuntime {
  constructor(renderer: ConstructorParameters<typeof AppRuntime>[0], options: XrbAppOptions = {}) { super(renderer, legacyOptions(options)); }
  get xrb(): Runtime { return this.runtime; }
}
// The neutral package never contains the old property or export names.
for (const suffix of ['HOST', 'HAND_POLICY', 'HAND_PROFILE', 'HAND_PROFILE_FROZEN']) {
  const neutral = `__APP_${suffix}__`, legacy = `__XRB_${suffix}__`;
  if (!(neutral in globalThis)) Object.defineProperty(globalThis, neutral, { configurable: true, get() { return (globalThis as Record<string, unknown>)[legacy]; }, set(value) { (globalThis as Record<string, unknown>)[legacy] = value; } });
}
Object.defineProperty(AppRuntime.prototype, 'xrb', { configurable: true, get(this: AppRuntime) { return this.runtime; } });
export function legacyOptions(options: XrbAppOptions = {}): AppOptions {
  return { ...options, runtime: options.runtime ?? options.xrb,
    setup: options.setup ? app => options.setup!(app as XrbAppRuntime) : undefined,
    frame: options.frame ? frame => options.frame!({ ...frame, xrb: frame.runtime }) : undefined };
}
export function createXrb(renderer: ConstructorParameters<typeof Runtime>[0], options: RuntimeOptions = {}) { return new Runtime(renderer, options); }
export function createXrbApp(renderer: ConstructorParameters<typeof AppRuntime>[0], options: XrbAppOptions = {}): XrbAppRuntime {
  return new XrbAppRuntime(renderer, options);
}
