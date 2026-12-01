import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import childProcess from 'node:child_process';
import { test, type TestContext } from 'node:test';
import { handCorrectionDeclaration, handCorrectionSettings } from '../src/hand-correction-contract.ts';
import { checkCorrectionModuleClosure, discoverHandCorrectionPlugins } from '../src/hand-correction-plugins.ts';
import { pluginMeta } from '../src/plugin-manager.ts';

const declaration = () => ({ version: 1, id: 'anatomy', label: 'Skeleton correction', module: 'dist/correction.js', settingsVersion: 1,
  settings: [{ key: 'strength', label: 'Strength', type: 'number', default: .5, min: 0, max: 1 },
    { key: 'enabled', label: 'Enabled', type: 'boolean', default: true },
    { key: 'mode', label: 'Mode', type: 'select', default: 'normal', options: [{ value: 'normal', label: 'Normal' }] }] });
async function fixture(t: TestContext) {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'hand-correction-')), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace);
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  async function install(origin = 'user', extra = {}) {
    const base = path.join(root, origin, 'plugins/example'); await fs.mkdir(path.join(base, 'dist'), { recursive: true });
    await fs.writeFile(path.join(base, 'dist/correction.js'), `export { create } from './helper.js'; throw new Error('Discovery evaluated correction');`);
    await fs.writeFile(path.join(base, 'dist/helper.js'), `export function create() { throw new Error('Discovery called correction'); }`);
    await fs.writeFile(path.join(base, 'xrb-plugin.json'), JSON.stringify({ title: 'Example correction', type: 'plugin', version: '1.0.0', handCorrection: declaration(), ...extra }));
    return base;
  }
  return { root, core, workspace, install };
}

test('correction metadata shares bounded settings, but not mesh execution fields', () => {
  const parsed = handCorrectionDeclaration(declaration());
  assert.equal(parsed.filteringPolicy, 'owns-smoothing');
  assert.equal(handCorrectionDeclaration({ ...declaration(), filteringPolicy: 'pre-filter' }).filteringPolicy, 'pre-filter');
  assert.throws(() => handCorrectionDeclaration({ ...declaration(), filteringPolicy: 'automatic' }), /handCorrection/);
  assert.deepEqual(handCorrectionSettings(parsed, {}), { strength: .5, enabled: true, mode: 'normal' });
  assert.deepEqual(handCorrectionSettings(parsed, { strength: 1, enabled: false }), { strength: 1, enabled: false, mode: 'normal' });
  for (const patch of [
    { version: 2 }, { id: '../escape' }, { module: 'C:/foreign.js' }, { module: '../foreign.js' }, { module: '/foreign.js' },
    { module: 'dist\\foreign.js' }, { module: 'module.ts' }, { module: 'module.node' }, { module: 'https://example.test/a.js' },
    { program: 'worker.exe' }, { args: [] }, { order: 0 }, { supportsBypass: true }, { runtime: {} }, { capabilities: [] }, { settingsVersion: 0 },
    { settings: Array(9).fill(declaration().settings[0]) }, { settings: [declaration().settings[0], declaration().settings[0]] },
    { settings: [{ key: 'path', label: 'Path', type: 'text', default: 'x' }] },
    { settings: [{ key: 'constructor', label: 'Bad', type: 'boolean', default: true }] },
    { settings: [{ ...declaration().settings[0], default: 2 }] }, { settings: [{ ...declaration().settings[0], max: Infinity }] },
    { settings: [{ ...declaration().settings[1], default: 'true' }] }, { settings: [{ ...declaration().settings[2], default: 'other' }] },
  ]) assert.throws(() => handCorrectionDeclaration({ ...declaration(), ...patch }), /handCorrection/);
  for (const values of [{ strength: NaN }, { strength: -1 }, { enabled: 1 }, { unknown: true }, { mode: 'x'.repeat(2049) }])
    assert.throws(() => handCorrectionSettings(parsed, values), /handCorrection/);
});

test('discovery is passive, deterministic and source-contained with no profile/build writes', async t => {
  const f = await fixture(t); await f.install();
  t.mock.method(globalThis, 'fetch', () => { throw new Error('discovery downloaded'); });
  for (const method of ['spawn', 'execFile', 'execFileSync', 'fork'] as const)
    t.mock.method(childProcess, method, () => { throw new Error('discovery started a process'); });
  const registry = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.deepEqual(registry.problems, []);
  assert.equal(registry.plugins.length, 1);
  assert.equal(registry.plugins[0].owner, 'workspace:example');
  assert.equal(registry.plugins[0].available, true);
  assert.match(registry.plugins[0].reason, /Not started/);
  assert.deepEqual(registry.plugins[0].closure!.files.map(f => f.file), ['dist/correction.js', 'dist/helper.js']);
  assert.equal((await discoverHandCorrectionPlugins(f.core, f.workspace)).revision, registry.revision);
  assert.deepEqual(await fs.readdir(f.workspace), ['plugins']);
  assert.equal((await pluginMeta(f.workspace, 'example')).handMesh, undefined);
});

test('owner conflicts, disabled selection and missing modules never borrow another plugin', async t => {
  const f = await fixture(t); const base = await f.install(); await f.install('core/embedded');
  const ambiguous = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.equal(ambiguous.plugins.length, 2); assert.ok(ambiguous.plugins.every(p => !p.available && p.closure === null));
  await fs.writeFile(path.join(f.workspace, 'xrb-plugins.json'), JSON.stringify({ origins: { example: 'workspace' }, disabled: ['workspace:example'] }));
  const disabled = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.ok(disabled.plugins.every(p => !p.available)); assert.match(disabled.plugins.find(p => p.owner === 'workspace:example')!.reason, /disabled/);
  await fs.writeFile(path.join(f.workspace, 'xrb-plugins.json'), JSON.stringify({ origins: { example: 'workspace' } }));
  assert.deepEqual((await discoverHandCorrectionPlugins(f.core, f.workspace)).plugins.filter(p => p.available).map(p => p.owner), ['workspace:example']);
  await fs.unlink(path.join(base, declaration().module));
  const missing = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.ok(missing.plugins.every(p => !p.available)); assert.match(missing.plugins.find(p => p.owner === 'workspace:example')!.reason, /missing/);
});

test('closure rejects ambient/remote/traversing/dynamic imports, reexports and malformed source', async t => {
  const f = await fixture(t), base = await f.install(), entry = path.join(base, declaration().module);
  for (const code of [
    `import 'node:fs';`, `import 'package-name';`, `import 'https://example.test/module.js';`, `import '../escape.js';`,
    `export * from '/foreign.js';`, `export { x } from './missing.js';`, `export * from './helper.js?url';`,
    `const module = import('./helper.js');`, `const module = require('./helper.js');`, `export function broken( {`,
    `import module = require('node:fs');`, `const value: number = 1;`, `export interface Typed {}`,
  ]) {
    await fs.writeFile(entry, code);
    await assert.rejects(checkCorrectionModuleClosure(base, declaration().module));
    assert.equal((await discoverHandCorrectionPlugins(f.core, f.workspace)).plugins[0].available, false);
  }
  await fs.writeFile(entry, `// import 'node:fs' is just a comment\nconst text = "import('../not-code.js')"; export { create } from './helper.js';`);
  assert.equal((await checkCorrectionModuleClosure(base, declaration().module)).files.length, 2);
});

test('ES-module early errors reject entries and dependencies before publishing availability', async t => {
  const f = await fixture(t), base = await f.install();
  const entry = path.join(base, declaration().module), helper = path.join(base, 'dist/helper.js');
  const invalid = [
    'const x = 1; const x = 2;', // Duplicate lexical binding.
    'return 1;', // Not a script/function body, even without import/export syntax.
    'with ({}) {}', 'const x = 010;', // Modules are always strict.
    'break;', 'continue;', 'function f(a, a) {}',
    'const eval = 1;', 'var arguments;',
    'export { missing };', 'var x; let x;',
    'class A { constructor() {} constructor() {} }',
    'const x = /(/;', 'const x = /a/gg;',
    'export const x = 1; export { x };',
  ];
  for (const location of ['entry', 'dependency']) {
    for (const code of invalid) {
      await fs.writeFile(entry, location === 'entry' ? code : "export { create } from './helper.js';");
      await fs.writeFile(helper, location === 'dependency' ? `export function create() {} ${code}` : 'export function create() {}');
      await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /module syntax/, `${location}: ${code}`);
      const plugin = (await discoverHandCorrectionPlugins(f.core, f.workspace)).plugins[0];
      assert.equal(plugin.available, false, `${location}: ${code}`);
      assert.equal(plugin.closure, null, 'Invalid syntax must not publish a checked content hash');
    }
  }
});

test('valid module-only syntax and evaluation-time throws remain passive during discovery', async t => {
  const f = await fixture(t), base = await f.install();
  await fs.writeFile(path.join(base, declaration().module), `
    export { create } from './helper.js';
    const moduleUrl = import.meta.url;
    await Promise.reject(new Error('Discovery evaluated top-level await'));
    throw new Error('Discovery evaluated a valid module');
  `);
  const registry = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.deepEqual(registry.problems, []);
  assert.equal(registry.plugins[0].available, true);
  assert.equal(registry.plugins[0].closure!.files.length, 2);
  assert.deepEqual(await fs.readdir(f.workspace), ['plugins']);
});

test('closure handles cycles, hashes all dependencies and refuses changes and linked files', async t => {
  const f = await fixture(t), base = await f.install(), helper = path.join(base, 'dist/helper.js');
  await fs.writeFile(helper, `import './correction.js'; export function create() {}`);
  const first = await checkCorrectionModuleClosure(base, declaration().module);
  const revision = (await discoverHandCorrectionPlugins(f.core, f.workspace)).revision;
  await fs.writeFile(helper, `export function create() { return 'changed'; }`);
  assert.notEqual((await discoverHandCorrectionPlugins(f.core, f.workspace)).revision, revision);
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module, first.sha256), /changed/);
  await fs.unlink(helper); const foreign = path.join(f.root, 'foreign.js'); await fs.writeFile(foreign, 'export const create = 1;');
  await fs.link(foreign, helper);
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /unlinked/);
  await fs.unlink(helper);
  // Directory junctions work without Windows symlink privileges.
  await fs.rename(path.join(base, 'dist'), path.join(base, 'old-dist'));
  await fs.symlink(path.join(base, 'old-dist'), path.join(base, 'dist'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /link|junction/);
  await assert.rejects(checkCorrectionModuleClosure(path.join(base, 'dist'), 'correction.js'), /plain directory/);
});

test('closure and metadata bounds fail closed without hiding malformed plugin owners', async t => {
  const f = await fixture(t), base = await f.install();
  await fs.writeFile(path.join(base, declaration().module), ' '.repeat(1024 * 1024 + 1));
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /oversized/);
  await fs.writeFile(path.join(base, declaration().module), Array.from({ length: 64 }, (_, i) => `import './part-${i}.js';`).join('\n'));
  for (let i = 0; i < 64; i++) await fs.writeFile(path.join(base, `dist/part-${i}.js`), 'export const value = 1;');
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /too many/);
  await fs.writeFile(path.join(base, declaration().module), Array.from({ length: 5 }, (_, i) => `import './part-${i}.js';`).join('\n'));
  for (let i = 0; i < 5; i++) await fs.writeFile(path.join(base, `dist/part-${i}.js`), ' '.repeat(900000));
  await assert.rejects(checkCorrectionModuleClosure(base, declaration().module), /oversized/);
  await fs.writeFile(path.join(base, 'xrb-plugin.json'), JSON.stringify({ title: 'Invalid correction', type: 'plugin', version: '1.0.0', handCorrection: { ...declaration(), order: 1 } }));
  const bad = await discoverHandCorrectionPlugins(f.core, f.workspace);
  assert.equal(bad.plugins.length, 0); assert.match(bad.problems.join(' '), /handCorrection/);
});
