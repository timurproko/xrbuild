import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { neutralAppSource, neutralViteConfig, migrateApp } from '../src/app-migration.ts';
import { createProject } from '../src/workspace.ts';
import { readProject } from '../src/projects.ts';

async function fixture(t: TestContext) {
  const scratch = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'conservative-migration-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }));
  await createProject(REPO, workspace, 'example');
  const dir = path.join(workspace, 'projects/unsorted/example');
  await fs.rm(path.join(dir, 'runtime'), { recursive: true });
  await fs.rename(path.join(dir, 'app.json'), path.join(dir, 'xrb-project.json'));
  const project = (await readProject(dir, 'example', 'unsorted'))!;
  return { dir, migrate: (line: (line: string) => void = () => {}) => migrateApp(REPO, workspace, project, { line }) };
}
async function snapshot(dir: string) {
  const result: Record<string, string> = {};
  for (const file of await fs.readdir(dir, { recursive: true })) if ((await fs.stat(path.join(dir, file))).isFile()) result[file.replaceAll('\\', '/')] = (await fs.readFile(path.join(dir, file))).toString('base64');
  return result;
}

test('review repro: authored JSON properties are byte-for-byte unchanged and still execute', () => {
  const source = `const state = JSON.parse('{"xrb":{"enabled":true}}'); return state.xrb.enabled;`;
  assert.equal(neutralAppSource(source), source);
  assert.equal(new Function(neutralAppSource(source))(), true);
});

test('only imported export names change; aliases, shadowing, shorthand and quoted/computed author properties do not', () => {
  const declaration = `import {createXrb as build, XrbOptions} from '@xr-build/sdk';\n`;
  const body = `const state=JSON.parse('{"xrb":{"enabled":true},"createXrb":3}');const key='xrb';const xrb=7;const own={xrb,createXrb:4};function shadow(build){return build.xrb.enabled;}return [state.xrb.enabled,state['xrb'].enabled,state[key].enabled,state.createXrb,own.xrb,own['createXrb'],shadow(state)];`;
  const result = neutralAppSource(declaration + body);
  assert.equal(result, `import {createRuntime as build, RuntimeOptions as XrbOptions} from '@app/runtime';\n` + body);
  assert.deepEqual(new Function(body)(), new Function(result.slice(result.indexOf('\n') + 1))());
  assert.equal(neutralAppSource(`export {createXrb as factory} from '@xr-build/sdk';`), `export {createRuntime as factory} from '@app/runtime';`);
});

test('persisted JSON and dotted/quoted/computed readers survive real migration without schema rewriting', async t => {
  const f = await fixture(t), json = '{"xrb":{"enabled":true},"createXrb":9}\n';
  const source = `import fs from 'node:fs';const state=JSON.parse(fs.readFileSync(new URL('./state.json',import.meta.url),'utf8'));const key='xrb';export const value=[state.xrb.enabled,state['xrb'].enabled,state[key].enabled,state.createXrb];export function save(){state.xrb.enabled=false;fs.writeFileSync(new URL('./state.json',import.meta.url),JSON.stringify(state));}`;
  await fs.writeFile(path.join(f.dir, 'state.json'), json);
  await fs.writeFile(path.join(f.dir, 'reader.mjs'), source);
  await fs.writeFile(path.join(f.dir, 'src/runtime-binding.ts'), `import {createXrb} from '@xr-build/sdk';export const factory=createXrb;`);
  const url = pathToFileURL(path.join(f.dir, 'reader.mjs')).href;
  const before = (await import(url + '?before')).value;
  await f.migrate();
  const migrated = await import(url + '?after');
  assert.deepEqual(migrated.value, before);
  assert.equal(await fs.readFile(path.join(f.dir, 'reader.mjs'), 'utf8'), source);
  assert.equal(await fs.readFile(path.join(f.dir, 'state.json'), 'utf8'), json);
  assert.equal(await fs.readFile(path.join(f.dir, 'src/runtime-binding.ts'), 'utf8'), `import {createRuntime as createXrb} from '@app/runtime';export const factory=createXrb;`);
  migrated.save();
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.dir, 'state.json'), 'utf8')), { xrb: { enabled: false }, createXrb: 9 }, 'subsequent saves retain the persisted schema');
});

test('review repro: nested Vite manifest reads still load because migration never removes the legacy file', async t => {
  const f = await fixture(t);
  const config = `import fs from 'node:fs';\nimport path from 'node:path';\nconst manifest=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'xrb-project.json'),'utf8'));\nexport default {base:'./',define:{__NAME__:JSON.stringify(manifest.name)}};\n`;
  const manifest = await fs.readFile(path.join(f.dir, 'xrb-project.json'), 'utf8');
  await fs.writeFile(path.join(f.dir, 'vite.config.js'), config);
  const url = pathToFileURL(path.join(f.dir, 'vite.config.js')).href;
  const before = (await import(url + '?before')).default;
  const lines: string[] = []; await f.migrate(line => lines.push(line));
  assert.deepEqual((await import(url + '?after')).default, before);
  assert.equal(await fs.readFile(path.join(f.dir, 'vite.config.js'), 'utf8'), config);
  assert.equal(await fs.readFile(path.join(f.dir, 'xrb-project.json'), 'utf8'), manifest);
  assert.equal(await fs.readFile(path.join(f.dir, 'app.json'), 'utf8'), manifest);
  assert.ok(lines.some(line => /copy xrb-project.json -> app.json.*legacy file retained/.test(line)));
  assert.ok(!lines.some(line => line.startsWith('rename ')));
  const after = await snapshot(f.dir);
  await assert.rejects(f.migrate(), /app.json already exists/);
  assert.deepEqual(await snapshot(f.dir), after, 'a stale retry cannot overwrite either manifest');
});

test('ambiguous runtime APIs, namespaces, dynamic loaders and globals refuse with precise locations', () => {
  for (const source of [
    `import {mountXrbApp} from '@xr-build/react';`,
    `import * as sdk from '@xr-build/sdk';sdk['createXrb']();`,
    `import sdk from '@xr-build/sdk';sdk.createXrb();`,
    `export * from '@xr-build/sdk';`,
    `const sdk=await import('@xr-build/sdk');sdk['createXrb']();`,
    `const sdk=require('@xr-build/sdk');sdk.createXrb();`,
    `const name='@xr-build/'+'sdk';const sdk=require(name);`,
    `const name='@xr-build/'+'sdk';const sdk=await import(name);`,
    `import {madeUpExport} from '@xr-build/sdk';`,
    `import '@xr-build/sdk';`,
    `globalThis['__XRB_HOST__'];`,
  ]) assert.throws(() => neutralAppSource(source, 'source.ts'), /source.ts:1:\d+:/);
});

test('Vite keeps unrelated author core data and refuses remaining references to removed helper bindings', () => {
  const own = `const core={sdk:{enabled:true}};\nif (!core) throw new Error('data');\nexport default {define:{flag:core.sdk.enabled}};`;
  assert.equal(neutralViteConfig(own), own);
  const config = `import path from 'node:path';\nconst core = process.env.XRB_CORE;\nconst sdk = (pkg) => path.join(core, 'packages', pkg, 'src', 'index.ts');\nexport default {resolve:{alias:{'@xr-build/sdk':sdk('sdk')}}};\nconsole.log(sdk('sdk'));\n`;
  assert.throws(() => neutralViteConfig(config, 'vite.config.js'), /vite.config.js:\d+:\d+: unresolved reference sdk/);
  assert.throws(() => neutralViteConfig(config.replace("'node:path'", "'./authored-path.js'")), /no files were changed/);
  assert.throws(() => neutralViteConfig(`const process={env:{XRB_CORE:'author data'}};\n` + config), /no files were changed/);
  assert.throws(() => neutralViteConfig(config.replace('export default {resolve:', 'const metadata={resolve:').replace("console.log(sdk('sdk'));", 'export default {define:{__META__:JSON.stringify(metadata)}};')), /no files were changed/);
  assert.throws(() => neutralViteConfig(config.replace("path.join(core, 'packages', pkg, 'src', 'index.ts')", "(console.log(pkg), path.join(core, 'packages', pkg, 'src', 'index.ts'))")), /unresolved reference core/);
});

test('preflight lists remaining references across source, unsupported languages and lockfiles; refusal leaves every byte untouched', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.dir, 'src/ambiguous.ts'), `import {useXrbFrame} from '@xr-build/react';`);
  await fs.writeFile(path.join(f.dir, 'widget.vue'), '<template/>\n<script>import "@xr-build/sdk";</script>\n');
  await fs.writeFile(path.join(f.dir, 'pnpm-lock.yaml'), 'dependencies:\n  "@xr-build/ui-kit": old\n');
  await fs.writeFile(path.join(f.dir, 'index.html'), '<html>\n<script>globalThis.__XRB_HOST__={};</script></html>');
  const before = await snapshot(f.dir), lines: string[] = [];
  await assert.rejects(f.migrate(line => lines.push(line)), error => {
    const message = (error as Error).message;
    assert.match(message, /src\/ambiguous.ts:1:\d+:.*useXrbFrame/);
    assert.match(message, /widget.vue:2:\d+:.*@xr-build\/sdk/);
    assert.match(message, /pnpm-lock.yaml:2:\d+:.*@xr-build\/ui-kit/);
    assert.match(message, /index.html:2:\d+:.*__XRB_HOST__/);
    return true;
  });
  assert.deepEqual(await snapshot(f.dir), before);
  assert.deepEqual(lines, [], 'no successful/planned diff is reported for a refused operation');
});

test('nested authored runtime directories are inspected rather than mistaken for the managed root dependency', async t => {
  const f = await fixture(t), nested = path.join(f.dir, 'src/runtime');
  await fs.mkdir(nested);
  await fs.writeFile(path.join(nested, 'binding.ts'), `import {createXrb} from '@xr-build/sdk';export const factory=createXrb;`);
  await f.migrate();
  assert.equal(await fs.readFile(path.join(nested, 'binding.ts'), 'utf8'), `import {createRuntime as createXrb} from '@app/runtime';export const factory=createXrb;`);
});

test('generated files are scanned for remaining dependencies but are never silently rewritten', async t => {
  const f = await fixture(t); await fs.mkdir(path.join(f.dir, 'dist'));
  await fs.writeFile(path.join(f.dir, 'dist/old-bundle.js'), `import {createXrb} from '@xr-build/sdk';`);
  const before = await snapshot(f.dir);
  await assert.rejects(f.migrate(), /dist\/old-bundle.js:1:\d+:.*unresolved reference @xr-build\/sdk/);
  assert.deepEqual(await snapshot(f.dir), before);
});

test('recorded diff exactly reconstructs every changed author file and is logged before writes', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.dir, 'src/binding.ts'), `import {createXrb} from '@xr-build/sdk';\nexport const factory=createXrb;\n`);
  const before = await snapshot(f.dir), lines: string[] = [], planned = new Map<string, string>();
  await f.migrate(line => {
    lines.push(line);
    if (!line.startsWith('--- ')) return;
    const [minus, plus, ...body] = line.split('\n'), file = minus.slice(4);
    assert.equal(plus, `+++ ${file}`);
    const previous = body.filter(row => row.startsWith('-')).map(row => row.slice(1)).join('\n');
    const next = body.filter(row => row.startsWith('+')).map(row => row.slice(1)).join('\n');
    assert.equal(readFileSync(path.join(f.dir, file), 'utf8'), previous, 'disk is still the logged before-state');
    assert.equal(Buffer.from(before[file], 'base64').toString('utf8'), previous);
    planned.set(file, next);
  });
  const after = await snapshot(f.dir);
  for (const [file, bytes] of Object.entries(after)) {
    if (file.startsWith('runtime/')) {
      assert.ok(lines.some(line => line === `+++ ${file} (new dependency file)`), file);
    } else if (file === 'app.json') assert.equal(bytes, before['xrb-project.json']);
    else if (bytes !== before[file]) assert.equal(Buffer.from(bytes, 'base64').toString('utf8'), planned.get(file), `unlogged change: ${file}`);
  }
  assert.equal(after['xrb-project.json'], before['xrb-project.json']);
  for (const file of Object.keys(before)) assert.ok(Object.hasOwn(after, file), `unexpected removal: ${file}`);
});
