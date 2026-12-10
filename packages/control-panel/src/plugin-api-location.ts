import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runningCore = fileURLToPath(new URL('../../../', import.meta.url));
/** The one permanent core path plugins may use when bootstrapping. */
export const pluginApiPath = (core = runningCore): string => path.resolve(core, 'packages/plugin-api/index.ts');
/** Explicit core always wins over a stale shell or caller environment. */
export function pluginEnvironment(core = runningCore, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, XRB_CORE: path.resolve(core), XRB_PLUGIN_API: pluginApiPath(core) };
}
