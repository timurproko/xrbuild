/** Stable workspace preset reference; existence is checked only at operation start. */
export const validHandPresetId = (id: unknown): id is string => typeof id === 'string' && /^(default|p-[a-zA-Z0-9-]{1,64})$/.test(id);
