type Recovery = 'restart' | null;

export class ExtensionGap extends Error {
  status: number;
  recovery: Recovery;
  constructor(method: string, recovery?: unknown);
}

export function extensionGap(owner: string): { since: number; recovery: Recovery } | null;
export function watchExtensionGaps(listener: () => void): () => boolean;
export function extensionAnswered(owner: string): void;
export function extensionFailed(owner: string, method: string, error: unknown): unknown;
export function extensionResponseError(method: string, status: number, data: unknown): ExtensionGap | (Error & { status: number });
