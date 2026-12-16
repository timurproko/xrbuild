// appAssets(): the Vite side of the app's `assets/` folder (see ../assets.ts). The dev server answers
// `<base>assets/<file>` from the folder; the build emits every file as dist/assets/<file>, beside the hashed chunks.
// Dotfiles and Markdown notes stay out. A file whose path matches a generated chunk stops the build.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

export const APP_ASSETS_FOLDER = 'assets';
const TYPES = {
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.usdz': 'model/vnd.usdz+zip',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.ktx2': 'image/ktx2', '.ktx': 'image/ktx', '.basis': 'application/octet-stream', '.hdr': 'image/vnd.radiance', '.exr': 'image/x-exr',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm',
};
export const assetType = (file) => TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
/** Notes and hidden files stay in the source folder. */
export const shipsAsAsset = (name) => !name.startsWith('.') && !/\.md$/i.test(name);

/** Every shipped file below `dir`, as forward-slash paths relative to it. */
export function listAppAssets(dir) {
  const out = [];
  const walk = (relative) => {
    let entries;
    try { entries = fs.readdirSync(path.join(dir, relative), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (!shipsAsAsset(entry.name)) continue;
      const next = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(next); else if (entry.isFile()) out.push(next);
    }
  };
  walk('');
  return out.sort();
}

/** `request` (a URL path below the server's base) as a file inside `dir`, or null when it is not one of its assets. */
export function assetFile(dir, base, request) {
  const pathname = decodeURIComponent((request ?? '').split(/[?#]/)[0]);
  const prefix = `${base.endsWith('/') ? base : `${base}/`}${APP_ASSETS_FOLDER}/`.replace(/^\.\//, '/');
  if (!pathname.startsWith(prefix)) return null;
  const relative = pathname.slice(prefix.length);
  if (!relative || relative.split('/').some((part) => part === '..' || !shipsAsAsset(part))) return null;
  const file = path.resolve(dir, relative);
  if (path.relative(dir, file).startsWith('..') || path.isAbsolute(path.relative(dir, file))) return null;
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

function emitRenderNotices(context, bundle, occupied) {
  // AO is lazy but its chunk is distributed with the build. Include the pinned dependencies' actual notices.
  if (!Object.values(bundle).some(entry => entry.type === 'chunk' && Object.keys(entry.modules).some(id => /[/\\]n8ao[/\\]dist[/\\]N8AO\.js$/.test(id)))) return;
  for (const [dependency, notice] of [['n8ao', 'LICENSE'], ['postprocessing', 'LICENSE.md']]) {
    const fileName = `${APP_ASSETS_FOLDER}/licenses/${dependency}-LICENSE.txt`;
    if (bundle[fileName] || occupied?.has(fileName)) context.error(`App asset occupies the dependency notice path ${fileName}`);
    const directory = path.dirname(path.dirname(require.resolve(dependency)));
    context.emitFile({ type: 'asset', fileName, source: fs.readFileSync(path.join(directory, notice)) });
  }
}

/** For apps that ship the runtime but do not use the app asset folder plugin. */
export function renderDependencyNotices() {
  return { name: 'render-dependency-notices', generateBundle(_options, bundle) { emitRenderNotices(this, bundle); } };
}

export function appAssets(options = {}) {
  const folder = options.folder ?? APP_ASSETS_FOLDER;
  let dir = '', base = '/', logger = console;
  return {
    name: 'app-assets',
    configResolved(config) {
      dir = path.resolve(config.root, folder);
      base = config.base && config.base !== './' && config.base !== '' ? config.base : '/';
      logger = config.logger ?? console;
    },
    resolveId(id) {
      // three.js r187 no longer distributes this starter font. Rebuild stages the checked portable copy.
      if (id !== 'three/examples/fonts/helvetiker_bold.typeface.json' && id !== 'three/examples/fonts/helvetiker_bold.typeface.json?import') return;
      const checked = path.join(dir, 'fonts', 'helvetiker', 'helvetiker_bold.typeface.json');
      if (fs.existsSync(checked)) return checked;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Module imports are Vite's to transform, even if the same URL is also used as a raw app asset.
        const query = req.url?.split('?')[1];
        if (query && new URLSearchParams(query).has('import')) return next();
        const file = assetFile(dir, base, req.url);
        if (!file) return next();
        res.setHeader('Content-Type', assetType(file));
        res.setHeader('Cache-Control', 'no-cache');
        fs.createReadStream(file).on('error', next).pipe(res);
      });
    },
    generateBundle(_options, bundle) {
      const files = listAppAssets(dir);
      for (const relative of files) {
        const fileName = `${APP_ASSETS_FOLDER}/${relative}`;
        if (bundle[fileName]) this.error(`${folder}/${relative} has the same path as a generated file; rename it`);
        this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(path.join(dir, relative)) });
      }
      emitRenderNotices(this, bundle, new Set(files.map(file => `${APP_ASSETS_FOLDER}/${file}`)));
      if (files.length) logger.info(`App assets: ${files.length} file${files.length === 1 ? '' : 's'} from ${folder}/.`);
    },
  };
}
export default appAssets;
