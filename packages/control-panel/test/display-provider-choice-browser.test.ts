import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { HttpError } from '../src/http.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';

// Reported: choosing "SR Display GB (3D)" as Output showed "-object-object- (not available)" and "Not saved: Run general
// display is invalid", so no app could run. The screens and the provider are the reporter's: a DELL primary, and an SR
// display that is a 2D screen and a 3D display provider.
async function srDisplayPanel(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'provider-choice' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await copyPanelRuntimeModules(repo); await fs.mkdir(path.join(project, 'dist'), { recursive: true }); await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port }), core = panel.panel as any;
  const screen = (index: number, name: string, letter: string) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name, primary: !index, width: 3840, height: 2160, targetKey: letter.repeat(64) });
  core.monitors = async () => [screen(0, 'DELL U2723QE', 'a'), screen(1, 'SR Display GB', 'b')];
  core.nativeProviders = async () => ({ providers: [{ name: 'sr-display', role: 'display', builtin: false, path: null, version: '1', description: 'SR display', screenName: 'SR Display GB', displayMode: '3D' }], error: null, rejected: [] });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  return { panel, core, client: runSettingsClient(panel.url) };
}

const drop = `document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')`;
const label = `${drop}?.querySelector('.ds-option-label')?.textContent`;
// The dropdown draws its spinner for these, as design-system.css does.
const idle = `!${drop}?.matches('[aria-busy="true"], :has([aria-busy="true"])')`;
const start = `document.querySelector('#run-dock button:not([data-run-pause])')`;

test('a display provider chosen in Output is saved by its name, shown by its name and offers Play', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { panel, client } = await srDisplayPanel(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    await navigate(panel.url, `!!document.querySelector('#component-settings [name="display"]')`);
    await until(`${label}==='DELL U2723QE'&&${idle}`);
    await evaluate(`${drop}.querySelector('.dropdown-btn').click()`);
    const option = `[...document.querySelectorAll('[role="option"]')].find(e=>e.offsetParent&&e.textContent.trim()==='SR Display GB (3D)')`;
    await until(`!!${option}`); await evaluate(`${option}.click()`);
    const saved = async () => (await client.view('sample')).values.general?.display;
    for (let i = 0; i < 100 && await saved() !== 'provider:sr-display'; i++) await sleep(30);
    assert.equal(await saved(), 'provider:sr-display', `the provider is saved by its name; the page shows ${await evaluate(`JSON.stringify([${label}, document.querySelector('.ds-toasts')?.textContent])`)}`);
    await until(`${label}==='SR Display GB (3D)'&&${idle}`);
    await until(`${start}?.disabled===false && ${start}.dataset.tooltip==='Start'`);
    await navigate(`${panel.url}?again`, `!!document.querySelector('#component-settings [name="display"]')`);
    await until(`${label}==='SR Display GB (3D)'&&${idle}`);
  });
});

// The refused choice the reporter saw kept its spinner. A refusal that comes while the field is busy puts the saved Output
// back and ends the spinner.
test('a refused Output choice shows the saved Output again without its spinner', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { panel, core, client } = await srDisplayPanel(t);
  const edit = core.runSettings.edit.bind(core.runSettings);
  const held: { refuse?: () => void } = {};
  core.runSettings.edit = (app: unknown, body: any) => body?.action === 'write'
    ? new Promise((_, reject) => { held.refuse = () => reject(new HttpError(400, 'Run general display is invalid')); })
    : edit(app, body);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    await navigate(panel.url, `!!document.querySelector('#component-settings [name="display"]')`);
    await until(`${label}==='DELL U2723QE'&&${idle}`);
    const before = (await client.view('sample')).values;
    await evaluate(`${drop}.querySelector('.dropdown-btn').click()`);
    const option = `[...document.querySelectorAll('[role="option"]')].find(e=>e.offsetParent&&e.textContent.trim()==='SR Display GB (3D)')`;
    await until(`!!${option}`); await evaluate(`${option}.click()`);
    await until(`${label}==='SR Display GB (3D)'&&!(${idle})`);
    for (let i = 0; i < 100 && !held.refuse; i++) await sleep(30);
    held.refuse!();
    await until(`document.querySelector('.ds-toasts')?.textContent.includes('Run general display is invalid')`);
    await until(`${label}==='DELL U2723QE'&&${idle}`);
    assert.deepEqual((await client.view('sample')).values, before, 'nothing was saved in its place');
    await until(`${start}?.disabled===false && ${start}.dataset.tooltip==='Start'`);
  });
});
