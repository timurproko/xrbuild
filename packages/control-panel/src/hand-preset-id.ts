/** Stable workspace preset reference; existence is checked only at operation start. */
export const validHandPresetId = (id: unknown): id is string => typeof id === 'string' && /^(default|p-[a-zA-Z0-9-]{1,64})$/.test(id);
/** An app's Hands choice: a stable preset id, legacy Default (the first preset), or `custom`: the Custom values an edit left. */
export const APP_CUSTOM_HANDS = 'custom';
export const validAppHandPreset = (id: unknown): id is string => id === APP_CUSTOM_HANDS || validHandPresetId(id);
