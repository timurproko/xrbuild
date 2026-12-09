import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { buildInventory } from '../src/embedded-inputs.ts';
import { embeddedServiceReadiness, embeddedServiceRuntime, setupEmbeddedServices } from '../src/service-artifacts.ts';
import { rebuildBundledProject, resolveProjectOutput } from '../src/project-build.ts';

/**
 * Results prepared for the changed part equal a build from zero (design D6). For each benchmark case the same core is
 * prepared twice: by the per-package path (`units`: rebuild what is stale after the change) and from zero in a new
 * workspace with one fingerprint (`whole`). The plugin folders of the service runtime and every app's output must hold
 * the same files with the same content. Package builds here are deterministic: each writes its own source and its
 * dependencies' output.
 */
async function inScope<T>(scope: 'units' | 'whole', work: () => Promise<T>): Promise<T> {
  const previous = process.env.XRB_REBUILD_SCOPE;
  process.env.XRB_REBUILD_SCOPE = scope;
  try { return await work(); } finally { if (previous === undefined) delete process.env.XRB_REBUILD_SCOPE; else process.env.XRB_REBUILD_SCOPE = previous; }
}

const PACKAGES = [
  ['plugins/lib', '@fixture/lib', []],
  ['plugins/publisher', '@fixture/publisher', ['@fixture/lib']],
  ['projects/core/ui', '@fixture/ui', []],
  ['projects/core/demo', '@fixture/demo', ['@fixture/ui']],
  ['projects/core/other', '@fixture/other', []],
] as const;
const APPS = ['bundled:demo', 'bundled:other'];
const PLUGINS = ['plugins/lib', 'plugins/publisher'];

async function writeCore(core: string) {
  const write = async (relative: string, value: unknown) => { const file = path.join(core, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write('embedded/package.json', { name: 'equivalence-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write('embedded/pnpm-workspace.yaml', "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await write('embedded/README.md', '# Fixture\n');
  for (const [relative, name, dependencies] of PACKAGES) {
    await write(`embedded/${relative}/package.json`, { name, version: '1.0.0', private: true, type: 'module', exports: './dist/index.mjs', dependencies: Object.fromEntries(dependencies.map(dependency => [dependency, 'workspace:*'])), scripts: { build: 'node build.mjs' } });
    await write(`embedded/${relative}/build.mjs`, `import fs from 'node:fs/promises';
let text = await fs.readFile('src/main.mjs', 'utf8');
for (const name of ${JSON.stringify(dependencies)}) text += (await import(name)).text;
await fs.mkdir('dist', { recursive: true });
await fs.writeFile('dist/index.mjs', 'export const text = ' + JSON.stringify(text) + ';');
await fs.writeFile('dist/index.html', '<html><head></head><body>' + text.replace(/[<>&]/g, '') + '</body></html>');`);
    await write(`embedded/${relative}/src/main.mjs`, `${name}\n`);
    if (['projects/core/demo', 'projects/core/other'].includes(relative)) await write(`embedded/${relative}/xrb-project.json`, { name: path.basename(relative), kind: 'app', target: 'webxr', entry: 'dist', scripts: { build: 'build' } });
  }
  const link = (from: string, to: string) => `      '${to}':\n        specifier: workspace:*\n        version: link:${path.posix.relative(from, PACKAGES.find(item => item[1] === to)![0])}\n`;
  await write('embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n"
    + PACKAGES.map(([relative, , dependencies]) => dependencies.length ? `  ${relative}:\n    dependencies:\n${dependencies.map(dependency => link(relative, dependency)).join('')}` : `  ${relative}: {}\n`).join(''));
}

/** Files and content of a folder, without installed dependencies (links into the generation's package store). */
async function contentInventory(root: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const visit = async (dir: string, relative: string) => {
    for (const entry of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : 1)) {
      if (entry.name === 'node_modules') continue;
      const next = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { result[next] = 'directory'; await visit(path.join(dir, entry.name), next); }
      else result[next] = createHash('sha256').update(await fs.readFile(path.join(dir, entry.name))).digest('hex');
    }
  };
  await visit(root, ''); return result;
}

async function results(core: string, user: string) {
  const runtime = (await embeddedServiceRuntime(core, user)).root!, plugins: Record<string, Record<string, string>> = {}, apps: Record<string, string> = {};
  for (const plugin of PLUGINS) plugins[plugin] = await contentInventory(path.join(runtime, plugin));
  for (const key of APPS) {
    const output = await resolveProjectOutput(core, user, (await discoverProjectCatalog(core, user)).projects.find(item => item.key === key)!.project);
    assert.equal(output.problem, null, key);
    apps[key] = JSON.stringify((await buildInventory(output.entry!)).hashes);
  }
  return { plugins, apps };
}

test('per-package rebuilds give the same plugin components and app outputs as a build from zero', { timeout: 600000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'rebuild-equivalence-')), core = path.join(root, 'core'), user = path.join(root, 'units');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await writeCore(core); await fs.mkdir(user);
  const lines: string[] = [], ctx: JobContext = { line(line) { lines.push(line); }, async run(command, args, options) {
    const code = await runProcess(command, args, line => lines.push(line), options); assert.equal(code, 0, lines.join('\n'));
  } };
  const project = async (key: string) => (await discoverProjectCatalog(core, user)).projects.find(item => item.key === key)!.project;
  /** What Rebuild and then Run or Build of each app do: prepare what is stale; returns what was prepared. */
  const rebuild = async (workspace: string) => {
    const prepared: string[] = [];
    if ((await embeddedServiceReadiness(core, workspace)).needsBuild || !(await embeddedServiceReadiness(core, workspace)).installed) { await setupEmbeddedServices(core, workspace, ctx); prepared.push('components'); }
    for (const key of APPS) {
      const p = (await discoverProjectCatalog(core, workspace)).projects.find(item => item.key === key)!.project;
      if ((await resolveProjectOutput(core, workspace, p)).problem) { await rebuildBundledProject(core, workspace, p, ctx); prepared.push(key); }
    }
    return prepared;
  };
  await inScope('units', async () => { await setupEmbeddedServices(core, user, ctx); for (const key of APPS) await rebuildBundledProject(core, user, await project(key), ctx); });
  const cases: Array<[string, string, string[]]> = [
    ['plugin file changed', 'plugins/lib/src/main.mjs', ['components']],
    ['app file changed', 'projects/core/other/src/main.mjs', ['bundled:other']],
    ['dependency of an app changed', 'projects/core/ui/src/main.mjs', ['bundled:demo']],
    ['shared file changed', 'README.md', ['components', 'bundled:demo', 'bundled:other']],
  ];
  for (const [name, file, expected] of cases) {
    await fs.appendFile(path.join(core, 'embedded', file), `${name}\n`);
    const incremental = await inScope('units', async () => { assert.deepEqual(await rebuild(user), expected, name); return results(core, user); });
    const zero = path.join(root, `whole-${cases.findIndex(item => item[0] === name)}`); await fs.mkdir(zero);
    const fromZero = await inScope('whole', async () => { await rebuild(zero); return results(core, zero); });
    assert.deepEqual(incremental, fromZero, name);
    assert.ok(Object.values(incremental.plugins).every(files => Object.keys(files).includes('dist/index.mjs')), 'plugin packages are built');
    t.diagnostic(`${name}: prepared ${expected.join(', ')}; results equal a build from zero`);
  }
});
