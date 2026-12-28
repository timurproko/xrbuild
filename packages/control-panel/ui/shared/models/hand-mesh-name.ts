/** Display only. Never pass this name to declarations, discovery keys, receipts or settings. */
export const handMeshDisplayName = (label: unknown): string => String(label ?? '').trim().replace(/\s+hand\s+mesh$/i, '');
