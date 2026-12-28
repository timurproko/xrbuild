// An optional already-installed Vite, without package-manager/lifecycle scripts. The panel owns this IPC child.
import { createRequire } from 'node:module';
import path from 'node:path';
import config from './dev-core.vite.mjs';

// A panel crash must not leave the worker or server running.
process.once('disconnect', () => process.exit(0));
process.once('message', async value => {
  if (value !== 'activate') { process.exitCode = 1; process.disconnect(); return; }
  // Play has admitted the run. Only now touch the app's executable dependencies, Vite config and plugins.
  const dir = process.env.XRB_HEADSET_VITE_ROOT;
  try {
    process.chdir(dir);
    const vite = createRequire(path.join(dir, 'package.json'))('vite');
    const opts = await config({ command: 'serve', mode: 'development' }, 'runner');
    if (opts.server?.https || opts.server?.middlewareMode || opts.server?.proxy || opts.server?.hmr && typeof opts.server.hmr === 'object') {
      throw new Error('Unsupported settings for a prepared Dev worker');
    }
    const server = await vite.createServer(vite.mergeConfig(opts, {
      root: dir, configFile: false, cacheDir: process.env.XRB_HEADSET_VITE_CACHE,
      server: { host: '127.0.0.1', port: Number(process.env.XRB_HEADSET_VITE_PORT), strictPort: true, open: false, allowedHosts: [] },
    }));
    await server.listen();
    process.send?.('active');
  } catch {
    process.send?.('failed');
  }
});
process.send?.('ready');
