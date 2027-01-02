import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { CPU_PACKAGE_REASON } from '../src/hand-package-support.ts';
import { handPresetBadge, handPresetReadiness, rebuildReadiness } from '../ui/shared/models/hand-preset-status.ts';
import { handPresetStatusFixture } from './hand-preset-status.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const run = { projectId: 'example', handPresetId: 'p-example', phase: 'running', status: { handState: 'running', handsHz: 20 } };
const badge = (snapshot: unknown, current: Omit<typeof run, 'status'> & { status: typeof run.status | null } = run) => handPresetBadge(handPresetReadiness(snapshot), current, 'example', 'p-example');
const mesh = { owner: 'workspace:surface', id: 'surface', label: 'Surface', available: true };
const withMesh = { choice: { selected: mesh }, plugins: [mesh], running: true };
const applied = { ...withMesh, delivery: { ...mesh, phase: 'Ready', requestedGeneration: 2, appliedGeneration: 2 } };

test('only the matching run’s provider can turn Ready into green Running', () => {
  assert.deepEqual(badge({ choice: { selected: null } }), { label: 'Running', tone: 'ok', tip: 'Hand tracking is running for this app' });
  for (const other of [
    { ...run, status: null }, { ...run, status: { handState: 'off', handsHz: 0 } },
    { ...run, phase: 'idle' }, { ...run, projectId: 'other' }, { ...run, handPresetId: 'p-other' },
  ]) {
    assert.deepEqual(badge({}, other), { label: 'Ready', tone: 'neutral', tip: 'Hand tracking is ready for this preset' });
  }
  assert.equal(badge(applied, { ...run, status: { handState: 'off', handsHz: 0 } }).label, 'Ready', 'applied mesh does not prove acquisition');
  assert.equal(badge({}, { ...run, phase: 'stopping' }).label, 'Running', 'the matching tracker is still delivering frames');
  for (const [handState, label] of [['running', 'Starting'], ['starting', 'Starting'], ['needs-setup', 'Prerequisite'], ['device-missing', 'Unavailable'], ['failed', 'Failed']]) {
    assert.equal(badge({}, { ...run, status: { handState, handsHz: 0 } }).label, label);
  }
  assert.equal(badge(applied).label, 'Running');
});

test('a status read while plugins rebuild reads Refreshing where it misses the mesh plugin, unless it did before the rebuild', () => {
  const missing = handPresetReadiness({ choice: { selected: mesh }, plugins: [] }), ready = handPresetReadiness(withMesh);
  assert.equal(missing.label, 'Unavailable');
  assert.deepEqual(rebuildReadiness(missing, ready), { label: 'Refreshing', tone: 'neutral', tip: 'Plugins are rebuilding' });
  assert.equal(rebuildReadiness(missing, null)?.label, 'Refreshing', 'a page opened during the rebuild');
  assert.equal(rebuildReadiness(missing, missing), missing, 'unavailable before the rebuild too');
  assert.equal(rebuildReadiness(ready, missing), ready);
});

test('the tracker status text from the host replaces the generic waiting tip (XR2-454)', () => {
  const text = 'Preparing TensorRT engine for this GPU (first start only)';
  const starting = (handText?: string) => badge({}, { ...run, status: { handState: 'starting', handsHz: 0, ...(handText ? { handText } : {}) } as typeof run.status });
  assert.deepEqual(starting(text), { label: 'Starting', tone: 'busy', tip: text });
  assert.equal(starting().tip, 'Waiting for hand tracker frames');
  assert.equal(badge({}, { ...run, status: { handState: 'running', handsHz: 20, handText: text } as typeof run.status }).tip, 'Hand tracking is running for this app');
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

test('the run status keeps the latest tracker text across the host status lines that follow (XR2-454)', async t => {
  const fixture = await handPresetStatusFixture(await temporaryDirectory(t, { prefix: 'hands-status-text' }));
  onTeardown(t, fixture.close);
  const runner = (fixture.app.panel as any).runner;
  fixture.begin();
  const text = 'Preparing TensorRT engine for this GPU (first start only)';
  fixture.report('starting');
  assert.equal(runner.state().status.handText, undefined);
  runner.onHostLine(`    4.512 [hands] tracker: ${text}`);
  assert.equal(runner.state().status.handText, text, 'a log line updates a run that already has a status');
  fixture.report('starting');
  assert.equal(runner.state().status.handText, text, 'the next @status line does not erase it');
  runner.onHostLine('    5.000 [panel] unrelated line');
  assert.equal(runner.state().status.handText, text);
});

test('Apps and managed Hands follow the native provider across live transitions', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
        if (new URL(url, location.href).pathname === '/api/events') this.addEventListener('status', event => {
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
    await wait(`document.querySelector('#run-state')?.textContent.trim() === 'Running' && ${badgeIs('Starting', 'busy')}`);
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

test('Apps Hands shows Running during stop only while the matching tracker reports frames', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await handPresetStatusFixture(await temporaryDirectory(t, { prefix: 'tracker-stopping' }));
  onTeardown(t, fixture.close);
  await withBrowser(async ({ navigate, evaluate }) => {
    const pill = `document.querySelector('[data-hands-preset-status][data-hands-project="example"]')`;
    const badge = (label: string, tone: string) => `${pill}?.textContent === '${label}' && ${pill}.classList.contains('${tone}')`;
    const wait = async (condition: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.app.url, `!!document.querySelector('#projects [data-id="example"]')`);
    await evaluate(`document.querySelector('#projects [data-id="example"]').click(); window.trackerDocument = true`);
    await wait(badge('Ready', 'neutral'));
    fixture.begin();
    fixture.report('running', 20);
    await wait(badge('Running', 'ok'));
    fixture.stopping();
    fixture.report('running', 20);
    await wait(`document.querySelector('#run-state')?.textContent.trim() === 'Stopping'`);
    assert.equal(await evaluate(badge('Running', 'ok')), true, 'the tracker still delivers frames while the app stops');
    fixture.stop();
    await wait(badge('Ready', 'neutral'));

    fixture.begin();
    fixture.report('running', 0);
    await wait(badge('Starting', 'busy'));
    fixture.report('failed');
    await wait(badge('Failed', 'err'));
    fixture.report('running', 20);
    await wait(badge('Running', 'ok'));
    fixture.report('off');
    await wait(badge('Ready', 'neutral'));
    assert.equal(await evaluate('window.trackerDocument'), true, 'status changes did not reload the page');
  });
});

test('changing live mesh updates the owning app’s pill without changing saved package support', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
  let enabled = true, failed = false;
  (fixture.app.panel as any).meshRun = {
    configure: (active: unknown) => { enabled = !!active; }, stop: async () => {},
    state: () => ({ phase: enabled ? failed ? 'Failed' : 'Preparing' : 'Ready', progress: enabled && !failed ? 0.4 : null, owner: enabled ? mesh.owner : null, id: enabled ? mesh.id : null }),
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
    failed = true;
    fixture.report('running', 20);
    await evaluate(`document.querySelector('#projects [data-id="example"]').click()`);
    await wait('Failed');
    fixture.stopping();
    fixture.report('running', 20);
    assert.equal((await get(fixture.presetId)).liveMesh.delivery.phase, 'Failed', 'the saved-preset read retains the matching live diagnostic while stopping');
    assert.equal((await fixture.request('/api/hands/runtime')).presetId, null, 'the live editor is no longer available');
    assert.equal((await fetch(new URL(`${route}?presetId=run:${epoch}`, fixture.app.url))).status, 409, 'the run editor cannot read or edit its override after Stop');
    await wait('Failed');
    assert.equal(await evaluate(`document.querySelector('#run-state').textContent.trim()`), 'Stopping');
    assert.equal(await evaluate(`${pill}.classList.contains('err')`), true);
    fixture.stop();
    await wait('Ready');
    assert.equal(await evaluate('window.meshStatusDocument'), true);
  });
});
