// Browser-safe contract entry. The panel supplies scoped mounts/helpers, never Node modules.
export const PANEL_EXTENSION_VERSION = 1;
export function definePanelExtension(mount) {
  if (typeof mount !== 'function') throw new TypeError('An extension needs a mount function');
  return Object.freeze({ version: PANEL_EXTENSION_VERSION, mount });
}
