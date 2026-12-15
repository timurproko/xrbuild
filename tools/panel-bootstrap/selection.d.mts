export function mainCheckoutOf(dir: string): string | undefined;
export function defaultDevSnapshotRoot(core: string, home?: string): string;
export function devWorkspaceSource(core: string, options?: { source?: string; env?: NodeJS.ProcessEnv }): string;
export interface AutomaticDevLaunch { source: string; root: string; workspace: string; port: number }
export function automaticDevLaunch(core: string, args?: readonly string[], env?: NodeJS.ProcessEnv): AutomaticDevLaunch | null;
export const CURRENT_SUFFIX: string, GENERATION: RegExp, LEGACY_BACKUP: RegExp;
export function sameName(a: string, b: string): boolean;
export function snapshotMember(group: string, name: string): 'legacy' | 'generation' | 'backup' | null;
export interface RecoveryCopy { name: string; invocation: string }
export interface SnapshotSelection { version: 1; current: string; backup?: RecoveryCopy }
export function recoveryCopy(value: unknown, group: string, current: string): RecoveryCopy | undefined;
export function readLayoutRecord(file: string): Record<string, unknown> | null;
export function readSnapshotSelection(root: string): SnapshotSelection | null;
export function selectedDevWorkspace(root: string): string | null;
