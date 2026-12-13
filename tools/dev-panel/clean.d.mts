import type { DevProcessProbe } from '@xr-build/control-panel/dev';
export const USAGE: string;
export function cleanDevelopmentSandboxes(args?: readonly string[], options?: { env?: NodeJS.ProcessEnv; home?: string; out?: (line: string) => void; probe?: DevProcessProbe }): Promise<number>;
