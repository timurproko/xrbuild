import type { ReactNode } from 'react';

export function confirmPanelAction(doc: Document, options: { title: string; message?: string; extraContent?: ReactNode; ok?: string; cancel?: string; danger?: boolean; onConfirm?(): void }, signal?: AbortSignal): Promise<boolean>;
