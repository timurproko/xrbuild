import type { ChildProcess } from 'node:child_process';
export const BROWSER_EXIT_GRACE_MS: number;
export interface ProfileSelection { profiles?: readonly string[]; within?: string }
export interface EndedProcess { pid: number; name: string }
export function userDataDirs(commandLine: string): string[];
export function usesProfile(commandLine: string, selection?: ProfileSelection): boolean;
export function endProfileProcesses(selection: ProfileSelection, options?: { platform?: NodeJS.Platform }): Promise<EndedProcess[]>;
export function endTestBrowser(child: ChildProcess, options?: { profile?: string; graceMs?: number; platform?: NodeJS.Platform }): Promise<{ forced: boolean; ended: EndedProcess[] }>;
