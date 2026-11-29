export function validShortcut(value: unknown): value is string;
export function shortcutFromEvent(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null;
export function installShortcutCapture(root: EventTarget): () => void;
