// An optional already-installed Vite, without package-manager/lifecycle scripts. The panel owns this IPC child.
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import config from './dev-core.vite.mjs';

// A panel crash must not leave the worker or server running.
process.once('disconnect', () => process.exit(0));
// Holds the port until Vite listens, so it is free when the app's config and hooks have run. A port taken since prewarm is
// replaced before any app code runs; afterwards a failure is reported, never retried, so the hooks run at most once.
const reserve = port => new Promise((resolve, reject) => {
  const holder = net.createServer();
  holder.once('error', reject);
  holder.listen(port, '127.0.0.1', () => resolve(holder));
});
process.once('message', async value => {
  if (!value || value.activate !== true) { process.exitCode = 1; process.disconnect(); return; }
  // Play has admitted the run. Only now touch the app's executable dependencies, Vite config and plugins.
  if (value.environmentAssets) process.env.XRB_ENVIRONMENT_ASSETS = value.environmentAssets;
  else delete process.env.XRB_ENVIRONMENT_ASSETS;
  if (value.controllerAssets) process.env.XRB_CONTROLLER_ASSETS = value.controllerAssets;
  else delete process.env.XRB_CONTROLLER_ASSETS;
  const dir = process.env.XRB_HEADSET_VITE_ROOT;
  let holder;
  try {
    holder = await reserve(Number(process.env.XRB_HEADSET_VITE_PORT)).catch(() => reserve(0));
    const port = holder.address().port;
    process.chdir(dir);
    process.send?.({ appCode: true, port });
    const vite = createRequire(path.join(dir, 'package.json'))('vite');
    const opts = await config({ command: 'serve', mode: 'development' }, 'runner');
    // These two change what the page is served on, which the ordinary start does not support either. Proxy and an hmr object
    // are ordinary options that Vite applies at createServer, as it does for the CLI, so they are not refused.
    if (opts.server?.https || opts.server?.middlewareMode) {
      throw new Error('Unsupported settings for a prepared Dev worker');
    }
    const server = await vite.createServer(vite.mergeConfig(opts, {
      root: dir, configFile: false, cacheDir: process.env.XRB_HEADSET_VITE_CACHE,
      server: { host: '127.0.0.1', port, strictPort: true, open: false, allowedHosts: [] },
    }));
    await new Promise(resolve => holder.close(resolve));
    holder = null;
    await server.listen();
    process.send?.('active');
  } catch (error) {
    holder?.close();
    process.send?.({ failed: String(error?.message ?? error) });
  }
});
process.send?.('ready');
