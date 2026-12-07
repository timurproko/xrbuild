import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile, spawn } from 'node:child_process';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { assertAppRuntime, copyAppRuntime } from '../src/app-runtime.ts';
import { migrateApp, needsAppMigration, neutralAppSource, neutralViteConfig } from '../src/app-migration.ts';
import { readProject } from '../src/projects.ts';
import { createProject } from '../src/workspace.ts';
import { copyBundledProject } from '../src/embedded-projects.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
const exec = promisify(execFile);
const oldConfig = `import path from 'node:path';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
const core = process.env.XRB_CORE;
if (!core) throw new Error('XRB_CORE is required');
const sdk = (pkg) => path.join(core, 'packages', pkg, 'src', 'index.ts');
export default defineConfig({base:'./',plugins:[react()],resolve:{alias:{'@xr-build/react':sdk('react'),'@xr-build/sdk':sdk('sdk'),'@xr-build/ui-kit':sdk('ui-kit')},dedupe:['three','react','react-dom','@react-three/fiber']},server:{fs:{allow:[searchForWorkspaceRoot(process.cwd()), core]}},build:{target:'es2022'}});
`;
async function root(t: TestContext) {
  // Windows TEMP may be an 8.3 alias; Vite's HTML proxy must use the same real root as its module graph.
  const dir = await fs.realpath(await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'app-migration-')));
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 5 })); return dir;
}
// A real pnpm install and Vite build: 48-69 s on hosted Windows CI with other suites running, so 90 s left no margin.
test('explicit migration logs a diff, preserves settings and builds outside core with no core variable', { timeout: 180000 }, async t => {
  const workspace = await root(t);
  await createProject(REPO, workspace, 'example');
  const dir = path.join(workspace, 'projects/unsorted/example');
  await fs.rm(path.join(dir, 'runtime'), { recursive: true });
  await fs.rename(path.join(dir, 'app.json'), path.join(dir, 'xrb-project.json'));
  const manifest = await fs.readFile(path.join(dir, 'xrb-project.json'), 'utf8');
  await fs.writeFile(path.join(dir, 'vite.config.js'), oldConfig);
  const main = path.join(dir, 'src/main.tsx');
  const modern = await fs.readFile(main, 'utf8');
  const legacySource = modern.replaceAll('mountApp', 'mountXrbApp').replaceAll('@app/runtime/react', '@xr-build/react');
  await fs.writeFile(main, legacySource);
  const p = (await readProject(dir, 'example', 'unsorted'))!, lines: string[] = [];
  await assert.rejects(migrateApp(REPO, workspace, p, { line: line => lines.push(line) }), /src\/main.tsx:.*mountXrbApp.*contracts/);
  assert.equal(await fs.readFile(main, 'utf8'), legacySource, 'structural legacy API migration is refused, not guessed');
  assert.equal(lines.length, 0); await assert.rejects(fs.access(path.join(dir, 'app.json')));
  // The author explicitly updates structural API use sites. Binding-only SDK migration is then safe.
  await fs.writeFile(main, modern + "\nimport { createXrb } from '@xr-build/sdk'; void createXrb;\n");
  assert.equal(await fs.readFile(path.join(dir, 'xrb-project.json'), 'utf8'), manifest, 'discovery did not rewrite anything');
  await migrateApp(REPO, workspace, p, { line: line => lines.push(line) });
  assert.equal(await fs.readFile(path.join(dir, 'app.json'), 'utf8'), manifest);
  assert.equal(await needsAppMigration((await readProject(dir, 'example', 'unsorted'))!), false);
  assert.equal(await fs.readFile(path.join(dir, 'xrb-project.json'), 'utf8'), manifest, 'legacy manifest is retained, never removed behind authored readers');
  assert.ok(lines.some(line => line.includes('--- src/main.tsx') && line.includes('+import { createRuntime as createXrb')));
  assert.ok(lines.some(line => line.includes('legacy file retained')));
  assert.ok(lines.findIndex(line => line.includes('--- vite.config.js')) < lines.findIndex(line => line.startsWith('migrated ')));
  const env = { ...process.env }; delete env.XRB_CORE;
  const run = (args: string[]) => process.platform === 'win32' ? exec('cmd.exe', ['/d','/s','/c',`corepack pnpm ${args.join(' ')}`], { cwd: dir, env }) : exec('corepack', ['pnpm', ...args], { cwd: dir, env });
  await run(['install', '--ignore-scripts', '--config.package-import-method=copy']);
  await run(['run', 'build']);
  if (process.env.XRB_TEST_BROWSER) {
    await fs.appendFile(main, '\nglobalThis.__standaloneReady = !mount.app.runtime.host;\n');
    const server = spawn(process.execPath, [path.join(dir, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '0'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const stopped = new Promise<void>(resolve => server.once('exit', () => resolve()));
    let output = ''; server.stdout.on('data', bytes => { output += bytes.toString(); }); server.stderr.on('data', bytes => { output += bytes.toString(); });
    try {
      const plain = () => output.replace(/\x1b\[[0-9;]*m/g, '');
      for (let i = 0; i < 100 && !/http:\/\/127\.0\.0\.1:\d+\//.test(plain()); i++) await sleep(100);
      const url = plain().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]; assert.ok(url, output);
      await withBrowser(async browser => {
        await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: 'globalThis.__errors=[];addEventListener("error",e=>__errors.push(e.message));addEventListener("unhandledrejection",e=>__errors.push(String(e.reason)));' });
        await browser.navigate(url, 'globalThis.__standaloneReady === true');
        assert.deepEqual(await browser.evaluate('globalThis.__errors'), []);
        assert.equal(await browser.evaluate('document.querySelectorAll("canvas").length'), 1);
      });
    } finally { server.kill(); await stopped; }
  }
  for (const file of await fs.readdir(path.join(dir, 'dist'), { recursive: true })) if (/\.(js|html)$/.test(file)) assert.doesNotMatch(await fs.readFile(path.join(dir, 'dist', file), 'utf8'), /xr[ -]?build|xrb[-_]/i);
});
test('migration preserves relative file references, Vite entries and external CSS selectors', { timeout: 90000 }, async t => {
  const workspace = await root(t); await createProject(REPO, workspace, 'example');
  const dir = path.join(workspace, 'projects/unsorted/example');
  await fs.rm(path.join(dir, 'runtime'), { recursive: true });
  await fs.rename(path.join(dir, 'app.json'), path.join(dir, 'xrb-project.json'));
  await fs.rename(path.join(dir, 'src/icon.js'), path.join(dir, 'src/xrb-icon.js'));
  await fs.writeFile(path.join(dir, 'src/xrb_colors.js'), 'export const colour="red";');
  const main = path.join(dir, 'src/main.tsx');
  const source = (await fs.readFile(main, 'utf8')).replace("'./icon.js'", "'./xrb-icon.js'") + '\nimport {createXrb} from "@xr-build/sdk";void createXrb;import {colour} from "./xrb_colors.js";document.body.classList.add("xrb-card");document.body.dataset.colour=colour;\n';
  await fs.writeFile(main, source);
  const vite = oldConfig.replace("build:{target:'es2022'}", "build:{target:'es2022',rollupOptions:{input:{main:'index.html',icon:'src/xrb-icon.js'}}}");
  await fs.writeFile(path.join(dir, 'vite.config.js'), vite);
  await fs.mkdir(path.join(dir, 'styles'));
  const css = '.xrb-card { color: rgb(255, 0, 0); }'; await fs.writeFile(path.join(dir, 'styles/xrb-theme.css'), css);
  await fs.writeFile(path.join(dir, 'index.html'), (await fs.readFile(path.join(dir, 'index.html'), 'utf8')).replace('</head>', '<link rel="stylesheet" href="./styles/xrb-theme.css"></head>'));
  await migrateApp(REPO, workspace, (await readProject(dir, 'example', 'unsorted'))!, { line() {} });
  const migrated = await fs.readFile(main, 'utf8');
  assert.match(migrated, /mountApp/); assert.match(migrated, /\.\/xrb-icon\.js/); assert.match(migrated, /\.\/xrb_colors\.js/); assert.match(migrated, /classList.add\("xrb-card"\)/);
  assert.match(await fs.readFile(path.join(dir, 'vite.config.js'), 'utf8'), /src\/xrb-icon\.js/);
  assert.equal(await fs.readFile(path.join(dir, 'styles/xrb-theme.css'), 'utf8'), css);
  const env = { ...process.env }; delete env.XRB_CORE;
  const run = (args: string[]) => process.platform === 'win32' ? exec('cmd.exe', ['/d','/s','/c',`corepack pnpm ${args.join(' ')}`], { cwd: dir, env }) : exec('corepack', ['pnpm', ...args], { cwd: dir, env });
  await run(['install', '--ignore-scripts', '--config.package-import-method=copy']); await run(['run', 'build']);
  assert.ok((await fs.stat(path.join(dir, 'dist/index.html'))).size > 0);
  assert.match((await fs.readFile(path.join(dir, 'index.html'), 'utf8')), /styles\/xrb-theme\.css/);
});

test('an independent Launcher copy vendors runtime and component dependencies and builds without core', { timeout: 90000 }, async t => {
  const workspace = await root(t);
  const source = (await readProject(path.join(REPO, 'embedded/projects/core/launcher'), 'bundled:launcher', 'core'))!;
  await copyBundledProject(REPO, workspace, { ...source, origin: 'bundled', readOnly: true }, 'launcher-copy');
  const dir = path.join(workspace, 'projects/unsorted/launcher-copy');
  const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@app/runtime'], 'file:./runtime');
  assert.equal(pkg.dependencies['@app/ui-components'], 'file:./libraries/app-ui-components');
  const env = { ...process.env, COREPACK_ENABLE_PROJECT_SPEC: '1' }; delete (env as Record<string, string | undefined>).XRB_CORE;
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, packageManager: 'pnpm@9.15.9' }));
  const run = (command: string) => process.platform === 'win32' ? exec('cmd.exe', ['/d','/s','/c', `corepack pnpm ${command}`], { cwd: dir, env }) : exec('corepack', ['pnpm', ...command.split(' ')], { cwd: dir, env });
  await run('install --ignore-scripts --config.package-import-method=copy'); await run('run build');
  assert.ok((await fs.stat(path.join(dir, 'dist/index.html'))).size > 0);
});

test('only runtime module references and API tokens change, not authored string data or Vite entry labels', () => {
  const source = `import { createXrb } from '@xr-build/sdk';\nconst label='@xr-build/sdk';const filename='./xrb-icon.js';const selector='xrb-card';\n`;
  const result = neutralAppSource(source);
  assert.equal(neutralAppSource(`type T=import('@xr-build/sdk').Xrb;`), `type T=import('@app/runtime').Runtime;`);
  assert.throws(() => neutralAppSource(`const entry=require.resolve('@xr-build/sdk');`, 'resolve.js'), /resolve.js:1:.*Dynamic\/CommonJS/);
  assert.match(result, /import \{ createRuntime as createXrb \} from '@app\/runtime'/);
  assert.match(result, /label='@xr-build\/sdk'/); assert.match(result, /filename='\.\/xrb-icon\.js'/); assert.match(result, /selector='xrb-card'/);
  const config = neutralViteConfig(oldConfig.replace("build:{target:'es2022'}", "build:{target:'es2022',rollupOptions:{input:{xrb:'src/xrb-icon.js'}}}"));
  assert.match(config, /input:\{xrb:'src\/xrb-icon\.js'\}/);
  assert.equal(neutralAppSource('const xrb=1;const runtime=2;'), 'const xrb=1;const runtime=2;');
});

test('unsupported inline runtime source refuses the entire migration before any app write', async t => {
  const workspace = await root(t); await createProject(REPO, workspace, 'example');
  const dir = path.join(workspace, 'projects/unsorted/example');
  await fs.rm(path.join(dir, 'runtime'), { recursive: true });
  await fs.rename(path.join(dir, 'app.json'), path.join(dir, 'xrb-project.json'));
  const html = '<script type="module">import {createXrb} from "@xr-build/sdk";</script>';
  await fs.writeFile(path.join(dir, 'index.html'), html);
  const before = await fs.readFile(path.join(dir, 'package.json'), 'utf8');
  await assert.rejects(migrateApp(REPO, workspace, (await readProject(dir, 'example', 'unsorted'))!, { line() {} }), /index.html:1:.*unresolved reference @xr-build\/sdk/);
  assert.equal(await fs.readFile(path.join(dir, 'index.html'), 'utf8'), html);
  assert.equal(await fs.readFile(path.join(dir, 'package.json'), 'utf8'), before);
  await assert.rejects(fs.access(path.join(dir, 'app.json'))); await assert.rejects(fs.access(path.join(dir, 'runtime')));
});

test('managed runtime bytes and membership cannot silently drift from the selected core package', async t => {
  const workspace = await root(t), destination = path.join(workspace, '.app-runtime');
  await copyAppRuntime(REPO, workspace, destination); await assertAppRuntime(REPO, destination);
  await fs.appendFile(path.join(destination, 'src/index.ts'), '\n// foreign edit\n');
  await assert.rejects(assertAppRuntime(REPO, destination), /runtime is missing or changed/);
});

test('unsupported Vite aliases and linked source refuse migration without rewriting source', async t => {
  assert.throws(() => neutralViteConfig(oldConfig.replace("'@xr-build/react':sdk('react')", "'my-custom-alias':sdk('react')")), /Custom Vite aliases/);
  const workspace = await root(t); await createProject(REPO, workspace, 'example');
  const dir = path.join(workspace, 'projects/unsorted/example');
  await fs.writeFile(path.join(dir, 'vite.config.js'), oldConfig);
  assert.equal(await needsAppMigration((await readProject(dir, 'example', 'unsorted'))!), true, 'a neutral filename alone does not hide legacy aliases');
  await fs.rm(path.join(dir, 'runtime'), { recursive: true });
  await fs.rename(path.join(dir, 'app.json'), path.join(dir, 'xrb-project.json'));
  const before = await fs.readFile(path.join(dir, 'package.json'), 'utf8');
  await fs.link(path.join(dir, 'src/main.tsx'), path.join(dir, 'linked.tsx'));
  await assert.rejects(migrateApp(REPO, workspace, (await readProject(dir, 'example', 'unsorted'))!, { line() {} }), /linked source/);
  assert.equal(await fs.readFile(path.join(dir, 'package.json'), 'utf8'), before);
  await assert.rejects(fs.access(path.join(dir, 'app.json')));
});
