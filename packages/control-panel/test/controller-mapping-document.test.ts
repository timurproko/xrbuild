import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { once } from 'node:events';
import { controllerMappingDocument, controllerMappingLog, stampedControllerMapping } from '../src/controller-mapping-document.ts';
import { readControllerMappings, mutateControllerMappings, resolveAppControllerMapping } from '../src/controller-mappings-state.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject } from '../src/projects.ts';
import { DEFAULT_CONTROLLER_MAPPING } from '@app/runtime';

const html = '<!doctype html><html><head><script type="module" src="main.js"></script></head><body></body></html>';
const baked = (page: string) => {
  const script = /<!--app-controller-mapping--><script>([\s\S]*?)<\/script>/.exec(page)?.[1];
  if (!script) return null;
  const context: Record<string, unknown> = {}; context.globalThis = context;
  vm.runInNewContext(script, context);
  return JSON.parse(JSON.stringify({ mapping: context.__APP_CONTROLLER_MAPPING__, schema: context.__APP_CONTROLLER_SCHEMA__ }));
};

async function roots(t: test.TestContext, name: string) {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, name));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, core: path.join(root, 'core'), workspace: path.join(root, 'workspace') };
}

test('controller mapping stamping is idempotent, before the app module, and safe for any schema name', () => {
  const name = 'Odd </script><script>alert(1)</script> \u2028 name';
  const stamp = { mapping: { ...structuredClone(DEFAULT_CONTROLLER_MAPPING), name }, schema: { id: 'c-5f0c7c64-1c1e-4f5e-9d0b-2a7c4b8e9f10', name, revision: '0123456789abcdef' } };
  const page = controllerMappingDocument(html, stamp);
  assert.ok(page.indexOf('__APP_CONTROLLER_MAPPING__') < page.indexOf('type="module"'), 'declared before the app module runs');
  assert.equal(page.match(/<\/script>/g)!.length, 2, 'the name cannot close the script');
  assert.ok(!page.includes('\u2028'));
  assert.deepEqual(baked(page), stamp, 'the name reads back unchanged');
  assert.equal(controllerMappingDocument(page, stamp), page, 'restaging is idempotent');
  assert.equal(controllerMappingDocument('<p>no head</p>', stamp).startsWith('<!--app-controller-mapping-->'), true);
});

test('a deleted schema resolves to Default and the job log says so; a host app has none', async t => {
  const { core, workspace } = await roots(t, 'controller-resolve-');
  const store = await readControllerMappings(core, workspace);
  const made = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'trigger-only', revision: store.revision });
  const resolved = await resolveAppControllerMapping(core, workspace, { controllerMapping: made.id, controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }] });
  assert.deepEqual(controllerMappingLog(resolved), [`controller mapping: Trigger only copy (${made.id}), revision ${resolved.revision}, 1 app action`]);
  await mutateControllerMappings(core, workspace, 'delete', made.id, { revision: made.revision });
  const fallback = await resolveAppControllerMapping(core, workspace, { controllerMapping: made.id });
  assert.equal(fallback.id, 'default');
  assert.deepEqual(controllerMappingLog(fallback).slice(1), [`Warning: Controller mapping ${made.id} is missing; using Default`]);
});

test('a staged headset package carries the mapping; a host package does not', async t => {
  const { root } = await roots(t, 'controller-stage-');
  const app = path.join(root, 'source'); await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'index.html'), html); await fs.writeFile(path.join(app, 'main.js'), 'export const app=true;');
  const stage = (name: string, extra: object) => stagePackagerInputs({ app, runtimeDir: '', plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, handPolicy: 'off',
    projectName: 'Example', identity: {}, out: path.join(root, name, 'out'), workDir: path.join(root, name, 'work'), log() {}, ...extra }, path.join(root, name, 'snapshot'));
  const stamp = stampedControllerMapping({ id: 'trigger-only', name: 'Trigger only', revision: 'abc', mapping: { version: 1, name: 'Trigger only', bindings: { left: { trigger: 'press' }, right: { trigger: 'press' } } }, notices: [], appActions: 0 });
  const headset = await stage('headset', { headsetInputs: { hands: true, controllers: true, handRay: false, controllerModels: 'simple' }, controllerMapping: stamp });
  assert.deepEqual(baked(await fs.readFile(path.join(headset.app, 'index.html'), 'utf8')), stamp);
  const host = await stage('host', {});
  assert.equal(baked(await fs.readFile(path.join(host.app, 'index.html'), 'utf8')), null);
});

test('the preview page of a WebXR app carries its chosen mapping, read at each load; REST edits change it', async t => {
  const { core, workspace } = await roots(t, 'controller-preview-');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${port}`;
  const api = async (method: string, route: string, body?: unknown) => {
    const r = await fetch(`${base}/api/controllers/mappings${route}`, { method, headers: { origin: base, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() as any };
  };
  const listed = await api('GET', '');
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.schemas.map((s: { id: string }) => s.id), ['default', 'left-handed', 'trigger-only'], 'the shipped presets are listed as ordinary presets');
  const made = await api('POST', '', { from: 'default', name: 'Seated', revision: listed.body.revision });
  assert.equal(made.status, 200); assert.match(made.body.id, /^c-/);
  const id = made.body.id;
  const project = async (name: string, manifest: object) => {
    const dir = path.join(workspace, 'projects/unsorted', name);
    await write(path.join(dir, 'app.json'), { name, kind: 'app', entry: 'dist', ...manifest });
    await write(path.join(dir, 'dist/index.html'), html);
    return (await readProject(dir, name, 'unsorted'))!;
  };
  await project('web', { target: 'webxr', controllerMapping: id });
  await project('host', { target: 'host', controllerMapping: id });
  const page = async (name: string) => baked(await fetch(`${base}/preview/${name}/`).then(r => r.text()));
  assert.equal((await page('web'))?.schema.name, 'Seated');
  assert.equal(await page('host'), null, 'host apps are not stamped');
  const edited = await api('PUT', `/${id}/bindings`, { revision: made.body.revision, bindings: { left: {}, right: { trigger: 'fire' } } });
  assert.equal(edited.status, 200);
  assert.deepEqual((await page('web') as any).mapping.bindings, { left: {}, right: { trigger: 'fire' } });
  assert.equal((await api('PUT', `/${id}/bindings`, { revision: made.body.revision, bindings: { left: {}, right: {} } })).status, 409, 'a stale revision is refused');
  assert.equal((await api('DELETE', '/default', { revision: made.body.revision })).status, 409, 'a stale revision cannot delete a shipped preset');
  assert.equal(edited.body.usedBy[id], 1, 'only the WebXR app counts as using it');
});
