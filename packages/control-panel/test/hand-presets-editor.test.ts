import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandsState } from '../src/hands-state.ts';
import { readHandPreset } from '../src/hands-presets-state.ts';

test('source, adjustments and mesh saves stay bound to the request preset across selection and deletion', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'preset-editor-')), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fake' }], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(async () => { await app.close(); await fs.rm(root, { recursive: true, force: true }); });
  const origin = `http://127.0.0.1:${port}`;
  const request = async (route: string, method = 'GET', body?: unknown) => {
    const r = await fetch(`${origin}/api/hands${route}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, data: await r.json() };
  };
  let list = (await request('/presets')).data;
  list = (await request('/presets', 'POST', { name: 'Named', revision: list.revision })).data; const id = list.selected;
  const initial = (await request('')).data; assert.equal(initial.presetId, id);
  const source = await request('', 'PUT', { presetId: id, provider: { owner: 'core', id: 'simulated' }, revision: initial.revision, registryRevision: initial.registryRevision }); assert.equal(source.status, 200);
  let current = (await request('')).data;
  const adjusted = await request('/apply', 'POST', { presetId: id, profile: { ...current.profile, sizeFactor: 1.2 }, revision: current.revision, registryRevision: current.registryRevision }); assert.equal(adjusted.status, 200);
  list = (await request('/presets')).data;
  list = (await request('/presets/selected', 'PUT', { id: 'default', revision: list.revision })).data;
  // A late save explicitly addresses Named, never the newly selected Default.
  current = (await request(`?presetId=${id}`)).data;
  assert.equal((await request('/apply', 'POST', { presetId: id, profile: { ...current.profile, sizeFactor: 1.3 }, revision: current.revision, registryRevision: current.registryRevision })).status, 200);
  const mesh = (await request(`/postprocessing?presetId=${id}`)).data;
  assert.equal((await request('/postprocessing', 'PUT', { presetId: id, selected: null, enabled: false, revision: mesh.revision, registryRevision: mesh.registryRevision })).status, 200);
  assert.equal((await readHandPreset(core, workspace, id)).profile.sizeFactor, 1.3);
  assert.equal((await readHandPreset(core, workspace, id)).postprocessing.enabled, false);
  assert.equal((await readHandsState(core, workspace)).exists, false);
  list = (await request('/presets')).data;
  assert.equal((await request(`/presets/${id}`, 'DELETE', { revision: list.revision })).status, 200);
  assert.equal((await request('/apply', 'POST', { presetId: id, profile: initial.profile, revision: current.revision })).status, 409);
  assert.equal((await readHandsState(core, workspace)).exists, false);
});
