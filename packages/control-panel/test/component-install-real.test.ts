import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { setupEmbeddedServices } from '../src/service-artifacts.ts';
import { componentPackages } from '../src/embedded-inputs.ts';
import { embeddedWorkspacePlan } from '../src/embedded-workspace.ts';

/**
 * A component rebuild from a complete store installs only the plugin packages and what they depend on. That holds only
 * if no plugin code needs a package that only an app brings in. This test prepares the real core's embedded workspace
 * twice in `units` scope (the first install fills the store, from the network; the second is narrowed), then resolves
 * every declared dependency of every installed plugin package and imports every bundled plugin service module from the
 * narrowed generation.
 */
const EXPECTED_MODULES = ['plugins/debug/debug-tools.mjs', 'plugins/hand-recorder/input-reader.mjs', 'plugins/hand-recorder/server.mjs', 'plugins/input-hands/calibration-tools.mjs', 'plugins/input-hands/hands-tools.mjs', 'plugins/input-hands/native-rebuild.mjs', 'plugins/platform-headset/packager/src/packager.mjs', 'plugins/publisher-azure/src/service.mjs', 'plugins/publisher-webxr/src/local-service.mjs', 'plugins/publisher-webxr/src/production-service.mjs'];
const withinGeneration = (runtime: string, file: string) => !path.relative(path.dirname(runtime), file).startsWith('..');
const scopeEnv =(scope: string) => { const previous = process.env.XRB_REBUILD_SCOPE; process.env.XRB_REBUILD_SCOPE = scope; return () => { if (previous === undefined) delete process.env.XRB_REBUILD_SCOPE; else process.env.XRB_REBUILD_SCOPE = previous; }; };

/** The service modules a bundled plugin declares: `exports` of xrb-plugin.json, and a package's publishers and packager. */
async function serviceModules(runtime: string): Promise<string[]> {
  const modules: string[] = [], plugins = path.join(runtime, 'plugins');
  const json = async (file: string) => JSON.parse(await fs.readFile(file, 'utf8').catch(() => 'null'));
  const visit = async (dir: string, depth: number) => {
    const manifest = await json(path.join(dir, 'xrb-plugin.json'));
    for (const value of Object.values(manifest?.exports ?? {})) if (typeof value === 'string') modules.push(path.join(dir, value));
    const pkg = await json(path.join(dir, 'package.json')), xr = pkg?.xrBuild ?? {};
    for (const entry of [xr.publisher, xr.packager, ...(Array.isArray(xr.publishers) ? xr.publishers : [])]) {
      const file = typeof entry === 'string' ? entry : entry?.module;
      if (typeof file === 'string') modules.push(path.join(dir, file));
    }
    if (depth < 2) for (const child of await fs.readdir(dir, { withFileTypes: true })) if (child.isDirectory() && !['node_modules', 'src', 'test', 'dist'].includes(child.name)) await visit(path.join(dir, child.name), depth + 1);
  };
  for (const plugin of await fs.readdir(plugins, { withFileTypes: true })) if (plugin.isDirectory()) await visit(path.join(plugins, plugin.name), 0);
  return modules;
}

test('every bundled plugin service module imports from a narrowed component generation of the real core', { timeout: 600_000 }, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'component-real-')), core = path.join(root, 'core'), user = path.join(root, 'user');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'embedded', 'packages', 'tools/fetch-deps/deps.lock.json', 'package.json', 'pnpm-lock.yaml'], { cwd: REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const relative of files) {
    const from = path.join(REPO, relative), to = path.join(core, relative);
    if (!(await fs.stat(from).catch(() => null))?.isFile()) continue;
    await fs.mkdir(path.dirname(to), { recursive: true }); await fs.copyFile(from, to);
  }
  await fs.mkdir(path.join(user, 'projects'), { recursive: true });
  const lines: string[] = [], commands: string[] = [];
  const ctx: JobContext = { line: text => { lines.push(text); }, async run(cmd, args, options) {
    commands.push(args.join(' '));
    const code = await runProcess(cmd, args, text => lines.push(text), options);
    if (code !== 0) throw new Error(`exit code ${code}\n${lines.slice(-30).join('\n')}`);
  } };
  const restore = scopeEnv('units');
  try {
    await setupEmbeddedServices(core, user, ctx);
    assert.ok(!commands.some(command => command.includes('--filter=')), 'the first install fills the store with everything');
    await fs.appendFile(path.join(core, 'embedded/plugins/publisher-webxr/src/local-service.mjs'), '\n// changed\n');
    lines.length = 0; commands.length = 0;
    const { runtime } = await setupEmbeddedServices(core, user, ctx);
    const plan = await embeddedWorkspacePlan(core), installed = componentPackages(plan.packages);
    assert.ok(commands.some(command => command.includes('--offline') && installed.every(pkg => command.includes(`--filter=${pkg.name}...`))), commands.join('\n'));
    assert.ok(lines.some(line => line.startsWith('Installing only ')), lines.join('\n'));
    for (const app of plan.packages.filter(pkg => pkg.relative.startsWith('projects/')))
      await assert.rejects(fs.access(path.join(runtime, app.relative, 'node_modules')), `${app.name} has no dependencies installed`);

    // Every declared dependency of every installed plugin package resolves from its package folder.
    for (const pkg of installed) {
      const manifest = JSON.parse(await fs.readFile(path.join(runtime, pkg.relative, 'package.json'), 'utf8'));
      for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies })) {
        const real = await fs.realpath(path.join(runtime, pkg.relative, 'node_modules', name, 'package.json')).catch(() => { throw new Error(`${pkg.name}: ${name} is not installed in the narrowed generation`); });
        assert.ok(withinGeneration(await fs.realpath(runtime), real), `${pkg.name}: ${name} resolves inside the generation`);
      }
    }
    const modules = await serviceModules(runtime);
    // The bundled plugins' declared service modules today; a plugin that adds or drops one updates this list.
    assert.deepEqual(modules.map(file => path.relative(runtime, file).split(path.sep).join('/')).sort(), EXPECTED_MODULES);
    for (const file of modules) await assert.doesNotReject(import(pathToFileURL(file).href), file);
  } finally { restore(); }
});
