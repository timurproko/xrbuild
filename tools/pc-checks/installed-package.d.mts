/** The absolute path of the LocalAppDataLow (`low`) or LocalAppData known folder, as Windows resolves it for `env`. */
export function windowsKnownFolder(low: boolean, signal?: AbortSignal, env?: NodeJS.ProcessEnv): Promise<string>;
/** The environment a package's normal launch has: no panel data or log folder, and a development panel's launcher profile. */
export function standaloneEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
/** The installed package an executable belongs to, read as the Installed package check uses it; throws when it is not one. */
export function verifyInstalledPackage(selected: string, options?: { env?: NodeJS.ProcessEnv; signal?: AbortSignal }): Promise<unknown>;
