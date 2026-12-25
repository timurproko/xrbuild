export const PROGRESS_AUTOCLOSE_KEY: 'panel.progressAutoclose';
export const LEGACY_REBUILD_AUTOCLOSE_KEY: 'panel.rebuildAutoclose';
export function readAutoclose(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined): boolean;
export function writeAutoclose(storage: Pick<Storage, 'setItem'> | null | undefined, checked: boolean): void;
export function subscribeAutoclose(listener: () => void): () => void;
