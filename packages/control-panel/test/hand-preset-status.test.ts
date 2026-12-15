import assert from 'node:assert/strict';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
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
