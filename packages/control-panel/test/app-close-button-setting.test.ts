import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateManifest } from '../src/projects.ts';
import { validateRunOverrides, withRunSettings } from '../src/project-run-settings.ts';
import { appSourceSync } from './app-source.ts';

const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'] };
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test("an app's close button is an optional true or false, kept per app and as a bundled app's personal choice", () => {
  const errors = (closeButton: unknown) => validateManifest({ ...app, closeButton }, '.').filter(e => e.field === 'closeButton').length;
  assert.equal(validateManifest(app, '.').filter(e => e.field === 'closeButton').length, 0, 'off when absent');
  for (const value of [true, false]) assert.equal(errors(value), 0, String(value));
  for (const value of ['yes', 1, null]) assert.equal(errors(value), 1, String(value));
  assert.deepEqual(validateRunOverrides({ closeButton: true }), { closeButton: true });
  assert.throws(() => validateRunOverrides({ closeButton: 'on' }));
  const project = { id: 'sample', origin: 'bundled', readOnly: true, manifest: { ...app } } as any;
  const values = { inputs: ['mouse'], display: 'desktop', fullscreen: true, monitor: 0 } as any;
  assert.equal(withRunSettings(project, { revision: 'r', defaults: values, overrides: {}, values: { ...values, closeButton: true } } as any).manifest!.closeButton, true);
  assert.equal('closeButton' in withRunSettings(project, { revision: 'r', defaults: values, overrides: {}, values } as any).manifest!, false, 'unset stays unset');
});

test('Close button turned off overrides an app whose own code turns it on: an explicit false reaches the run', async () => {
  const { closeButtonLaunchParameters, closeButtonWanted } = await import('@app/runtime');
  const launch = closeButtonLaunchParameters(false);
  assert.deepEqual(launch, [['app-close-button', '0']]);
  assert.equal(closeButtonWanted(true, `https://app.local/index.html?${launch[0][0]}=${launch[0][1]}`, undefined), false);
  assert.deepEqual(closeButtonLaunchParameters(undefined), [], 'never switched: the app decides');
});

test('the Debug section offers Close button, and runs and packages carry the choice to the runtime', () => {
  const ui = appSourceSync(), panel = read('../src/panel.ts'), launch = read('../src/features/run/launch-core.ts'), runner = read('../src/host-runner.ts'), staging = read('../src/package-staging.ts');
  const section = read('../ui/features/settings/sections/debug.tsx');
  assert.match(section, /registerSection\(\{ key: 'debug', title: 'Debug'/, 'in the Debug section');
  assert.match(section, /<SelectField [\s\S]*?id="settings-debug-overlay"[\s\S]*?name="closeButton" id="settings-close-button"[^>]*defaultChecked=\{closeButton\}/, 'on the Debug row, after Presets and Overlay');
  assert.match(ui, /closeButton: rp\.manifest\?\.closeButton === true/, 'off unless saved on');
  assert.match(ui, /const on = form\.get\('closeButton'\) === 'on';[\s\S]*?queueAppManifest\(p, previousManifest, \{ \.\.\.m, closeButton: on \}\)/, 'switching it off saves an explicit false, never just removing the choice');
  assert.doesNotMatch(ui, /delete m\.closeButton/);
  assert.match(launch, /closeButtonLaunchParameters\(m\.closeButton\)/, 'a built desktop run passes app-close-button');
  assert.match(runner, /closeButtonLaunchParameters\(req\.closeButton\)/, 'a dev desktop run passes app-close-button');
  assert.match(staging, /shellDocument\(document, \{ closeButton: options\.closeButton \}\)/, 'a package stamps it into its page');
});
