// The native builder owns its lock in a child process. Parent loss aborts owned commands and releases receipts/locks.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rebuildHost, resolvedHostFreshness, type RebuildOptions } from './host-build.ts';
import { workerJobContext, type JobContext } from './jobs.ts';

export async function rebuildHostInWorker(repo: string, workspace: string, ctx: JobContext, options: RebuildOptions = {}) {
  await ctx.run(process.execPath, [path.join(import.meta.dirname, 'host-build-worker.ts'), JSON.stringify({ repo, workspace, options })], { cwd: repo, cancellation: 'ipc' });
  return resolvedHostFreshness(repo, workspace, options.coreOnly, options.pluginOrigin);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const worker = workerJobContext();
  try {
    const { repo, workspace, options } = JSON.parse(process.argv[2] ?? '{}');
    if (typeof repo !== 'string' || typeof workspace !== 'string' || !path.isAbsolute(repo) || !path.isAbsolute(workspace)) throw new Error('Invalid native builder workspace');
    await rebuildHost(repo, workspace, worker.ctx, options);
  } catch (error) { console.error((error as Error).message); process.exitCode = 1; }
  finally { worker.dispose(); }
}
