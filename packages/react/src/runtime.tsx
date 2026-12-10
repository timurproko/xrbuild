/** @deprecated Use @app/runtime/react. */
import type * as React from 'react';
import { mountApp, RuntimeContext, type MountAppOptions, type AppMount } from '@app/runtime/react';
import { legacyOptions, type XrbAppRuntime, type XrbAppOptions } from '@xr-build/sdk';
export { RuntimeContext as XrbContext };
export { componentRenderer } from '@app/runtime/react';
export type MountXrbAppOptions = Omit<MountAppOptions, 'runtime' | 'app'> & XrbAppOptions & { app?: XrbAppRuntime };
export type XrbAppMount = Omit<AppMount, 'app'> & { app: XrbAppRuntime };
export function mountXrbApp(container: HTMLElement, children: React.ReactNode, options: MountXrbAppOptions = {}): XrbAppMount {
  return mountApp(container, children, { ...options, ...legacyOptions(options) }) as XrbAppMount;
}
