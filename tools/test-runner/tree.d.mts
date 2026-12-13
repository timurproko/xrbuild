export interface TestTreeError { path: string; code: string; error: string }
export function measureTestTree(dir: string): Promise<{ bytes: number; files: number }>;
export function removeTestTree(dir: string, options?: { retries?: number }): Promise<{ result: 'removed' | 'failed'; removedBytes: number; errors: TestTreeError[] }>;
