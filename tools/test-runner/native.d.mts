export const USAGE: string;
export interface NativeArgs { source?: string; targets: string[]; tests: string[]; defines: string[]; env: string[]; forwarded: string[]; config: string; thirdParty?: string; buildDir?: string; tail?: number; keep: boolean; cleanFirst: boolean; help: boolean }
export function parseNativeArgs(args: readonly string[]): NativeArgs;
export function nativeCheck(args?: readonly string[], options?: {
  env?: NodeJS.ProcessEnv; core?: string; log?: (line: string) => void;
  run?: (command: string, args: string[], options: { env: NodeJS.ProcessEnv; cwd: string }) => Promise<number>;
  tools?: () => Promise<{ cmake: string; generator: string | null }>;
}): Promise<number>;
