export function mainCheckoutOf(dir: string): string | undefined;
export function defaultDevSnapshotRoot(core: string, home?: string): string;
export function devWorkspaceSource(core: string, options?: { source?: string; env?: NodeJS.ProcessEnv }): string;
export interface AutomaticDevLaunch { source: string; root: string; workspace: string; port: number }
export function automaticDevLaunch(core: string, args?: readonly string[], env?: NodeJS.ProcessEnv): AutomaticDevLaunch | null;
