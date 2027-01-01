import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchBlocker, restartBlocker, type LaunchState } from '../src/launch-blockers.ts';
import { isRestartingResponse } from '../ui/features/shell/navigation.js';
import { isPanelNetworkError, isPluginDiscoveryPending, isRestartUndelivered } from '../ui/shared/models/panel-availability.ts';
import { appSource } from './app-source.ts';

test('no blocker when the panel is idle', () => {
  assert.equal(launchBlocker({}), null);
});

test('each cause has its own reason and message', () => {
  const cases: Array<[LaunchState, string]> = [
    [{ restartPending: true }, 'restarting'],
    [{ servicesPending: true, servicesNeedRestart: true, servicesProblem: 'x' }, 'restart-required'],
    [{ changingPlugins: true }, 'plugins-changing'],
    [{ servicesPending: true, servicesProblem: null }, 'plugins-pending'],
    [{ maintainingCache: true }, 'cache-maintenance'],
    [{ preparingNativeRun: true }, 'launch-preparing'],
    [{ preparingPreview: true }, 'preview-preparing'],
    [{ settingsSaving: true }, 'settings-saving'],
  ];
  const messages = new Set<string>();
  for (const [state, reason] of cases) {
    const blocked = launchBlocker(state);
    assert.equal(blocked?.reason, reason);
    assert.equal(blocked!.restart, reason === 'restart-required');
    messages.add(blocked!.message);
  }
  assert.equal(messages.size, cases.length, 'every cause reads differently');
});

test('restart-required wins over transient causes and never tells the user to wait', () => {
  const blocked = launchBlocker({ servicesPending: true, servicesNeedRestart: true, changingPlugins: true, preparingPreview: true, settingsSaving: true, servicesProblem: 'changed' });
  assert.equal(blocked?.reason, 'restart-required');
  assert.match(blocked!.message, /Restart the panel/);
  assert.doesNotMatch(blocked!.message, /wait|try again/i);
});

// Source: a review of the deferred plugin reload found that Run and preview said only "try again in a moment" during it, not what
// the plugin actions refused meanwhile say.
test('a plugin change waiting for running work tells Run and preview when the plugins load', () => {
  assert.equal(launchBlocker({ servicesPending: true, servicesProblem: null })?.message, 'Plugin discovery changed. The plugins load when running work finishes; retry then.');
});

test('a pending refresh reports its recorded problem', () => {
  assert.equal(launchBlocker({ servicesPending: true, servicesProblem: 'Plugin discovery unavailable: bad metadata' })?.message, 'Plugin discovery unavailable: bad metadata');
});

test('the panel no longer uses the generic launch refusal', async () => {
  const panel = (await Promise.all(['panel.ts', path.join('features', 'run', 'launch-core.ts')].map(file => fs.readFile(path.resolve(import.meta.dirname, '..', 'src', file), 'utf8')))).join('\n');
  const service = await fs.readFile(path.resolve(import.meta.dirname, '..', 'src', 'features', 'plugins', 'service.ts'), 'utf8');
  assert.doesNotMatch(panel, /Wait for launch preparation or settings saving to finish/);
  assert.match(service, /this\.servicesNeedRestart = !snapshot\.problem && restartRequired/);
});

async function reportHarness() {
  const app = (await appSource()).replace(/\r\n/g, '\n');
  const start = app.indexOf('function report(e)');
  const source = app.slice(start, app.indexOf('\n}\n', start) + 2);
  const asked: Array<Record<string, unknown>> = [];
  let restarts = 0, reconnects = 0, answer: unknown = true;
  const document = { xrbPanelRestarting: false };
  const ask = async (options: Record<string, unknown>) => { asked.push(options); return options.closeOnly ? null : answer; };
  const showErrorDialog = (options: Record<string, unknown>) => { asked.push(options); };
  const report = new Function('ask', 'restartPanel', 'console', 'isRestartingResponse', 'isPanelNetworkError', 'isPluginDiscoveryPending', 'isRestartUndelivered', 'showErrorDialog', 'document', 'statusBar', `${source}; return report;`)(ask, async () => { restarts++; }, { error() {} }, isRestartingResponse, isPanelNetworkError, isPluginDiscoveryPending, isRestartUndelivered, showErrorDialog, document, { connectionLost() { reconnects++; } }) as (e: unknown) => void;
  return { asked, report, document, reconnects: () => reconnects, restarts: () => restarts, answer: (value: unknown) => { answer = value; } };
}

test('error dialog offers Restart only for restart-required refusals', async () => {
  const h = await reportHarness();
  h.report({ message: 'Plugin code changed. Restart the panel to use them.', data: { details: { reason: 'restart-required', restart: true } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.asked[0].ok, 'Restart');
  assert.equal(h.asked[0].closeOnly, undefined);
  assert.equal(h.restarts(), 1);

  h.report({ message: "This project's settings are being saved", data: { details: { reason: 'settings-saving', restart: false } } });
  assert.equal(h.asked[1].title, 'Something went wrong');
  assert.equal(h.asked[1].retry, undefined);
  assert.equal(h.asked[1].details, "This project's settings are being saved", 'reason metadata stays out of the copied details');
});

test('requests refused mid-restart open no error dialog', async () => {
  const h = await reportHarness();
  h.report({ status: 503, message: 'The panel is restarting', data: { error: 'The panel is restarting' } });
  assert.equal(h.asked.length, 0);
});

test('only unexpected network failures request reconnecting feedback', async () => {
  const h = await reportHarness();
  const failure = new TypeError('Failed to fetch');
  h.document.xrbPanelRestarting = true;
  h.report(failure);
  assert.equal(h.reconnects(), 0);
  h.document.xrbPanelRestarting = false;
  h.report(failure);
  assert.equal(h.reconnects(), 1);
  assert.equal(h.asked.length, 0);
  h.report(new TypeError('Cannot read properties of undefined (reading \'fetch\')'));
  assert.equal(h.asked.length, 1, 'a code error mentioning fetch is not a network failure');
});

test('declining Restart leaves the panel running', async () => {
  const h = await reportHarness();
  h.answer(null);
  h.report({ message: 'Restart needed', data: { details: { reason: 'restart-required', restart: true } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.restarts(), 0);
});

test('restart waits for setup, update and rebuild so no build lock is left behind', () => {
  assert.equal(restartBlocker([]), null);
  assert.equal(restartBlocker(['run', 'web-build', 'package']), null);
  assert.match(restartBlocker(['desktop-setup'])!, /desktop setup/);
  assert.match(restartBlocker(['host-rebuild'])!, /Wait for Rebuild to finish/);
  assert.match(restartBlocker(['run', 'update'])!, /Wait for Update to finish/);
});
