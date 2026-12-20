import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

// Count real provider discovery calls without replacing their filesystem or native-runtime checks.
const counts = globalThis as typeof globalThis & { inventoryProviderCalls: number };
counts.inventoryProviderCalls = 0;
registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (!url.endsWith('/src/host-build.ts') || !result.source) return result;
    const source = result.source.toString();
    const declaration = 'export async function listProviders(repo: string, workspace: string, includeDisabled = false, query: NativeProviderQuery = queryNativeProviders): Promise<ProviderList> {';
    assert.ok(source.includes(declaration), 'instrument the actual provider discovery entry point');
    return { ...result, source: source.replace(declaration, `${declaration} globalThis.inventoryProviderCalls++;`) };
  },
});

const { createServer } = await import('../src/server.ts');
const { freePort } = await import('../src/host-runner.ts');
const { discoverProjectCatalog } = await import('../src/extension-catalog.ts');
const { readProjectRunSettings, saveProjectRunSettings } = await import('../src/project-run-settings.ts');

test('XR2-124: inventory requests avoid per-project provider discovery and refresh on the next request', async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'inventory-probes' });
  const port = await freePort(), server = createServer({ repo, workspace, projects: path.join(workspace, 'projects'), port });
  server.server.removeAllListeners('listening');
  (server.panel as any).readPluginServices = async () => false;
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  t.after(() => server.close());
  const get = async (route: string) => {
    const response = await fetch(new URL(route, server.url));
    assert.equal(response.status, 200);
    return response.json() as Promise<any>;
  };
  counts.inventoryProviderCalls = 0;
  const mappings = await get('/api/controllers/mappings');
  assert.deepEqual(mappings.usedBy, {});
  assert.equal(counts.inventoryProviderCalls, 0, 'non-WebXR bundled apps need no provider discovery for mappings');
  const first = await get('/api/projects?afterDiscovery=1');
  assert.ok(first.projects.some((p: any) => p.readOnly), 'the inventory includes a live bundled app');
  assert.ok(first.archived.some((p: any) => p.readOnly), 'the inventory includes an archived bundled app');
  assert.equal(counts.inventoryProviderCalls, 1, 'live and archived bundled apps share one discovery');
  const second = await get('/api/projects?afterDiscovery=1');
  assert.equal(second.projects.length, first.projects.length);
  assert.equal(second.archived.length, first.archived.length);
  assert.equal(counts.inventoryProviderCalls, 2, 'a later request performs a fresh discovery');
  await get('/api/projects/bundled%3Alauncher/run-settings');
  assert.equal(counts.inventoryProviderCalls, 3, 'a separate run-settings read does not reuse an inventory discovery');
});

test('XR2-124: mapping usage retains bundled WebXR personal settings', async t => {
  const source = path.resolve(import.meta.dirname, '../../..');
  const root = await temporaryDirectory(t, { prefix: 'inventory-webxr' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), projects = path.join(root, 'projects');
  const launcher = path.join(core, 'embedded/projects/core/launcher');
  await fs.mkdir(path.dirname(launcher), { recursive: true });
  await fs.mkdir(workspace); await fs.mkdir(projects);
  await fs.cp(path.join(source, 'embedded/projects/core/launcher'), launcher, { recursive: true });
  const manifestPath = path.join(launcher, 'app.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  await fs.writeFile(manifestPath, JSON.stringify({ ...manifest, target: 'webxr' }));
  const project = (await discoverProjectCatalog(core, workspace, projects)).projects[0].project;
  const current = await readProjectRunSettings(core, workspace, project);
  await saveProjectRunSettings(core, workspace, project, { controllerMapping: 'trigger-only' }, current.revision);
  const port = await freePort(), server = createServer({ repo: core, workspace, projects, port });
  server.server.removeAllListeners('listening');
  (server.panel as any).readPluginServices = async () => false;
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch(new URL('/api/controllers/mappings', server.url));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json() as any).usedBy, { 'trigger-only': 1 });
});
