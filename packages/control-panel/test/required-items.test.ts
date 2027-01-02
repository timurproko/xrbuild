import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { validateManifest } from '../src/projects.ts';
import { requiredBlocker, requiredSectionDot, requiredSubtabDot, type RequiredItem } from '../ui/shared/models/required-items.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const root = path.resolve(import.meta.dirname, '../../..');
// A made-up library: a scanner that needs its calibration, shown in its Setup small tab.
const scanner = {
  parameters: {
    generalTab: { type: 'heading', label: 'General', subtab: true },
    beep: { type: 'toggle', label: 'Beep', default: 'on' },
    setupTab: { type: 'heading', label: 'Setup', subtab: true },
    plain: { type: 'heading', label: 'Plain' },
  },
  required: [{ id: 'calibration', label: 'Calibration', subtab: 'setupTab' }],
};

test('a library declares its required items, each with its own id, a name and one of its small tabs', () => {
  const manifest = (required: unknown) => ({ name: 'Scanner', kind: 'app', componentLibrary: { ...scanner, required } });
  assert.deepEqual(validateManifest(manifest(scanner.required), root), []);
  for (const bad of [
    [{ id: 'calibration', label: 'Calibration', subtab: 'plain' }],
    [{ id: 'calibration', label: 'Calibration', subtab: 'beep' }],
    [{ id: 'calibration', label: 'Calibration', subtab: 'missingTab' }],
    [{ id: 'Calibration!', label: 'Calibration', subtab: 'setupTab' }],
    [{ id: 'calibration', label: ' ', subtab: 'setupTab' }],
    [{ id: 'calibration', label: 'Calibration', subtab: 'setupTab' }, { id: 'calibration', label: 'Again', subtab: 'generalTab' }],
    { id: 'calibration', label: 'Calibration', subtab: 'setupTab' },
  ]) assert.deepEqual(validateManifest(manifest(bad), root).map(e => e.field), ['componentLibrary.required'], JSON.stringify(bad));
});

test('Play, the dots and their words come from the items alone, for any app', () => {
  const item = (state: RequiredItem['state'], library = 'bundled:scanner'): RequiredItem => ({ id: 'calibration', label: 'Calibration', library, subtab: 'setupTab', subtabLabel: 'Setup', state });
  const app = { key: 'workspace:inspection', componentGroups: [{ id: 'bundled:scanner', label: 'Scanner' }] };
  assert.equal(requiredBlocker(null, app), null, 'nothing known yet: the run itself still checks');
  assert.equal(requiredBlocker([item('ready')], app), null);
  for (const state of ['needed', 'in-progress', 'failed'] as const) {
    assert.equal(requiredBlocker([item(state)], app), 'Calibration not ready: see Scanner > Setup', state);
    assert.deepEqual(requiredSubtabDot([item(state)], 'bundled:scanner', 'setupTab'), { dot: 'warning', dotLabel: 'Calibration not ready' });
    assert.deepEqual(requiredSectionDot([item(state)], 'bundled:scanner'), { dot: 'warning', dotLabel: 'Setup: Calibration not ready' });
  }
  assert.equal(requiredSubtabDot([item('needed')], 'bundled:scanner', 'generalTab'), null, 'only the small tab that shows it');
  assert.equal(requiredSubtabDot([item('ready')], 'bundled:scanner', 'setupTab'), null);
  assert.equal(requiredSectionDot([item('needed')], 'bundled:ui-kit'), null);
  // The app's own library is its App section.
  assert.equal(requiredBlocker([{ ...item('needed', 'bundled:voice-assistant'), id: 'voice-models', label: 'Voice models', subtab: 'modelsTab', subtabLabel: 'Models' }],
    { key: 'bundled:voice-assistant', componentGroups: [{ id: 'bundled:voice-assistant', label: 'Voice Assistant' }] }), 'Voice models not ready: see App > Models');
});

test('the panel reports a made-up app\'s required items from its checks and refuses its run while one is not ready', async t => {
  const f = await componentSettingsFixture(t, {
    launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: { 'bundled:scanner': { props: {} }, 'bundled:gauge': { props: {} } } },
    libraries: { scanner, gauge: { parameters: { dialTab: { type: 'heading', label: 'Dial', subtab: true } }, required: [{ id: 'dial-kit', label: 'Dial kit', subtab: 'dialTab' }] } },
  });
  let state: RequiredItem['state'] = 'needed';
  f.server.panel.requiredItemChecks.set('calibration', async (projectId, group) => {
    assert.equal(projectId, 'launcher');
    assert.equal(group.id, 'bundled:scanner');
    return state === 'failed' ? { state, detail: 'The scanner did not answer' } : { state };
  });
  const project = await f.get(), route = `/api/projects/${encodeURIComponent(project.id)}`;
  const calibration = (found: Partial<RequiredItem>) => ({ id: 'calibration', label: 'Calibration', library: 'bundled:scanner', subtab: 'setupTab', subtabLabel: 'Setup', ...found });
  // XR Build has no check for the gauge's dial kit: it cannot be got ready here, so the app cannot run.
  const dialKit = { id: 'dial-kit', label: 'Dial kit', library: 'bundled:gauge', subtab: 'dialTab', subtabLabel: 'Dial', state: 'failed', detail: 'This version of XR Build cannot get it ready' };
  for (const next of ['needed', 'in-progress', 'failed', 'ready'] as const) {
    state = next;
    const read = await f.request('GET', `${route}/required-items`);
    assert.equal(read.status, 200);
    assert.deepEqual(read.json.items, [calibration({ state: next, ...(next === 'failed' ? { detail: 'The scanner did not answer' } : {}) }), dialKit], next);
  }
  f.server.panel.requiredItemChecks.set('dial-kit', async () => ({ state: 'ready' }));
  state = 'needed';
  const initial = await f.request('GET', `${route}/portable-run`);
  const selected = await f.request('PUT', `${route}/active-run-slot`, { platform: 'browser', revision: initial.json.slotRevision });
  assert.equal(selected.status, 200);
  const view = await f.request('GET', `${route}/portable-run`);
  const refused = await f.request('POST', `${route}/preview`, { mode: 'built', receipt: view.json.receipt });
  assert.equal(refused.status, 409);
  assert.equal(refused.json.error, "launcher needs Calibration first. Get it ready in the App card's Setup tab.");
  assert.deepEqual(refused.json.details, { reason: 'required-items', items: [calibration({ state: 'needed' })] });
});
