import type { Plugin } from '../../shared/models/plugin-model.ts';

/** An author's image or glyph always wins over a panel fallback. Use capability facts, not display names. */
export function pluginIconKind(plugin: Plugin) {
  if (plugin.icon || plugin.glyph) return null;
  if (plugin.type === 'hand mesh' || plugin.providesHands === true) return 'hands';
  if (plugin.type === 'display' || plugin.providers?.some((provider: { role?: string }) => provider.role === 'display')) return 'sunglasses';
  if (plugin.packagerName === 'station') return 'monitor';
  if (plugin.packagerName === 'headset') return 'visor';
  if (plugin.publisherNames?.includes('azure') || plugin.key === 'bundled:publisher-azure') return 'cloud';
  if (plugin.publisherNames?.includes('webxr') || plugin.key === 'bundled:publisher-webxr') return 'globe';
  // The bundled Recorder is a capture tool; other input readers keep the joystick.
  if (plugin.key === 'bundled:hand-recorder') return 'video-camera';
  if (plugin.inputRecordingReader === true) return 'joystick';
  return 'puzzle';
}
