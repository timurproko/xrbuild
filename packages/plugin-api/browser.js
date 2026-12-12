// Browser-safe contract entry. The panel supplies scoped mounts/helpers, never Node modules. Its only import is the
// Run declaration check, itself a dependency-free leaf shared with the panel.
export { RUN_DECLARATION_VERSION, RUN_DECLARATION_LIMITS, validateRunDeclaration } from '@xr-build/control-panel/run-declarations';
export const PANEL_EXTENSION_VERSION = 1;
export function definePanelExtension(mount) {
  if (typeof mount !== 'function') throw new TypeError('An extension needs a mount function');
  return Object.freeze({ version: PANEL_EXTENSION_VERSION, mount });
}
