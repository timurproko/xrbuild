import type { Plugin } from '../../shared/models/plugin-model.js';

/** An author's image or glyph always wins over a panel fallback. Use capability facts, not display names. */
export function pluginIconKind(plugin: Plugin) {
  if (plugin.icon || plugin.glyph) return null;
  if (plugin.type === 'hand mesh' || plugin.providesHands === true) return 'hands';
  return 'puzzle';
}
