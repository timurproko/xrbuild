import type { spawn } from 'node:child_process';
export const USAGE: string;
export function parseFocusArgs(args: readonly string[]): { keep: boolean; tail?: number; help: boolean; forwarded: string[] };
export function runInScratch(command: string, args: readonly string[], options?: { env?: NodeJS.ProcessEnv; keep?: boolean; tail?: number; cwd?: string; spawnImpl?: typeof spawn; log?: (line: string) => void }): Promise<number>;
export function runFocusedTests(args?: readonly string[], options?: { env?: NodeJS.ProcessEnv; cwd?: string }): Promise<number>;
