import path from 'node:path';
import { build } from 'esbuild';

const ui = path.resolve(import.meta.dirname, '../../ui');

/**
 * Bundles `entry` (a TSX module that default-exports a function) for Node with esbuild, because Node cannot load .tsx, and
 * loads it from a data URL so nothing is written to disk. Imports in `entry` resolve against the panel's `ui` folder.
 */
export async function bundleUi<T>(entry: string): Promise<T> {
  const out = await build({ stdin: { contents: entry, resolveDir: ui, loader: 'tsx' }, bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', nodePaths: [path.resolve(import.meta.dirname, '../../node_modules')], banner: { js: `import { createRequire as __cr } from 'node:module'; const require = __cr(${JSON.stringify(import.meta.url)});` } });
  const module = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  return module.default as T;
}

/** A component of `file` (a path under `ui/react`) as its first paint draws it: rendered to static HTML. */
export async function renderUi(file: string, name: string, props: object = {}): Promise<string> {
  const render = await bundleUi<(props: object) => string>(`import { renderToStaticMarkup } from 'react-dom/server'; import { createElement } from 'react';
    import { ${name} } from ${JSON.stringify(path.join(ui, 'react', file).replaceAll('\\', '/'))};
    export default (props) => renderToStaticMarkup(createElement(${name}, props));`);
  return render(props);
}
