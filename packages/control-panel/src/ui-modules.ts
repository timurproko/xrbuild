// The panel's browser code needs no build step: the server turns TypeScript and JSX under ui/ into JavaScript when a
// page asks for it, and serves React as ES modules bundled once from node_modules (the import map in index.html names them).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { build, transform } from 'esbuild';
import { PANEL_DIR } from './env.ts';
import { HttpError } from './http.ts';
import { isInside } from './projects.ts';

/** The bare specifiers panel modules import, and the /vendor/ file each resolves to (see the import map in ui/index.html). */
export const VENDOR_IMPORTS: Readonly<Record<string, string>> = {
  react: '/vendor/react.js',
  'react/jsx-runtime': '/vendor/react-jsx-runtime.js',
  'react-dom': '/vendor/react-dom.js',
  'react-dom/client': '/vendor/react-dom-client.js',
};

const JAVASCRIPT = 'text/javascript; charset=utf-8';

/** A UI source file the server transforms rather than sends: .ts and .tsx, never a declaration file. */
export const isUiModule = (urlPath: string): boolean => /\.tsx?$/i.test(urlPath) && !/\.d\.ts$/i.test(urlPath);

interface Transformed { mtimeMs: number; size: number; code: string }
const transformed = new Map<string, Transformed>();

/**
 * Serves `urlPath` (percent-encoded, as serveStatic takes it) from `root` as JavaScript. The result is kept per path
 * and reused while the file's modification time and size stay the same, so an edit shows on the next request.
 */
export async function serveUiModule(res: ServerResponse, root: string, urlPath: string): Promise<void> {
  let rel: string;
  try { rel = decodeURIComponent(urlPath.split(/[?#]/)[0]!); } catch { throw new HttpError(400, 'bad path'); }
  rel = rel.replace(/^\/+/, '');
  if (rel.includes('\0') || !isInside(root, rel)) throw new HttpError(403, 'path outside the served folder');
  const file = path.resolve(root, rel), stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) throw new HttpError(404, `not found: ${rel}`);
  if (!isInside(fs.realpathSync.native(root), fs.realpathSync.native(file))) throw new HttpError(403, 'path outside the served folder');
  let entry = transformed.get(file);
  if (!entry || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size) {
    try {
      const result = await transform(fs.readFileSync(file, 'utf8'), {
        loader: file.toLowerCase().endsWith('.tsx') ? 'tsx' : 'ts', jsx: 'automatic', format: 'esm', target: 'es2022',
        sourcemap: 'inline', sourcefile: `/${rel}`,
      });
      entry = { mtimeMs: stat.mtimeMs, size: stat.size, code: result.code };
    } catch (error) {
      // A page that imports a broken module fails to load it; the reason is in the response, not a blank 200.
      throw new HttpError(500, `could not transform ${rel}: ${(error as Error).message}`);
    }
    transformed.set(file, entry);
  }
  res.writeHead(200, { 'content-type': JAVASCRIPT, 'cache-control': 'no-store' });
  res.end(entry.code);
}

let vendor: Promise<Map<string, string>> | null = null;

/** Entry sources: CommonJS React has no static named exports, so each name is re-exported explicitly. */
function vendorEntries(): Record<string, string> {
  const require = createRequire(path.join(PANEL_DIR, 'package.json'));
  const names = (id: string) => Object.keys(require(id)).filter(name => /^[A-Za-z_$][\w$]*$/.test(name) && name !== 'default');
  const reexport = (id: string, local: string) => `import * as ${local} from ${JSON.stringify(id)}; const m = ${local}.default ?? ${local}; export default m; export const { ${names(id).join(', ')} } = m;`;
  return {
    'react.js': reexport('react', 'r'),
    'react-jsx-runtime.js': reexport('react/jsx-runtime', 'r'),
    'react-dom.js': reexport('react-dom', 'r'),
    'react-dom-client.js': reexport('react-dom/client', 'r'),
  };
}

/** React bundled once, in one file per specifier plus a shared chunk, so every module sees the same React. */
function bundleVendor(): Promise<Map<string, string>> {
  vendor ??= (async () => {
    const entries = vendorEntries();
    const result = await build({
      // `out` names each file: esbuild would otherwise derive a name from the virtual path.
      entryPoints: Object.keys(entries).map(name => ({ in: `vendor:${name}`, out: name.replace(/\.js$/, '') })),
      plugins: [{
        name: 'vendor-entries',
        setup(b) {
          b.onResolve({ filter: /^vendor:/ }, args => ({ path: args.path.slice('vendor:'.length), namespace: 'vendor' }));
          b.onLoad({ filter: /.*/, namespace: 'vendor' }, args => ({ contents: entries[args.path]!, resolveDir: PANEL_DIR, loader: 'js' }));
        },
      }],
      bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, write: false, outdir: 'vendor',
      entryNames: '[name]', chunkNames: 'chunk-[hash]', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    return new Map(result.outputFiles.map(file => [path.basename(file.path), file.text]));
  })().catch(error => { vendor = null; throw error; });
  return vendor;
}

/** Serves a bundled React module from /vendor/ (one of VENDOR_IMPORTS or its shared chunk); false for any other name. */
export async function serveVendorModule(res: ServerResponse, name: string): Promise<boolean> {
  if (!/^[\w.-]+\.js$/.test(name)) return false;
  const text = (await bundleVendor()).get(name);
  if (text === undefined) return false;
  res.writeHead(200, { 'content-type': JAVASCRIPT, 'cache-control': 'no-store' });
  res.end(text);
  return true;
}
