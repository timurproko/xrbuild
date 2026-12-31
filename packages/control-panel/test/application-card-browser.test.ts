// The settings-card requests keep Sync render with tracking in Render and name the App card App in both expanded and compact views.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { once } from 'node:events';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient, runSettingsRead } from './run-settings.client.ts';

const appSettings = [
  { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
  { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, control: 'slider', unit: '%', default: 60 },
  { id: 'soundEffects', label: 'Sound effects', type: 'toggle', default: true },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
];
const appSettingSections = [{ label: 'Sound', settings: ['masterVolume', 'soundEffects', 'music'] }];

test('Runtime and App label their first tabs, omit first-section headings, and keep settings behavior', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { name: 'Sample', inputs: ['mouse', 'keyboard'], appSettings, appSettingSections } });
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const client = runSettingsClient(f.server.url);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 914, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    const capture = async (state: string) => {
      const proof = process.env.XRB_PROOF_DIR;
      if (!proof) return;
      await evaluate(`(async () => { await document.fonts.ready; document.querySelector('.app-settings-card').scrollIntoView({ block: 'center' }); })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, `app-title-${state}.png`), Buffer.from(data, 'base64'));
    };
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(message);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.removeItem('panel.appSettingsCollapsed'); localStorage.removeItem('panel.applicationCollapsed')`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#act-frameGovernor') && !!document.querySelector('.app-settings-card [name="appSettings.music"]') && ${runSettingsRead('launcher')}`, 'both cards drawn');

    // Each switch's visible word beside it: the stylesheet shows the one for its position.
    const word = (input: string) => `[...document.querySelector(${JSON.stringify(input)}).closest('.ds-switch').children].filter(e => e !== document.querySelector(${JSON.stringify(input)}) && e.getClientRects().length).map(e => e.textContent).join('|')`;
    assert.deepEqual(await evaluate(`[document.querySelector('#component-settings-title').textContent, document.querySelector('#app-settings-title').textContent]`), ['Other', 'App']);
    await capture('expanded');

    // Sync render with tracking sits in Render under the rendering dropdowns, not in General, and saves the same Run value.
    assert.deepEqual(await evaluate(`[document.querySelector('#act-frameGovernor').closest('[data-settings-section]').dataset.settingsSection, document.querySelector('#settings-run-frame-governor-label').textContent]`), ['render', 'Sync render with tracking']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="general"] [data-run-param]')].map(e => e.dataset.runParam)`), ['display', 'inputs', 'fullscreen', 'flat']);
    assert.equal(await evaluate(word('#act-frameGovernor')), 'On');
    await evaluate(`document.querySelector('#act-frameGovernor').click()`);
    for (let i = 0; i < 100 && (await client.view('launcher')).values.general?.frameGovernor !== false; i++) await sleep(30);
    assert.equal((await client.view('launcher')).values.general.frameGovernor, false, 'switched off, Sync render with tracking saves the frame-rate governor off');
    assert.equal(await evaluate(word('#act-frameGovernor')), 'Off');
    assert.deepEqual(await evaluate(`[${word('#act-fullscreen')}, ${word('#act-flat')}]`), ['Off', 'Perspective'], 'Camera keeps its own label');

    // The title labels the first section; Sound, UI Kit and AI need their own headings.
    const sections = () => evaluate(`[...document.querySelectorAll('#app-sections > [data-app-section]')].map(s => [s.querySelector('h3')?.textContent ?? null, s.getClientRects().length > 0, [...s.querySelectorAll('[name^="appSettings."]')].map(i => i.name.slice(12))])`);
    assert.deepEqual(await sections(), [[null, true, ['layout']], ['Sound', true, ['masterVolume', 'soundEffects', 'music']], ['UI Kit', true, []], ['AI', true, []]]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="general"] h2, [data-settings-section="general"] h3')].map(h => h.textContent)`), ['Display'], 'Other is first and takes the title, so Display shows its own heading');
    assert.deepEqual(await evaluate(`[${word('[name="appSettings.soundEffects"]')}, ${word('[name="appSettings.music"]')}]`), ['On', 'On']);
    await evaluate(`document.querySelector('[name="appSettings.music"]').click()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.music !== false; i++) await sleep(30);
    assert.deepEqual((await f.get()).manifest.appSettingValues, { music: false }, 'a Sound setting saves like any app setting');
    assert.deepEqual((await f.get()).manifest.appSettingSections, appSettingSections, 'saving keeps the sections');
    await until(`${word('[name="appSettings.music"]')} === 'Off'`, 'Music says Off');

    // The folded Runtime tab names its first section after its card, while expanded content has no General heading.
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    await until(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`, 'Runtime folds');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(tab => tab.textContent)[0]`), 'Other');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="general"] h2, [data-settings-section="general"] h3')].map(h => h.textContent)`), []);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    await until(`!document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`, 'Runtime expands');

    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    await until(`document.querySelector('.app-settings-card').hasAttribute('data-collapsed')`, 'App folds');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.app-section-tabs [role="tab"]')].map(tab => tab.textContent)`), ['App', 'Sound', 'UI Kit', 'AI']);
    await capture('collapsed');
    await evaluate(`document.querySelector('#app-tab-own-sound').click()`);
    await until(`document.querySelector('#app-tab-own-sound').getAttribute('aria-selected') === 'true'`, 'Sound selected');
    // Folded, AI's panel drops its own heading (its actions move to the card heading); its tab labels it instead.
    assert.deepEqual((await sections()).map(([title, shown]: [string, boolean]) => [title, shown]), [[null, false], ['Sound', true], ['UI Kit', false], [null, false]]);
    assert.deepEqual(await evaluate(`(() => { const s = document.querySelector('#app-section-ai'); return [s.getAttribute('role'), s.getAttribute('aria-labelledby'), document.getElementById(s.getAttribute('aria-labelledby'))?.textContent]; })()`), ['tabpanel', 'app-tab-ai', 'AI']);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), false);
  });
});

// The live comparison belongs to one desktop process, never to the saved Run choice or the next launch.
test('Sync render with tracking follows host confirmation, survives a reload and returns to the saved value at Stop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server, request, local } = await componentSettingsFixture(t, { launcher: { name: 'Viewer', inputs: ['mouse', 'keyboard'] } });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const runner = server.panel.runner, client = runSettingsClient(server.url);
  await client.choose('launcher', { general: { frameGovernor: true } });
  const saved = await client.view('launcher');
  // Exercise the real child pipe and status parser without requiring a window or a camera in the browser gate.
  const child = path.join(local, 'desktop.cjs');
  await fs.writeFile(child, `
    const report = enabled => console.log('@status ' + JSON.stringify({ frameGovernor: enabled, pageFpsCap: 60, handState: 'off', hands: 0, handsHz: 0 }));
    if (!process.argv.includes('--governor-control=stdin')) process.exit(1);
    process.stdin.setEncoding('utf8').on('data', command => {
      if (command !== '0' && command !== '1') process.exit(2);
      report(command === '1');
    });
    report(true);
  `);
  const signal = AbortSignal.timeout(45000);
  try {
    await runner.start({ projectId: 'launcher', mode: 'built', projectDir: local, entryDir: local, hostExe: process.execPath, hostArgs: [child] });
    while (!runner.state().status) await once(runner, 'status', { signal });
    const { capture, pid } = runner.state(), runEpoch = capture!.epoch;
    const post = (projectId: string, epoch: string, enabled: unknown) => request('POST', '/api/run/frame-governor', { projectId, runEpoch: epoch, enabled });
    assert.equal((await post('launcher', runEpoch, 'off')).status, 400);
    assert.equal((await post('plain', runEpoch, false)).status, 409);
    assert.equal((await post('launcher', 'retired', false)).status, 409);
    await withBrowser(async ({ navigate, evaluate }) => {
      const field = `document.querySelector('#act-frameGovernor')`;
      const open = async () => {
        // The bundled app may be selected initially. The local project loads its own settings only after selection.
        await navigate(server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
      };
      const expectSwitch = async (enabled: boolean, running = true) => {
        const value = await evaluate(`new Promise(resolve => {
          const end = performance.now() + 5000;
          function sample() {
            const el = ${field};
            if (el && ${runSettingsRead('launcher')} && !el.disabled && el.checked === ${enabled} && el.hasAttribute('data-governor-run') === ${running}) resolve(el.checked);
            else if (performance.now() > end) resolve(null);
            else requestAnimationFrame(sample);
          }
          sample();
        })`);
        assert.equal(value, enabled, 'Render shows the applied value and unlocks the switch');
      };
      await open();
      await expectSwitch(true);
      // Digits on the pipe would read as Off or On to such a host, so its steppers stay greyed.
      assert.equal(await evaluate(`document.querySelector('#settings-frameGovernorMinFps').disabled`), true, 'a host that does not report stepper values cannot take them');
      await evaluate(`document.querySelector('#settings-tab-render').click()`);
      for (const enabled of [false, true, false]) {
        const changed = once(runner, 'status', { signal });
        await evaluate(`${field}.click()`);
        await changed;
        await expectSwitch(enabled);
        assert.deepEqual([runner.state().pid, runner.state().status?.frameGovernor], [pid, enabled]);
      }
      await open();
      await expectSwitch(false);
      await runner.stop(500);
      await expectSwitch(true, false);
    });
    assert.equal((await post('launcher', runEpoch, false)).status, 409);
    const after = await client.view('launcher');
    assert.deepEqual([after.values, after.workingRevision, after.choice], [saved.values, saved.workingRevision, saved.choice]);
  } finally { if (runner.busy) await runner.stop(500); }
});

// Intent: the owner wants to try Sync render variants quickly, so its steppers reach the running desktop app and nothing is saved.
test('Sync render with tracking steppers change a running desktop app and return to the saved values at Stop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server, request, local } = await componentSettingsFixture(t, { launcher: { name: 'Viewer', inputs: ['mouse', 'keyboard'] } });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const runner = server.panel.runner, client = runSettingsClient(server.url);
  await client.choose('launcher', { general: { frameGovernor: true, frameGovernorMinFps: 30, frameGovernorTargetHz: 45, frameGovernorStepFps: 15 } });
  const saved = await client.view('launcher');
  // The host's side of the pipe as native/host/src/main.cpp reads it: complete "t<render target>,<tracking target>,<step>" lines.
  const child = path.join(local, 'desktop.cjs');
  await fs.writeFile(child, `
    let tuning = { frameGovernorMinFps: 30, frameGovernorTargetHz: 45, frameGovernorStepFps: 15 }, pending = '';
    const report = () => console.log('@status ' + JSON.stringify({ frameGovernor: true, pageFpsCap: 60, ...tuning, handState: 'off', hands: 0, handsHz: 0 }));
    process.stdin.setEncoding('utf8').on('data', data => {
      pending += data;
      for (let end; (end = pending.indexOf('\\n')) >= 0; pending = pending.slice(end + 1)) {
        const line = /^t(\\d+),(\\d+),(\\d+)$/.exec(pending.slice(0, end));
        if (!line) process.exit(2);
        tuning = { frameGovernorMinFps: Number(line[1]), frameGovernorTargetHz: Number(line[2]), frameGovernorStepFps: Number(line[3]) };
        report();
      }
    });
    report();
  `);
  const signal = AbortSignal.timeout(45000);
  try {
    await runner.start({ projectId: 'launcher', mode: 'built', projectDir: local, entryDir: local, hostExe: process.execPath, hostArgs: [child] });
    while (!runner.state().status) await once(runner, 'status', { signal });
    const { capture, pid } = runner.state();
    const post = (tuning: object) => request('POST', '/api/run/frame-governor', { projectId: 'launcher', runEpoch: capture!.epoch, tuning });
    assert.equal((await post({ frameGovernorMinFps: 47, frameGovernorTargetHz: 45, frameGovernorStepFps: 15 })).status, 400, 'a value the stepper cannot hold');
    assert.equal((await post({ frameGovernorMinFps: 45, frameGovernorTargetHz: 45 })).status, 400, 'some values without the rest');
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // At this width the old Tracking target, fps and Render target, fps labels took two lines each.
      await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
      const lowest = `document.querySelector('#settings-frameGovernorMinFps')`, target = `document.querySelector('#settings-frameGovernorTargetHz')`;
      const step = `document.querySelector('#settings-frameGovernorStepFps')`;
      const shows = async (expected: [string, string, string], running = true) => {
        const value = await evaluate(`new Promise(resolve => {
          const end = performance.now() + 5000;
          function sample() {
            const a = ${lowest}, b = ${target}, c = ${step};
            if (a && b && c && !a.disabled && a.hasAttribute('data-governor-run') === ${running} && a.value === '${expected[0]}' && b.value === '${expected[1]}' && c.value === '${expected[2]}') resolve([a.value, b.value, c.value]);
            else if (performance.now() > end) resolve(a && b && c ? [a.value, b.value, c.value, a.disabled] : null);
            else requestAnimationFrame(sample);
          }
          sample();
        })`);
        assert.deepEqual(value, expected, 'Render shows the values the run applied');
      };
      const type = async (field: string, value: string) => {
        const changed = once(runner, 'status', { signal });
        await evaluate(`(() => { const n = ${field}; n.value = '${value}'; n.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await changed;
      };
      await navigate(server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
      await shows(['30', '45', '15']);
      await evaluate(`document.querySelector('#settings-tab-render').click()`);
      // Asked for: the row reads Render, then Tracking, then Rate step, and each label fits on one line.
      const labels = await evaluate(`document.fonts.ready.then(() => new Promise(resolve => {
        const end = performance.now() + 5000;
        function sample() {
          if (!document.querySelector('.adaptive-fps-settings')?.getClientRects().length && performance.now() < end) { requestAnimationFrame(sample); return; }
          resolve([...document.querySelectorAll('.adaptive-fps-settings .governor-steppers [id$="-label"]')].map(label => {
            const text = document.createRange(); text.selectNodeContents(label);
            return [label.textContent, new Set([...text.getClientRects()].map(line => Math.round(line.top))).size];
          }));
        }
        sample();
      }))`);
      assert.deepEqual(labels, [['Render, fps', 1], ['Tracking, fps', 1], ['Rate step, fps', 1]]);
      await type(lowest, '45');
      await shows(['45', '45', '15']);
      await type(target, '55');
      await shows(['45', '55', '15']);
      await type(step, '5');
      await shows(['45', '55', '5']);
      const status = runner.state().status;
      assert.deepEqual([runner.state().pid, status?.frameGovernorMinFps, status?.frameGovernorTargetHz, status?.frameGovernorStepFps], [pid, 45, 55, 5]);
      await runner.stop(500);
      await shows(['30', '45', '15'], false);
    });
    const after = await client.view('launcher');
    assert.deepEqual([after.values, after.workingRevision, after.choice], [saved.values, saved.workingRevision, saved.choice]);
  } finally { if (runner.busy) await runner.stop(500); }
});
