// Loaded only by the app's Vite CLI, never imported by the app or its build. Keep the app's own Vite version.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const slash = file => file.replaceAll('\\', '/');

export function liveCoreConfig(dir, links, configFiles = []) {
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
  const startWatching = new WeakMap();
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
          const ignored = watch?.ignored ?? [], deferred = new Set();
          let armed = false;
          config.server.watch = {
            ...watch,
            // Vite starts watching before configureServer. The Node backend checks ignores before opening a path.
            useFsEvents: false,
            ignored: [...(Array.isArray(ignored) ? ignored : [ignored]), file => {
              // Match **/.artifacts/** (and the directory itself) below the app, not in its ancestors.
              const relative = slash(path.relative(dir, path.resolve(dir, file)));
              if (!path.isAbsolute(relative) && !relative.startsWith('../')
                && /(?:^|\/)(?:\.artifacts|\.cache|node_modules)(?:\/|$)/.test(relative)) return true;
              if (armed) return false;
              deferred.add(file);
              return true;
            }],
          };
          startWatching.set(config, watcher => {
            armed = true;
            if (deferred.size) watcher.add([...deferred]);
            deferred.clear();
          });
        }
      },
      configureServer({ watcher, config }) {
        // A locked file can emit an EventEmitter error even outside the ignored directories.
        watcher.on('error', error => config.logger.warn(`[panel] dev watcher: ${error.message}`));
        startWatching.get(config)?.(watcher);
        startWatching.delete(config);
      },
      async resolveId(id, importer) {
        const [file] = id.split(/[?#]/, 1), suffix = id.slice(file.length);
        const entry = entries.get(file);
        if (entry) return entry + suffix;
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
          if (!relative && entries.has(name)) return entries.get(name) + suffix;
          if (relative.startsWith('src/')) return this.resolve(src + relative.slice(3) + suffix, importer, { skipSelf: true });
        }
      },
    }],
  };
}

export default async function (env) {
  const dir = process.cwd();
  const vite = createRequire(path.join(dir, 'package.json'))('vite');
  const app = await vite.loadConfigFromFile(env, undefined, dir);
  return vite.mergeConfig(app?.config ?? {}, liveCoreConfig(dir, JSON.parse(process.env.XRB_DEV_LINKS), app?.dependencies ?? []));
}
