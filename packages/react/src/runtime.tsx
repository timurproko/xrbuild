/** @deprecated Use @app/runtime/react. */
import type * as React from 'react';
import { mountApp, RuntimeContext, type MountAppOptions, type AppMount } from '../../runtime/src/react/runtime.tsx';
import { legacyOptions, type XrbAppRuntime, type XrbAppOptions } from '../../sdk/src/index.ts';
export { RuntimeContext as XrbContext };
export { componentRenderer } from '../../runtime/src/react/runtime.tsx';
export type MountXrbAppOptions = Omit<MountAppOptions, 'runtime' | 'app'> & XrbAppOptions & { app?: XrbAppRuntime };
export type XrbAppMount = Omit<AppMount, 'app'> & { app: XrbAppRuntime };
export function mountXrbApp(container: HTMLElement, children: React.ReactNode, options: MountXrbAppOptions = {}): XrbAppMount {
  return mountApp(container, children, { ...options, ...legacyOptions(options) }) as XrbAppMount;
}
