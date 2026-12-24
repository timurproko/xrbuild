import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

const volume = { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 100, step: 1, default: 60, control: 'slider', unit: '%' };
const balance = { ...volume, id: 'balance', label: 'Balance', default: 50 };
const controls = [
  { tab: 'mouse', name: 'cursorScale', initial: 1, step: 1.1, partial: '2', typed: '2.3', external: 3, next: 3.1 },
  { tab: 'app', name: 'appSettings.volume', initial: 60, step: 61, partial: '7', typed: '73', external: 80, next: 81 },
];
for (const { tab, name, initial, step, partial, typed, external, next } of controls) {
  const mouse = tab === 'mouse';
  // The App card is always visible below Settings; only Scale needs a section selected.
  const showControl = mouse ? `document.querySelector('.settings-section-tabs [data-tab="mouse"]').click()`
    : `document.querySelector('.app-settings-card').scrollIntoView({ block: 'nearest', behavior: 'instant' })`;
  const number = `document.querySelector('[name="${name}"]')`;
  const slider = `document.querySelector('[${mouse ? 'data-cursor-scale-range' : 'data-app-setting-range'}]')`;
  const up = `${number}.closest('.xrb-number-control').querySelector('[data-number-step="up"]').click()`;
  test(`${name}: a generic refusal restores only the failed row while Balance is being edited`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
    const f = await componentSettingsFixture(t, { launcher: { appSettings: [volume, balance] } });
    const client = runSettingsClient(f.server.url);
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (js: string) => {
        for (let i = 0; i < 160; i++) { if (await evaluate(js)) return; await sleep(40); }
        assert.fail(js);
      };
      const other = `document.querySelector('[name="appSettings.balance"]')`;
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`${number}?.value === '${initial}' && ${other}?.value === '50' && !!document.querySelector('.cursor-preview img') && document.body.dataset.panelLoaded !== undefined`);
      await evaluate(showControl);
      await evaluate(`(() => {
        const actual = window.fetch;
        let first = true;
        window.fetch = async (url, init) => {
          if (init?.method === 'PUT' && first && url === '/api/projects/launcher/${mouse ? 'portable-run' : 'manifest'}') {
            first = false;
            await new Promise(resolve => { window.refuse = resolve; });
            return Response.json({ error: 'Slider refused' }, { status: 400 });
          }
          if (init?.method === 'PUT' && url === '/api/projects/launcher/manifest' && !window.releaseBalance) {
            await new Promise(resolve => { window.releaseBalance = resolve; });
          }
          return actual(url, init);
        };
      })()`);
      await evaluate(up);
      await until(`!!window.refuse && ${number}.value === '${step}'`);
      await evaluate(`${other}.focus(); ${other}.select()`);
      await send('Input.insertText', { text: '75' });
      await evaluate('window.refuse()');
      await until(`document.body.textContent.includes('Slider refused')`);
      assert.deepEqual(await evaluate(`[${number}.value, ${slider}.value, document.activeElement === ${other}, ${other}.value,
        ${other}.closest('.app-setting-range-row').querySelector('[type=range]').value,
        ${other}.closest('.app-setting-range-row').querySelector('[type=range]').getAttribute('aria-valuetext')]`),
        [String(initial), String(initial), true, '75', '75', '75%']);
      if (!mouse) assert.equal(await evaluate(`${slider}.getAttribute('aria-valuetext')`), '60%');
      await evaluate(`${other}.blur()`);
      await until('!!window.releaseBalance');
      await evaluate(`${up}; window.releaseBalance()`);
      for (let i = 0; i < 120; i++) {
        const values = (await f.get()).manifest.appSettingValues;
        const retried = mouse ? (await client.view('launcher')).values.mouse?.cursorScale : values?.volume;
        if (values?.balance === 75 && retried !== undefined) { assert.equal(retried, step); return; }
        await sleep(40);
      }
      assert.fail('Balance and the retried step should both persist');
    });
  });

  for (const exit of ['revert then Tab', 'invalid then Tab', 'click'] as const) {
    test(`${name}: ${exit} applies the deferred refresh to the whole form`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
      const music = { id: 'music', label: 'Music', type: 'toggle', default: true };
      const f = await componentSettingsFixture(t, { launcher: { appSettings: [volume, balance, music] } });
      const client = runSettingsClient(f.server.url);
      if (mouse) await client.choose('launcher', { mouse: { cursor: 'system', cursorScale: initial } });
      await withBrowser(async ({ navigate, evaluate, send }) => {
        const until = async (js: string) => {
          for (let i = 0; i < 160; i++) { if (await evaluate(js)) return; await sleep(40); }
          assert.fail(js);
        };
        const other = `document.querySelector('[name="appSettings.balance"]')`;
        const stepper = (field: string) => `${field}.closest('.xrb-number-control').querySelector('[data-number-step="up"]')`;
        await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
        await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
        await until(`${number}?.value === '${initial}' && ${other}?.value === '50' && !!document.querySelector('.cursor-preview img') && document.body.dataset.panelLoaded !== undefined`);
        if (mouse) await until(`document.querySelector('[name="cursor"]')?.value === 'system'`);
        await evaluate(`${showControl}; ${number}.focus(); ${number}.select()`);
        await send('Input.insertText', { text: partial });
        if (mouse) {
          // The sidebar redraw does not tell us when the panel has consumed the separate portable Run update.
          await evaluate(`window.runSettingsRefreshed = false; document.addEventListener('run-settings-shown', event => {
            if (event.detail.id === 'launcher') window.runSettingsRefreshed = true;
          })`);
          await client.choose('launcher', { mouse: { cursor: 'ring', cursorScale: external } });
          await until('window.runSettingsRefreshed');
        }
        const p = await f.get();
        const appSettingValues = { volume: 80, balance: 75, music: false };
        const result = await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, appSettingValues }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
        assert.equal(result.status, 200);
        await evaluate(`window.oldRow = document.querySelector('#projects [data-id="launcher"]'); void 0`);
        f.server.hub.send('projects-changed', {});
        await until('!window.oldRow.isConnected');
        assert.deepEqual(await evaluate(`[document.activeElement === ${number}, ${number}.value]`), [true, partial]);
        await evaluate(`${number}.select()`);
        await send('Input.insertText', { text: exit === 'invalid then Tab' ? '101' : String(initial) });
        if (exit === 'click') {
          // Press before blur, release after it: replacing the pressed button would drop the click.
          const { x, y } = await evaluate(`(() => { const b = ${stepper(mouse ? number : other)}; b.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
          await sleep(60);
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        } else {
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        }
        await until(`document.querySelector('[name="appSettings.music"]')?.checked === false`);
        if (exit !== 'click') {
          assert.equal(await evaluate(`document.activeElement === ${stepper(number)}`), true);
          assert.deepEqual(await evaluate(`[${number}.value, ${slider}.value, ${other}.value,
            ${other}.closest('.app-setting-range-row').querySelector('[type=range]').value,
            ${other}.closest('.app-setting-range-row').querySelector('[type=range]').getAttribute('aria-valuetext')]`),
            [String(external), String(external), '75', '75', '75%']);
          await evaluate(`${stepper(other)}.click()`);
        }
        const steppedScale = mouse && exit === 'click';
        for (let i = 0; i < 120; i++) {
          const values = (await f.get()).manifest.appSettingValues;
          const savedMouse = mouse ? (await client.view('launcher')).values.mouse : null;
          if (steppedScale ? savedMouse?.cursorScale !== external : values.balance !== 75) {
            assert.deepEqual(values, { ...appSettingValues, balance: steppedScale ? 75 : 76 });
            if (mouse) assert.deepEqual(savedMouse, { cursor: 'ring', cursorScale: steppedScale ? next : external });
            return;
          }
          await sleep(40);
        }
        assert.fail('the step should persist against the refreshed values');
      });
    });
  }

  for (const scenario of ['idle refusal', 'stepper retry', 'live refusal after redraw', 'invalid after refresh', 'unchanged after refresh', 'Tab after reverting'] as const) {
    test(`${name}: ${scenario} while editing the number`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
      const f = await componentSettingsFixture(t, { launcher: { appSettings: [volume] } });
      const client = runSettingsClient(f.server.url);
      const live = scenario === 'live refusal after redraw', refreshDuringEdit = scenario.endsWith('after refresh');
      const route = live ? 'runtime-settings' : mouse ? 'portable-run' : 'manifest';
      const runner = f.server.panel.runner, idle = runner.state();
      if (live) {
        (runner as any).s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
        t.after(() => { (runner as any).s = idle; });
      }
      await withBrowser(async ({ navigate, evaluate, send }) => {
        const until = async (js: string) => {
          for (let i = 0; i < 160; i++) { if (await evaluate(js)) return; await sleep(40); }
          assert.fail(js);
        };
        const type = async (text: string) => {
          await evaluate(`${number}.focus(); ${number}.select()`);
          await send('Input.insertText', { text });
        };
        const tabToStepper = async () => {
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          assert.equal(await evaluate(`document.activeElement === ${number}.closest('.xrb-number-control').querySelector('[data-number-step="up"]')`), true, 'Tab reaches the up stepper');
        };
        const refresh = async () => {
          await evaluate(`window.oldRow = document.querySelector('#projects [data-id="launcher"]'); void 0`);
          f.server.hub.send('projects-changed', {});
          await until('!window.oldRow.isConnected');
        };
        await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]')`);
        await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
        await until(`${number}?.value === '${initial}' && !!document.querySelector('.cursor-preview img') && document.body.dataset.panelLoaded !== undefined && !!document.querySelector('[data-run-locked]') === ${live}`);
        await evaluate(showControl);
        await evaluate(`(() => {
          const actual = window.fetch;
          window.writes = [];
          window.fetch = async (url, init) => {
            if (init?.method === 'PUT' && url === '/api/projects/launcher/${route}') {
              const body = JSON.parse(init.body);
              const values = body.values ?? body.manifest ?? body;
              writes.push(values.mouse?.cursorScale ?? values.cursor?.cursorScale ?? values.appSettings?.volume ?? values.appSettingValues?.volume);
              if (${!refreshDuringEdit} && writes.length === 1) {
                await new Promise(resolve => { window.refuse = resolve; });
                const fields = ${!mouse && scenario === 'stepper retry'} ? [{ field: 'appSettingValues.volume', message: 'Slider refused' }] : [];
                return Response.json({ error: 'Slider refused', fields }, { status: 400 });
              }
              const response = await actual(url, init);
              window.saved = response.ok;
              return response;
            }
            return actual(url, init);
          };
        })()`);
        if (scenario === 'Tab after reverting') {
          await type(partial);
          await type(String(initial));
          await tabToStepper();
          assert.deepEqual(await evaluate(`[${number}.value, ${slider}.value, writes]`), [String(initial), String(initial), []]);
          return;
        }
        if (refreshDuringEdit) {
          await type(partial);
          if (mouse) await client.choose('launcher', { mouse: { cursorScale: external } });
          else {
            const p = await f.get();
            const result = await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, appSettingValues: { volume: external } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
            assert.equal(result.status, 200);
          }
          await refresh();
          assert.deepEqual(await evaluate(`[document.activeElement === ${number}, ${number}.value, writes]`), [true, partial, []]);
          await type(scenario === 'invalid after refresh' ? '101' : String(initial));
          await tabToStepper();
          await until(`${number}.value === '${external}' && ${slider}.value === '${external}'`);
          await evaluate(up);
          await until('window.saved');
          assert.deepEqual(await evaluate('writes'), [next]);
          return;
        }
        await evaluate(up);
        await until('!!window.refuse');
        if (scenario === 'stepper retry') {
          await evaluate('window.refuse()');
          await until(`document.body.textContent.includes('Slider refused') && ${number}.value === '${initial}'`);
          if (!mouse) assert.equal(await evaluate(`${number}.getAttribute('aria-invalid')`), 'true');
          await evaluate(up);
          await until('window.saved');
          assert.deepEqual(await evaluate('writes'), [step, step]);
          assert.equal(await evaluate(`!!${number}.closest('.xrb-field-label').querySelector('[aria-invalid="true"], .field-error')`), false);
          return;
        }
        if (live) {
          await evaluate(`window.oldSlider = ${slider}; void 0`);
          await refresh();
          await until('!window.oldSlider.isConnected');
        }
        const text = live ? partial : typed;
        await type(text);
        await evaluate('window.refuse()');
        await until(`document.body.textContent.includes('Slider refused')`);
        assert.deepEqual(await evaluate(`[document.activeElement === ${number}, ${number}.value, ${slider}.value, writes]`), [true, text, String(initial), [step]]);
        if (!mouse) assert.equal(await evaluate(`${slider}.getAttribute('aria-valuetext')`), `${initial}%`);
        await type(typed);
        await evaluate(`${number}.blur()`);
        await until('window.saved');
        assert.deepEqual(await evaluate('writes'), [step, Number(typed)]);
        assert.equal(await evaluate(`${number}.hasAttribute('aria-invalid')`), false);
      });
    });
  }
}
