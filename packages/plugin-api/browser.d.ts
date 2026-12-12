// Types of the browser-safe plugin API entry (browser.js).
export { RUN_DECLARATION_VERSION, RUN_DECLARATION_LIMITS, validateRunDeclaration } from '@xr-build/control-panel/run-declarations';
export const PANEL_EXTENSION_VERSION: 1;
export function definePanelExtension<T extends (...args: never[]) => unknown>(mount: T): Readonly<{ version: 1; mount: T }>;
