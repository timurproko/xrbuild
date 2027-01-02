// Loaded only by the app's Vite CLI, never imported by the app or its build. Keep the app's own Vite version.
import { EventEmitter } from 'node:events';
import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { createRequire } from 'node:module';
import path from 'node:path';
import { headsetDevBundle } from './headset-dev-bundle.mjs';

const slash = file => file.replaceAll('\\', '/');
const startingWatchers = new Map();
let restoreEmit;

// Vite 6 constructs and starts its bundled Chokidar watcher before exposing it to configureServer.
// Find only our watcher by the identity of its ignore predicate, without delaying its scan or swallowing
// unrelated errors. Bind the real listener on the first startup error or at normal server handoff.
function bindStartupWatcherErrors(ignore, onError) {
  if (!startingWatchers.size) {
    const emit = EventEmitter.prototype.emit;
    function emitWhileStarting(event, ...args) {
      if (event === 'error') {
        const ignored = Object.getOwnPropertyDescriptor(this, 'options')?.value?.ignored;
        if (Array.isArray(ignored)) {
          for (const rule of ignored) {
            const bind = startingWatchers.get(rule);
            if (bind) { bind(this); break; }
          }
        }
      }
      return Reflect.apply(emit, this, [event, ...args]);
    }
    EventEmitter.prototype.emit = emitWhileStarting;
    restoreEmit = () => {
      if (EventEmitter.prototype.emit === emitWhileStarting) EventEmitter.prototype.emit = emit;
    };
  }
  const bind = watcher => {
    if (!startingWatchers.delete(ignore)) return;
    if (!startingWatchers.size) restoreEmit();
    watcher.on('error', onError);
  };
  startingWatchers.set(ignore, bind);
  return bind;
}

export function liveCoreConfig(dir, links, configFiles = [], bundleHeadset = false) {
  const entries = new Map(), copies = [], watched = [...configFiles];
  const appRequire = createRequire(path.join(dir, 'package.json')), appEntry = slash(path.join(dir, 'index.html'));
  for (const { name, folder, source } of links) {
    const manifest = path.join(source, 'package.json');
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    watched.push(manifest);
    // Only public entries in the vendored src/ tree, not checkout-only exports such as ./testing.
    const exports = typeof pkg.exports === 'string' ? { '.': pkg.exports } : pkg.exports;
    for (const [key, value] of Object.entries(exports ?? {})) {
      const target = typeof value === 'string' ? value : value?.import ?? value?.default;
      if (typeof target === 'string' && target.startsWith('./src/') && !target.split('/').includes('..')) {
        entries.set(name + key.slice(1), slash(path.resolve(source, target)));
      }
    }
    // A component library in embedded/ need not have an install in this checkout. Resolve its external
    // dependencies from the app's installation (including pnpm's nested dependencies), not from embedded/.
    let installed;
    try { installed = slash(appRequire.resolve(name)); } catch { /* a new dependency may exist only in core */ }
    copies.push({ name, local: path.resolve(dir, folder), src: slash(path.resolve(source, 'src')), installed });
  }
  const bindWatcher = new WeakMap();
  const runtime = bundleHeadset && copies.find(copy => copy.name === '@app/runtime');
  let bundle;
  if (runtime) try {
    const esbuild = createRequire(appRequire.resolve('vite'))('esbuild');
    const sources = [...entries].filter(([key]) => key === runtime.name || key.startsWith(runtime.name + '/')).map(([, file]) => file);
    bundle = headsetDevBundle({ sources, root: runtime.src, esbuild, resolveExternal: appEntry, installed: runtime.installed });
  } catch { /* an unsupported Vite installation keeps the usual live graph */ }
  return {
    optimizeDeps: { exclude: links.map(link => link.name) },
    resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber'] },
    plugins: [{
      name: 'live-core', enforce: 'pre', apply: 'serve',
      configResolved(config) {
        // Extend rather than replace Vite's normal workspace access and config restart watches.
        config.server.fs.allow.push(...copies.map(copy => copy.src));
        config.configFileDependencies.push(...watched.map(file => slash(path.resolve(dir, file))));
        const watch = config.server.watch;
        if (watch !== null) {
          const ignored = watch?.ignored ?? [];
          const ignoreScratch = file => {
            // Match **/.artifacts/** (and the directory itself) below the app, not in its ancestors.
            const relative = slash(path.relative(dir, path.resolve(dir, file)));
            return !path.isAbsolute(relative) && !relative.startsWith('../')
              && /(?:^|\/)(?:\.artifacts|\.cache|node_modules)(?:\/|$)/.test(relative);
          };
          config.server.watch = { ...watch, ignored: [...(Array.isArray(ignored) ? ignored : [ignored]), ignoreScratch] };
          bindWatcher.set(config, bindStartupWatcherErrors(ignoreScratch,
            error => config.logger.warn(`[panel] dev watcher: ${error.message}`)));
        }
      },
      configureServer({ watcher, config }) {
        bindWatcher.get(config)?.(watcher);
        bindWatcher.delete(config);
      },
      async resolveId(id, importer, options) {
        const [file] = id.split(/[?#]/, 1), suffix = id.slice(file.length);
        const entry = entries.get(file);
        if (entry) return (!suffix && !options?.ssr && entry.startsWith(`${runtime?.src}/`) && await bundle?.entry(entry, options?.scan)) || entry + suffix;
        if (!importer) return;
        if (!file.startsWith('.') && !path.isAbsolute(file)) {
          const copy = copies.find(copy => importer.startsWith(copy.src + '/'));
          if (!copy) return;
          // From the app root first: an importer inside node_modules makes Vite skip pre-bundling and serve CommonJS raw.
          const own = await this.resolve(id, appEntry, { skipSelf: true });
          return own ?? (copy.installed ? this.resolve(id, copy.installed, { skipSelf: true }) : undefined);
        }
        const absolute = file.startsWith('/') ? path.resolve(dir, '.' + file) : path.resolve(path.dirname(importer), file);
        for (const { name, local, src } of copies) {
          const relative = slash(path.relative(local, absolute));
          if (!relative && entries.has(name)) {
            const entry = entries.get(name);
            return (!suffix && !options?.ssr && name === runtime?.name && await bundle?.entry(entry, options?.scan)) || entry + suffix;
          }
          if (relative.startsWith('src/')) {
            const resolved = await this.resolve(src + relative.slice(3) + suffix, importer, { skipSelf: true });
            if (!suffix && !options?.ssr && name === runtime?.name && resolved?.id)
              return await bundle?.entry(slash(resolved.id), options?.scan) ?? resolved;
            return resolved;
          }
        }
      },
    }, ...(bundle ? [bundle.plugin] : [])],
  };
}

/** Puts the panel's page stamp (hand policy, headset inputs, controller bindings) at the start of the dev page's head, read at each page load. */
export const devHead = file => ({
  name: 'xrb-dev-head', apply: 'serve',
  transformIndexHtml: { order: 'pre', handler: html => /<head(?:\s[^>]*)?>/i.test(html) ? html.replace(/<head(?:\s[^>]*)?>/i, tag => tag + readFileSync(file, 'utf8')) : readFileSync(file, 'utf8') + html },
});

export const devControllerAssets = (folder, environment) => ({
  name: 'xrb-controller-assets', apply: 'serve',
  configureServer(server) {
    const base = server.config.base.startsWith('/') ? server.config.base : '/';
    const route = base.endsWith('/') ? base : base + '/';
    server.middlewares.use((req, res, next) => {
      const pathname = (req.url || '').split('?')[0];
      const kind = pathname.startsWith(`${route}xr-controllers/`) && folder ? 'xr-controllers' : pathname.startsWith(`${route}xr-environments/`) && environment ? 'xr-environments' : null;
      if (!kind) return next();
      const prefix = `${route}${kind}/`, root = path.join(kind === 'xr-controllers' ? folder : environment, kind);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; return res.end(); }
      let relative;
      try { relative = decodeURIComponent(pathname.slice(prefix.length)); } catch { res.statusCode = 400; return res.end(); }
      if (!relative || relative.includes('\\') || relative.split('/').some(part => !part || part === '.' || part === '..')) { res.statusCode = 404; return res.end(); }
      try {
        const realRoot = realpathSync(root), file = realpathSync(path.join(root, ...relative.split('/')));
        const within = path.relative(realRoot, file);
        if (!within || within === '..' || within.startsWith('..' + path.sep) || path.isAbsolute(within) || !statSync(file).isFile()) throw new Error('not a staged file');
        res.setHeader('content-type', file.endsWith('.json') ? 'application/json; charset=utf-8' : file.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream');
        res.setHeader('cache-control', 'no-store');
        if (req.method === 'HEAD') return res.end();
        pipeline(createReadStream(file), res, () => {});
      } catch { res.statusCode = 404; res.end(); }
    });
  },
});

export default async function (env, loader = 'bundle') {
  const dir = process.cwd();
  const vite = createRequire(path.join(dir, 'package.json'))('vite');
  const app = await vite.loadConfigFromFile(env, undefined, dir, undefined, undefined, loader);
  const links = JSON.parse(process.env.XRB_DEV_LINKS || '[]'), head = process.env.XRB_DEV_HEAD, assets = process.env.XRB_CONTROLLER_ASSETS, environment = process.env.XRB_ENVIRONMENT_ASSETS;
  const live = links.length ? liveCoreConfig(dir, links, app?.dependencies ?? [], process.env.XRB_HEADSET_DEV_BUNDLE === '1') : {};
  return vite.mergeConfig(vite.mergeConfig(app?.config ?? {}, live), { plugins: [...(head ? [devHead(head)] : []), ...(assets || environment ? [devControllerAssets(assets, environment)] : [])] });
}
