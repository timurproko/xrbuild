// Static file serving: the panel's own pages and browser modules, the core SDK and the viewer dependencies it serves
// from outside the ui folder, and the revision a page is loaded under. The flat helpers it needs arrive as `StaticFileHelpers`,
// because a platform file never imports a helper.
import { createRequire, stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';

const PANEL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The browser module the panel serves at /sdk/<module>: one of the exact core dependency closure (SDK_MODULES), its types
 * stripped and relative .ts imports pointed at .js. No arbitrary source/package serving or build on navigation.
 */
export async function sdkModuleSource(core: string, sdkModule: string): Promise<string> {
  if (!SDK_MODULES.has(sdkModule)) throw new Error(`not an sdk module: ${sdkModule}`);
  const source = await fs.readFile(path.join(core, 'packages', 'runtime', 'src', sdkModule.replace(/\.js$/, '.ts')), 'utf8');
  return stripTypeScriptTypes(source).replace(/((?:from\s*|import\(\s*)['"]\.[^'"]*)\.ts(['"])/g, '$1.js$2');
}
/** Exact SDK closure for core viewers and the empty diagnostic renderer; the only external import is three. */
export const SDK_MODULES = new Set(['host.js', 'channel.js', 'native-channel.js', 'hand-profile-control.js', 'debug-frame.js', 'debug-renderer.js', 'icon.js', 'icon-object.js', 'hands.js', 'hand-source.js', 'recorded-input.js', 'recorded-hand-source.js', 'hand-correction.js', 'hand-correction-stage.js', 'hand-correction-loader.js', 'hand-correction-modules.js', 'hand-correction-refiner.js', 'hand-refiner.js', 'hand-correction-pose.js', 'hand-correction-kernel.js', 'hand-correction-settings.js', 'hand-correction-pose-settings.js', 'hand-constraints.js', 'hand-constraints-solver.js', 'hand-constraints-settings.js', 'hand-joint-gate.js', 'hand-bone-lengths.js', 'hand-bone-gating.js', 'hand-calibration.js', 'hand-refiner-math.js', 'hand-rigid-filter.js', 'hand-profile.js', 'hand-visual.js', 'hand-mesh-visual.js', 'hand-mesh-client.js', 'hand-mesh-protocol.js', 'hand-mesh-motion.js', 'hand-mesh-skin.js', 'hand-mesh-retention.js', 'hand-mesh-diagnostics.js', 'one-euro.js', 'display-lead.js', 'hand-glide.js', 'hand-correction-estimator.js', 'hand-correction-readouts.js', 'hand-prediction-window.js', 'protocol.js', 'stereo.js', 'eye-marker-colors.js', 'scene-hands.js', 'interaction/grab.js', 'interaction/core/interactor.js', 'interaction/core/glass-touch.js', 'pointer-provenance.js', 'interaction/core/targets.js', 'interaction/core/tuning.js', 'interaction/core/cursor-drawing.js', 'controller-mapping.js', 'controller-schemas.js', 'xr-controller-rays.js', 'xr-controller-models.js', 'pointer-look.js', 'xr-environment.js', 'cursor-style.js']);

/** The three.js add-ons the Pointer preview loads; the loader's relative imports of its geometry and skeleton utilities stay under the same folder. */
export const THREE_ADDONS = ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'];

/** The browser files the panel serves from outside its ui folder, which an Update can change without touching ui/. */
export function servedOutsideUi(core: string): string[] {
  const files = [...SDK_MODULES].map(m => path.join(core, 'packages', 'runtime', 'src', m.replace(/\.js$/, '.ts')));
  files.push(path.join(core, 'packages', 'charts', 'src', 'index.js'));
  try {
    const require = createRequire(path.join(core, 'packages', 'runtime', 'package.json'));
    const three = path.dirname(require.resolve('three'));
    files.push(path.join(three, 'three.module.js'), path.join(three, 'three.core.js'), require.resolve('three/addons/controls/OrbitControls.js'), ...THREE_ADDONS.map(file => require.resolve(`three/addons/${file}`)));
  } catch { /* the viewer dependencies are not installed */ }
  try {
    // /vendor/react*.js is bundled from these packages once per process, so their manifests name what the bundle holds.
    const own = createRequire(path.join(PANEL_DIR, 'package.json'));
    files.push(own.resolve('react/package.json'), own.resolve('react-dom/package.json'));
  } catch { /* React is not installed */ }
  return files;
}


/** The flat helpers static serving uses, passed in because a platform file never imports a helper. */
export interface StaticFileHelpers {
  serveStatic(res: ServerResponse, root: string, urlPath: string, cacheControl?: string): void;
  serveUiModule(res: ServerResponse, root: string, urlPath: string, cacheControl?: string): Promise<void>;
  serveVendorModule(res: ServerResponse, name: string, cacheControl?: string): Promise<boolean>;
  resolveServedFile(root: string, urlPath: string): { file: string };
  isUiModule(urlPath: string): boolean;
  uiRevision(uiDir: string, outside: string[]): string;
  revisionRoute(pathname: string): { revision: string; path: string } | null;
  revisionedDocument(html: string, revision: string): string;
  immutableCache: string;
  /** The error a refused request ends with. */
  refusal(status: number, message: string): Error;
}

export interface StaticFileOptions {
  core: string;
  uiDir: string;
  helpers: StaticFileHelpers;
  /** Browser files of the panel extensions loaded so far. */
  extensionFiles: () => string[];
  controllerPreviewFolder: () => Promise<string>;
}

/** How the files of one request may be cached. */
export interface StaticRequest { fileCache: string }

export function createStaticFiles(options: StaticFileOptions) {
  const { core, uiDir, helpers, extensionFiles, controllerPreviewFolder } = options;
  const currentUiRevision = () => helpers.uiRevision(uiDir, [...servedOutsideUi(core), ...extensionFiles()]);
  // The files /rev/ serves. Panel extensions load after a page may have started, and their files are not served from /rev/, so
  // counting them here would turn the revision a page was given into a missing one mid-load.
  const servedRevision = () => helpers.uiRevision(uiDir, servedOutsideUi(core));
  // A page loads about 200 files within a moment; walking every file's stamp for each would cost more than the cache saves.
  // A page's document always reads the revision fresh, so only a file edited within this window of its page loading is judged against the older value.
  let recentRevision: { value: string; at: number } | null = null;
  const revisionForAssets = () => {
    const now = Date.now();
    if (!recentRevision || now - recentRevision.at > 300) recentRevision = { value: servedRevision(), at: now };
    return recentRevision.value;
  };
  /** Sends a document from the ui folder with its links to panel files under the current revision path; documents are never cached. */
  function sendUiDocument(res: ServerResponse, html: string): void {
    recentRevision = { value: servedRevision(), at: Date.now() };
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(helpers.revisionedDocument(html, recentRevision.value));
  }
  async function serveUiHtml(res: ServerResponse, urlPath: string): Promise<void> {
    sendUiDocument(res, await fs.readFile(helpers.resolveServedFile(uiDir, urlPath).file, 'utf8'));
  }
  const refuseMethod = () => helpers.refusal(405, 'method not allowed');

  return {
    currentUiRevision,
    servedRevision,
    /**
     * Files under /rev/<revision>/ are the ordinary routes with immutable caching. A path of another revision is gone:
     * answering it with the current files would let the browser keep them under the old name. Rewrites `url.pathname` to the file's own path.
     */
    resolveRevision(method: string, url: URL): StaticRequest {
      const revised = helpers.revisionRoute(url.pathname);
      if (url.pathname.startsWith('/rev/') && !revised) throw helpers.refusal(404, 'not found');
      if (revised) {
        if (method !== 'GET' || revised.revision !== revisionForAssets()) throw helpers.refusal(404, 'This page was loaded from files that have changed; reload it');
        url.pathname = revised.path;
      }
      return { fileCache: revised ? helpers.immutableCache : 'no-store' };
    },
    /** The shared chart library: dependency-free browser modules, served as they are. */
    async serveCharts(method: string, url: URL, res: ServerResponse, { fileCache }: StaticRequest): Promise<boolean> {
      if (method !== 'GET' || url.pathname !== '/charts/index.js') return false;
      const source = await fs.readFile(path.join(core, 'packages', 'charts', 'src', 'index.js'));
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': fileCache, 'Access-Control-Allow-Origin': '*' });
      res.end(source);
      return true;
    },
    /** The viewer dependencies, the Pointer preview's controller models and the core SDK modules. */
    async serveLibraries(method: string, url: URL, parts: string[], res: ServerResponse, { fileCache }: StaticRequest): Promise<boolean> {
      if (method === 'GET' && ['/vendor/three.module.js', '/vendor/three.core.js', '/vendor/OrbitControls.js'].includes(url.pathname)) {
        // Fixed core viewer dependencies, including the WebGL module's relative dependency on three.core.js.
        const require = createRequire(path.join(core, 'packages', 'runtime', 'package.json'));
        if (url.pathname === '/vendor/OrbitControls.js') helpers.serveStatic(res, path.dirname(require.resolve('three/addons/controls/OrbitControls.js')), 'OrbitControls.js', fileCache);
        else helpers.serveStatic(res, path.dirname(require.resolve('three')), path.posix.basename(url.pathname), fileCache);
        return true;
      }
      // The Pointer preview's controller model: the same loader and the same verified models a headset run serves.
      if (method === 'GET' && parts[0] === 'vendor' && parts[1] === 'three-addons' && THREE_ADDONS.includes(parts.slice(2).join('/'))) {
        const file = createRequire(path.join(core, 'packages', 'runtime', 'package.json')).resolve(`three/addons/${parts.slice(2).join('/')}`);
        helpers.serveStatic(res, path.dirname(file), path.basename(file), fileCache);
        return true;
      }
      if (method === 'GET' && parts[0] === 'controller-preview' && parts[1] === 'xr-controllers' && parts.length > 2) {
        helpers.serveStatic(res, await controllerPreviewFolder(), parts.slice(2).join('/'));
        return true;
      }
      if (method === 'GET' && parts[0] === 'vendor' && parts.length === 2 && await helpers.serveVendorModule(res, parts[1]!, fileCache)) return true;
      const sdkModule = parts.slice(1).join('/');
      if (method === 'GET' && parts[0] === 'sdk' && SDK_MODULES.has(sdkModule)) {
        const body = await sdkModuleSource(core, sdkModule);
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': fileCache });
        res.end(body);
        return true;
      }
      return false;
    },
    /** The panel's own pages. A request that is not for one is left alone. */
    async servePage(method: string, url: URL, parts: string[], res: ServerResponse): Promise<boolean> {
      const documents: Record<string, string> = { '/debug/': 'pages/debug.html', '/hands/': 'pages/hands.html' };
      // The Cameras section is removed; its old address opens Apps.
      if (url.pathname === '/calibration/') { if (!['GET', 'HEAD'].includes(method)) throw refuseMethod(); res.writeHead(302, { location: '/', 'cache-control': 'no-store' }); res.end(); return true; }
      const document = documents[url.pathname];
      if (document) {
        if (!['GET', 'HEAD'].includes(method)) throw refuseMethod();
        if (method === 'HEAD') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(); return true; }
        await serveUiHtml(res, document);
        return true;
      }
      if (['/design', '/design/', '/design-system.html'].includes(url.pathname)) {
        if (!['GET', 'HEAD'].includes(method)) throw refuseMethod();
        if (url.pathname !== '/design') { res.writeHead(302, { location: `/design${url.search}`, 'cache-control': 'no-store' }); res.end(); return true; }
        if (method === 'HEAD') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(); return true; }
        await serveUiHtml(res, 'gallery/design-system.html');
        return true;
      }
      if (['/', '/plugins', '/plugins/', '/settings', '/settings/'].includes(url.pathname)) {
        if (method !== 'GET') throw refuseMethod();
        // The panel shell doesn't need plugin discovery, including on a reload during a build.
        const page = parts[0] === 'plugins' ? 'plugins' : parts[0] === 'settings' ? 'settings' : 'projects';
        let html = await fs.readFile(path.join(uiDir, 'pages/index.html'), 'utf8');
        if (page !== 'projects') {
          html = html.replace('class="workspace-pending"', `class="workspace-pending ${page}-page"`)
            .replace('>Apps</button>', `>${page === 'plugins' ? 'Plugins' : 'Settings'}</button>`)
            .replace('<main id="dashboard"', '<main hidden id="dashboard"');
          const frame = page === 'plugins' ? 'plugins-manager' : 'global-settings';
          html = html.replace(new RegExp(`(<main id="${frame}"[^>]*?) hidden>`), '$1>');
        }
        sendUiDocument(res, html);
        return true;
      }
      return false;
    },
    /** Any other file of the ui folder: a module, a document or a plain file. */
    async serveUiFile(url: URL, res: ServerResponse, { fileCache }: StaticRequest): Promise<void> {
      // The documented page and plugin UI import `/toast.js`; the file now lives with the design-system enhancers. A redirect
      // (not a copy) makes the module's own relative imports resolve from its real folder.
      if (url.pathname === '/toast.js') { res.writeHead(302, { location: '/design-system/enhancers/toast.js' }); res.end(); return; }
      if (helpers.isUiModule(url.pathname)) return helpers.serveUiModule(res, uiDir, url.pathname, fileCache);
      if (/\.html?$/i.test(url.pathname)) return serveUiHtml(res, url.pathname);
      return helpers.serveStatic(res, uiDir, url.pathname, fileCache);
    },
  };
}
