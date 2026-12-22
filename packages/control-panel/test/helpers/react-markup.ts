import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import type { TestContext } from 'node:test';

const require = createRequire(import.meta.url);
const ui = path.resolve(import.meta.dirname, '../../ui/react');

/**
 * Bundles a TSX entry the way the panel serves its components (React's automatic JSX runtime, the real design-system
 * modules) and loads it, so a test can draw a component to markup with `react-dom/server`. React stays external, resolved
 * to this package's own copy: the panel serves it through an import map, which Node does not have.
 */
export async function loadReact<Module>(t: TestContext, entry: string): Promise<Module> {
  return loadReactIn(await temporaryDirectory(t, { prefix: 'react-markup' }), entry);
}

/** The same, writing the bundle into `directory`, which the caller removes. */
export async function loadReactIn<Module>(directory: string, entry: string): Promise<Module> {
  const bundle = await build({
    stdin: { contents: entry, resolveDir: ui, loader: 'tsx', sourcefile: 'entry.tsx' },
    bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', logLevel: 'error',
    plugins: [{ name: 'react-from-package', setup(b) {
      b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    } }],
  });
  const file = path.join(directory, 'entry.mjs');
  await writeFile(file, bundle.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}
