// An optional already-installed Vite, without package-manager/lifecycle scripts. The panel owns this IPC child.
import { createRequire } from 'node:module';
import path from 'node:path';
import config from './dev-core.vite.mjs';

// A panel crash must not leave the prewarmed server listening.
process.once('disconnect', () => process.exit(0));
const dir = process.cwd();
const vite = createRequire(path.join(dir, 'package.json'))('vite');
let active = false;
process.on('message', value => {
  if (value === 'activate' && !active) { active = true; process.send?.('active'); }
});
const gate = {
  name: 'xrb-headset-idle',
  configureServer(server) {
    server.middlewares.use((_req, res, next) => {
      if (active) return next();
      res.writeHead(404, { 'cache-control': 'no-store' }).end();
    });
  },
};
const opts = await config({ command: 'serve', mode: 'development' }, 'runner');
if (opts.server?.https || opts.server?.middlewareMode || opts.server?.proxy || opts.server?.hmr && typeof opts.server.hmr === 'object')
  throw new Error('Unsupported settings for a prepared Dev server');
const server = await vite.createServer(vite.mergeConfig(opts, {
  root: dir, configFile: false, cacheDir: process.env.XRB_HEADSET_VITE_CACHE,
  server: { host: '127.0.0.1', port: Number(process.env.XRB_HEADSET_VITE_PORT), strictPort: true, open: false, allowedHosts: [] },
  plugins: [gate],
}));
await server.listen();
process.send?.('ready');
