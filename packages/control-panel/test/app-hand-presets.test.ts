import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { validateManifest, type Manifest } from '../src/projects.ts';
import { refreshManifest } from '../src/embedded-source-refresh.ts';
import { validateRunOverrides } from '../src/project-run-settings.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('preset references are shape-validated and save without editing embedded sources', async t => {
  const f = await componentSettingsFixture(t);
  for (const value of ['default', 'p-deleted']) {
    assert.equal(validateManifest({ name: 'Example', kind: 'app', handPreset: value }, f.workspace).length, 0);
    assert.equal(validateRunOverrides({ handPreset: value }).handPreset, value);
  }
  for (const value of ['', '../escape', 'Default', 1, null]) {
    assert.ok(validateManifest({ name: 'Example', kind: 'app', handPreset: value }, f.workspace).some(e => e.field === 'handPreset'));
    assert.throws(() => validateRunOverrides({ handPreset: value }));
  }
  const plain = await f.get('plain');
  let r = await f.request('PUT', '/api/projects/plain/manifest', { manifest: { ...plain.manifest, handPreset: 'p-missing' }, mtimeMs: plain.manifestMtimeMs }); assert.equal(r.status, 200);
  assert.equal((await f.get('plain')).manifest.handPreset, 'p-missing');
  const before = await fs.readFile(`${f.source}/xrb-project.json`, 'utf8');
  const embedded = await f.get('bundled:launcher'); assert.equal(embedded.readOnly, true);
  r = await f.request('PUT', '/api/projects/bundled%3Alauncher/run-settings', { revision: embedded.runSettings.revision, overrides: { handPreset: 'p-missing' } }); assert.equal(r.status, 200);
  assert.equal((await f.get('bundled:launcher')).manifest.handPreset, 'p-missing');
  assert.equal(await fs.readFile(`${f.source}/xrb-project.json`, 'utf8'), before);
});

test('source refresh treats preset references as personal choices without weakening source conflicts', () => {
  const source: Manifest = { name: 'Example', kind: 'app', entry: 'dist' };
  for (const handPreset of ['default', 'p-personal', 'p-deleted']) {
    const local = { ...source, handPreset };
    assert.equal(refreshManifest(null, local, source, process.cwd())!.handPreset, handPreset, 'legacy snapshots retain their reference without a baseline');
    assert.equal(refreshManifest(source, local, { ...source, handPreset: 'p-product' }, process.cwd())!.handPreset, handPreset, 'personal choice wins over a concurrent upstream preset default');
    assert.throws(() => refreshManifest(null, { ...local, entry: 'personal-output' }, source, process.cwd()), /xrb-project.json:entry.*conflicting/);
  }
  const base = { ...source, handPreset: 'p-old' }, next = { ...source, handPreset: 'p-new' };
  assert.equal(refreshManifest(base, base, next, process.cwd())!.handPreset, 'p-new', 'unchanged choices still follow the installed default');
  assert.equal(Object.hasOwn(refreshManifest(base, source, next, process.cwd())!, 'handPreset'), false, 'a local removal remains absent');
});

test('all apps show the saved preset select, missing references show Default and running locks it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  let list = (await f.request('GET', '/api/hands/presets')).json;
  list = (await f.request('POST', '/api/hands/presets', { name: 'Showcase', revision: list.revision })).json;
  const id = list.selected;
  await withBrowser(async ({ navigate, evaluate }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(`${f.server.url}?project=plain`, `!!document.querySelector('[data-surface="components"]')`);
    await evaluate(`document.querySelector('[data-id="plain"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='plain'`);
    await evaluate(`document.querySelector('[data-surface="components"]').click()`);
    assert.equal(await evaluate(`document.querySelector('[name="handPreset"]').value`), 'default');
    await evaluate(`{const f=document.querySelector('[name="handPreset"]');f.value='${id}';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
    for (let i = 0; i < 100 && (await f.get('plain')).manifest.handPreset !== id; i++) await sleep(50);
    assert.equal((await f.get('plain')).manifest.handPreset, id, await evaluate(`document.body.innerText`));
    await navigate(`${f.server.url}?project=plain`, `document.querySelector('[name="handPreset"]')?.value==='${id}'`);
    assert.equal(await evaluate(`document.querySelector('[name="handPreset"]').parentElement.textContent.includes('Showcase')`), true);
    (f.server.panel.runner as any).s = { ...f.server.panel.runner.state(), projectId: 'plain', phase: 'running' };
    f.server.hub.send('run', f.server.panel.runner.state());
    await wait(`document.querySelector('[name="handPreset"]').parentElement.querySelector('.dropdown-btn').disabled`);
    (f.server.panel.runner as any).s.phase = 'idle'; f.server.hub.send('run', f.server.panel.runner.state());
    list = (await f.request('GET', '/api/hands/presets')).json;
    assert.equal((await f.request('DELETE', `/api/hands/presets/${id}`, { revision: list.revision })).status, 200);
    await navigate(`${f.server.url}?project=plain`, `document.querySelector('[name="handPreset"]')?.value==='default'`);
    assert.equal((await f.get('plain')).manifest.handPreset, id, 'fallback does not rewrite the saved reference');
    await navigate(`${f.server.url}?project=bundled%3Alauncher`, `!!document.querySelector('[name="handPreset"]')`);
    await evaluate(`document.querySelector('[data-id="bundled:launcher"]').click()`);
    await wait(`document.querySelector('#projects .proj.selected')?.dataset.id==='bundled:launcher'`);
    await evaluate(`{const f=document.querySelector('[name="handPreset"]');f.value='default';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
    await sleep(200);
    assert.equal((await f.get('bundled:launcher')).manifest.handPreset, 'default');
    assert.equal((await f.get('bundled:launcher')).readOnly, true);
  });
});
