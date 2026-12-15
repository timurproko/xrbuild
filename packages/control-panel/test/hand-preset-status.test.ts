import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { CPU_PACKAGE_REASON } from '../src/hand-package-support.ts';
import { handPresetBadge, handPresetReadiness } from '../ui/hand-preset-status.js';
import { handPresetStatusFixture } from './hand-preset-status.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const run = { projectId: 'example', handPresetId: 'p-example', phase: 'running', status: { handState: 'running' } };
const badge = (snapshot: unknown, current: Omit<typeof run, 'status'> & { status: typeof run.status | null } = run) => handPresetBadge(handPresetReadiness(snapshot), current, 'example', 'p-example');
const mesh = { owner: 'workspace:surface', id: 'surface', label: 'Surface', available: true };
const withMesh = { choice: { selected: mesh }, plugins: [mesh], running: true };
const applied = { ...withMesh, delivery: { ...mesh, phase: 'Ready', requestedGeneration: 2, appliedGeneration: 2 } };

test('only the matching run’s provider can turn Ready into green Running', () => {
  assert.deepEqual(badge({ choice: { selected: null } }), { label: 'Running', tone: 'ok', tip: 'Hand tracking is running for this app' });
  for (const other of [
    { ...run, status: null }, { ...run, status: { handState: 'off' } }, { ...run, status: { handState: 'starting' } },
    { ...run, phase: 'stopping' }, { ...run, phase: 'idle' }, { ...run, projectId: 'other' }, { ...run, handPresetId: 'p-other' },
  ]) {
    assert.deepEqual(badge({}, other), { label: 'Ready', tone: 'neutral', tip: 'Hand tracking is ready for this preset' });
  }
  assert.equal(badge(applied, { ...run, status: { handState: 'off' } }).label, 'Ready', 'applied mesh does not prove acquisition');
  assert.equal(badge(applied).label, 'Running');
});

test('live provider evidence does not mask preset and mesh diagnostics', () => {
  for (const [snapshot, label, tone, tip] of [
    [{ problem: 'Broken preset' }, 'Needs attention', 'err', 'Broken preset'],
    [{ ...withMesh, plugins: [] }, 'Unavailable', 'err', 'surface is not installed or enabled'],
    [{ ...withMesh, plugins: [{ ...mesh, setup: true, setupNeeded: true }] }, 'Prerequisite', 'busy', "Install Surface's prerequisites on the Hands page (Mesh tab)"],
    [withMesh, 'Starting', 'busy', 'Surface is starting'],
    [{ ...applied, delivery: { ...applied.delivery, appliedGeneration: 1 } }, 'Starting', 'busy', 'Surface is starting'],
    [{ ...withMesh, delivery: { ...mesh, phase: 'Preparing', progress: 0.4 } }, 'Preparing 40%', 'busy', 'Surface is preparing'],
    [{ ...withMesh, delivery: { ...mesh, phase: 'Failed', reason: 'Layer failed' } }, 'Failed', 'err', 'Layer failed'],
  ]) assert.deepEqual(badge(snapshot), { label, tone, tip });
});

test('Apps and managed Hands follow the native provider across live transitions', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const fixture = await handPresetStatusFixture(await temporaryDirectory(t, { prefix: 'hands-status' }));
  onTeardown(t, fixture.close);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const pill = `document.querySelector('[data-hands-preset-status]')`;
    const skeleton = `document.querySelector('#hands-display-choices .hands-display-state')`;
    const badgeIs = (label: string, tone: string) => `${pill}?.textContent === '${label}' && ${pill}.classList.contains('${tone}')`;
    const wait = async (condition: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    const show = async (app: string) => {
      await evaluate(`document.querySelector('#projects [data-id="${app}"]').click()`);
      await wait(`${pill}?.dataset.handsProject === '${app}'`);
    };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.EventSource = class extends EventSource {
      constructor(url) {
        super(url);
        if (url === '/api/events') this.addEventListener('status', event => {
          if (JSON.parse(event.data).runEpoch === window.staleEpoch && window.staleEpoch)
            setTimeout(() => { window.staleStatusIgnored = ${badgeIs('Ready', 'neutral')}; }, 0);
        });
      }
    }` });
    await navigate(fixture.app.url, `!!document.querySelector('#projects [data-id="example"]')`);
    await show('example');
    await wait(badgeIs('Ready', 'neutral'));
    await evaluate(`window.appDocument = true`);
    const oldRun = fixture.begin();
    fixture.report('starting');
    await wait(`document.querySelector('#run-state')?.textContent.trim() === 'Running' && ${badgeIs('Ready', 'neutral')}`);
    fixture.report('running');
    await wait(badgeIs('Running', 'ok'));
    assert.equal(await evaluate(`!!document.querySelector('[data-hands-in-use]')`), false);
    await show('other');
    await wait(badgeIs('Ready', 'neutral'));
    await show('example');
    await wait(badgeIs('Running', 'ok'));
    fixture.report('off');
    await wait(badgeIs('Ready', 'neutral'));
    fixture.report('running');
    await wait(badgeIs('Running', 'ok'));
    fixture.stop();
    await wait(badgeIs('Ready', 'neutral'));
    assert.equal(await evaluate('window.appDocument'), true, 'all chip changes happened in one document');

    fixture.begin('example', 'p-other');
    fixture.report('running');
    await wait(`document.querySelector('#run-state')?.textContent.trim() === 'Running' && ${badgeIs('Ready', 'neutral')}`);
    fixture.stop();
    fixture.begin();
    fixture.report('off');
    await wait(`document.querySelector('#run-state')?.textContent.trim() === 'Running' && ${badgeIs('Ready', 'neutral')}`);
    // Observe the stale message on the Apps event stream, without relying on a delay.
    await evaluate(`window.staleEpoch = '${oldRun}'`);
    fixture.app.hub.send('status', { runEpoch: oldRun, handState: 'running' });
    await wait('window.staleStatusIgnored === true');

    fixture.report('running');
    await navigate(`${fixture.app.url}hands/`, `document.body?.hasAttribute('data-hands-runtime') && ${skeleton}?.textContent === 'Running'`);
    assert.equal(await evaluate(`${skeleton}.dataset.tone`), 'ok');
    fixture.report('off');
    await wait(`${skeleton}?.textContent === ''`);
    fixture.report('running');
    await wait(`${skeleton}?.textContent === 'Running'`);
    await navigate(fixture.app.url, badgeIs('Running', 'ok'));
  });
});

test('changing live mesh updates the owning app’s pill without changing saved package support', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-status' });
  const plugin = path.join(workspace, 'plugins/surface');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'worker.mjs'), 'throw Error("fixture worker must not be started")');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Surface', type: 'plugin', version: '1.0.0', handMesh: {
    version: 2, id: 'surface', label: 'Surface', program: 'worker.mjs', args: [], capabilities: [], settingsVersion: 1,
    settings: [{ key: 'compute', label: 'Processor', type: 'select', default: 'cpu', options: [{ value: 'cpu', label: 'CPU' }, { value: 'other', label: 'Other' }] }],
    packagePolicy: { version: 1, execution: { setting: 'compute', values: ['cpu'] } },
  } }));
  const fixture = await handPresetStatusFixture(workspace);
  onTeardown(t, fixture.close);
  const route = '/api/hands/postprocessing';
  const get = (id: string) => fixture.request(`${route}?presetId=${encodeURIComponent(id)}`);
  const selected = { owner: mesh.owner, id: mesh.id };
  const configure = async (presetId: string, enabled: boolean) => {
    const { revision, registryRevision } = await get(presetId);
    return fixture.request(route, { presetId, revision, registryRevision, selected, enabled, values: { compute: 'other' } }, 'PUT');
  };
  const savedChoice = (await configure(fixture.presetId, true)).choice;
  const epoch = fixture.begin('example', fixture.presetId, savedChoice);
  let enabled = true;
  (fixture.app.panel as any).meshRun = {
    configure: (active: unknown) => { enabled = !!active; }, stop: async () => {},
    state: () => ({ phase: enabled ? 'Preparing' : 'Ready', progress: enabled ? 0.4 : null, owner: enabled ? mesh.owner : null, id: enabled ? mesh.id : null }),
  };
  fixture.report('running');
  await withBrowser(async ({ navigate, evaluate }) => {
    const pill = `document.querySelector('[data-hands-preset-status]')`;
    const wait = async (label: string, project = 'example') => {
      for (let i = 0; i < 120; i++) {
        if (await evaluate(`${pill}?.dataset.handsProject === '${project}' && ${pill}.textContent === '${label}'`)) return;
        await sleep(50);
      }
      assert.fail(`Missing ${label} for ${project}`);
    };
    await navigate(fixture.app.url, `!!document.querySelector('#projects [data-id="example"]')`);
    await evaluate(`document.querySelector('#projects [data-id="example"]').click(); window.meshStatusDocument = true`);
    await wait('Preparing 40%');
    const initialSupport = (await get(fixture.presetId)).packageSupport;
    assert.equal(initialSupport.reason, CPU_PACKAGE_REASON);

    const off = await configure(`run:${epoch}`, false);
    assert.equal(off.delivery.owner, null);
    await wait('Running');
    assert.equal(await evaluate(`${pill}.classList.contains('ok')`), true);
    const snapshot = await get(fixture.presetId);
    assert.deepEqual(snapshot.choice, savedChoice);
    assert.deepEqual(snapshot.packageSupport, initialSupport);
    assert.equal(snapshot.liveMesh.choice.enabled, false);
    assert.equal(snapshot.liveMesh.runEpoch, epoch);
    await configure(`run:${epoch}`, true);
    await wait('Preparing 40%');
    await evaluate(`document.querySelector('#projects [data-id="other"]').click()`);
    await wait('Ready', 'other');
    assert.equal(await evaluate('window.meshStatusDocument'), true);
  });
});
