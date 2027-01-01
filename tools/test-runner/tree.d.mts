export interface TestTreeError { path: string; code: string; error: string }
export function measureTestTree(dir: string): Promise<{ bytes: number; files: number }>;
export function removeTestTree(dir: string, options?: { retries?: number; last?: string; signal?: AbortSignal }): Promise<{ result: 'removed' | 'failed' | 'stopped'; removedBytes: number; errors: TestTreeError[] }>;
