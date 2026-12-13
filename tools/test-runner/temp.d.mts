export interface TeardownScope { after(fn: () => unknown): void }
export function temporaryRoot(env?: NodeJS.ProcessEnv): string;
export function onTeardown(scope: TeardownScope | undefined, close: () => unknown): void;
export function temporaryDirectory(scope: TeardownScope | undefined, options?: { prefix?: string; env?: NodeJS.ProcessEnv }): Promise<string>;
export function temporaryDirectorySync(scope: TeardownScope | undefined, options?: { prefix?: string; env?: NodeJS.ProcessEnv }): string;
export function drainProcessScope(env?: NodeJS.ProcessEnv): Promise<void>;
