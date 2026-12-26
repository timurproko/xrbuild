import type { ChildProcess, spawn } from 'node:child_process';
export const USAGE: string;
export function parseFocusArgs(args: readonly string[]): { keep: boolean; tail?: number; help: boolean; exec: boolean; passthrough: boolean; forwarded: string[] };
export function runInScratch(command: string, args: readonly string[], options?: { env?: NodeJS.ProcessEnv; keep?: boolean; tail?: number; cwd?: string; spawnImpl?: typeof spawn; spawnOptions?: import('node:child_process').SpawnOptions; log?: (line: string) => void; onOutput?: (output: string) => void; onSpawn?: (child: ChildProcess) => void }): Promise<number>;
export function recordFailedTests(output: string, env?: NodeJS.ProcessEnv): void;
export function runFocusedTests(args?: readonly string[], options?: { env?: NodeJS.ProcessEnv; cwd?: string }): Promise<number>;
export function execCommand(command: string, args: readonly string[], platform?: NodeJS.Platform): [string, string[], import('node:child_process').SpawnOptions?];
