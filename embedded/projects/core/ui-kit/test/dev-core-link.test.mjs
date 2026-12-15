import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { createServer } from 'vite';

const sampleRoot = fileURLToPath(new URL('../', import.meta.url));
if (!process.env.XRB_PLUGIN_API || !process.env.XRB_CORE) throw new Error('Tests require XRB_PLUGIN_API and XRB_CORE');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
// The core's published dev-core entry, resolved like every embedded test resolves core code.
const coreModules = createRequire(path.join(process.env.XRB_CORE, 'packages/plugin-api/index.ts'));
const { liveCoreConfig } = await import(pathToFileURL(coreModules.resolve('@xr-build/control-panel/dev-core')).href);

test('a linked core file gets the app\'s CommonJS dependencies pre-bundled as ES modules', async (t) => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-core-link' }));
  const app = path.join(root, 'app'), source = path.join(root, 'core/kit');
  const write = async (file, text) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); };
  // The app lists @react-three/fiber, whose zustand imports the CommonJS use-sync-external-store shim.
  await fs.mkdir(path.join(app, 'node_modules/@react-three'), { recursive: true });
  for (const name of ['@react-three/fiber', 'react', 'react-dom', 'three']) {
    const target = await fs.realpath(path.join(sampleRoot, 'node_modules', name));
    await fs.symlink(target, path.join(app, 'node_modules', name), 'junction');
  }
  await write(path.join(app, 'package.json'), JSON.stringify({ type: 'module', dependencies: { '@app/kit': 'file:./kit', '@react-three/fiber': '*' } }));
  await write(path.join(app, 'index.html'), '<script type="module" src="/src/main.ts"></script>');
  await write(path.join(app, 'src/main.ts'), "import '@app/kit';");
  // The installed copy is older and inside node_modules; the linked source is the one served.
  await write(path.join(app, 'node_modules/@app/kit/package.json'), JSON.stringify({ name: '@app/kit', type: 'module', exports: './src/index.ts' }));
  await write(path.join(app, 'node_modules/@app/kit/src/index.ts'), 'export {};');
  await write(path.join(source, 'package.json'), JSON.stringify({ name: '@app/kit', type: 'module', exports: './src/index.ts' }));
  await write(path.join(source, 'src/index.ts'), "export { Canvas } from '@react-three/fiber';");

  const linked = liveCoreConfig(app, [{ name: '@app/kit', folder: 'kit', source }]);
  const server = await createServer({ ...linked, configFile: false, root: app, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
  t.after(() => server.close());
  await server.listen();
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  const get = async url => {
    const response = await fetch(origin + url);
    assert.equal(response.status, 200, url);
    return response.text();
  };
  const entry = /from\s+"([^"]+)"|import\s+"([^"]+)"/.exec(await get('/src/main.ts'));
  const kit = await get(entry[1] ?? entry[2]);
  assert.match(kit, /\/core\/kit\/src\/index\.ts|Canvas/, 'the linked source is served');
  const fiber = /from\s+"([^"]+)"/.exec(kit)?.[1];
  assert.match(fiber, /^\/node_modules\/\.vite\/deps\/@react-three_fiber\.js/, 'the dependency is pre-bundled, not served raw from node_modules');
  const seen = new Set(), queue = [fiber];
  while (queue.length) {
    const url = queue.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    assert.doesNotMatch(url, /\/@fs\/|\/node_modules\/(?!\.vite\/deps\/)/, 'every module of the dependency comes from the pre-bundle');
    const text = await get(url);
    for (const [, next] of text.matchAll(/^\s*(?:import|export)\b[^"'\n]*?from\s*["']([^"']+)["']/gm)) queue.push(new URL(next, origin + url).pathname);
    for (const [, next] of text.matchAll(/^\s*import\s*["']([^"']+)["']/gm)) queue.push(new URL(next, origin + url).pathname);
  }
  assert.match(await get(fiber), /^export \{[^}]*\bCanvas\b/m, 'the pre-bundle is an ES module');
  const bundle = (await Promise.all([...seen].map(get))).join('\n');
  assert.match(bundle, /__commonJS\(\{\s*"[^"]*use-sync-external-store\/[^"]*with-selector/, 'the CommonJS dependency is wrapped inside the pre-bundle');
});
