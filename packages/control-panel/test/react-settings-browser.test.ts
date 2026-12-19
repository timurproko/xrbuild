// Intent (the React foundation task): React-owned subtrees are left alone by the design-system enhancers, and the
// Settings card follows its section registry: tabs, saved order, remembered tab, collapse and a section registered later.
// Runs in a real browser against the design gallery's preview pages, which draw the real components with sample data.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

const skip = !process.env.XRB_TEST_BROWSER;

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'react-settings' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
async function open({ navigate, evaluate }: Browser, url: string) {
  await navigate(url, "document.documentElement.dataset.fixtureReady === 'true'");
  // Enhancers run on the next frames; the page is settled once they had their turn.
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

test('design-system enhancers rewrite plain markup but leave a React root alone, and an island inside it is plain markup again', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, `${base}/design-system/react-blocks.html?state=fields`);
    const sample = `<select name="pick"><option value="a">A</option></select><input type="number" name="count" value="1"><span class="probe" title="Hint"></span><p class="xrb-help probe-help">no full stop</p><span class="probe-icon" data-xrb-icon="folder"></span><div class="probe-tabs" role="tablist"><button type="button" role="tab" class="xrb-tab" aria-selected="true">One</button></div>`;
    // The panel installs these two enhancers on its own pages; the preview page installs the rest.
    await evaluate(`import('/design-system.js').then(system => { system.enhanceSelects(document); system.enhanceHelpText(document); })`);
    await evaluate(`(() => {
      const root = document.querySelector('[data-react-root]');
      for (const [id, parent] of [['outside', document.body], ['inside', root], ['island', root]]) {
        const box = document.createElement('div'); box.id = id; box.innerHTML = ${JSON.stringify(sample)};
        if (id === 'island') box.setAttribute('data-react-island', '');
        parent.append(box);
      }
    })()`);
    await sleep(400);
    const read = (id: string) => evaluate(`(() => { const box = document.getElementById(${JSON.stringify(id)});
      return { select: !!box.querySelector(':scope > select:not([hidden])'), stepper: !!box.querySelector('.xrb-number-control'), tipMoved: box.querySelector('.probe').hasAttribute('data-xrb-tooltip-title'), help: box.querySelector('.probe-help').textContent, icon: !!box.querySelector('.probe-icon svg'), tabs: box.querySelector('.probe-tabs').hasAttribute('data-xrb-tabs-enhanced') }; })()`);
    assert.deepEqual(await read('outside'), { select: false, stepper: true, tipMoved: true, help: 'No full stop.', icon: true, tabs: true }, 'plain markup is enhanced');
    assert.deepEqual(await read('inside'), { select: true, stepper: false, tipMoved: false, help: 'no full stop', icon: false, tabs: false }, 'a React root is left as it is');
    assert.deepEqual(await read('island'), { select: false, stepper: true, tipMoved: true, help: 'No full stop.', icon: true, tabs: true }, 'an island inside a root is enhanced');
  });
});

test('the Settings card draws its tabs and panels from the registry, in order, with the App card after them and a dot where attention is needed', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, `${base}/design-system/react-settings.html?state=attention`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`), ['general', 'mouse', 'hands', 'debug', 'render']);
    assert.deepEqual(await evaluate(`import('/react/registry.ts').then(registry => registry.sectionKeys())`), ['general', 'mouse', 'hands', 'debug', 'render'], 'the registry is the one list of sections');
    assert.equal(await evaluate(`document.querySelector('.component-settings-card + .app-settings-card [data-settings-library], .component-settings-card + .app-settings-card h2') !== null`), true, 'App is a card of its own after Settings, not a tab');
    for (let i = 0; i < 50 && !(await evaluate(`!!document.querySelector('#settings-tab-hands').dataset.dot`)); i++) await sleep(50);
    assert.equal(await evaluate(`document.querySelector('#settings-tab-hands').dataset.dot`), 'warning');
    assert.equal(await evaluate(`document.querySelector('#settings-tab-debug').dataset.dot ?? null`), null);
    assert.equal(await evaluate(`[...document.querySelectorAll('#settings-sections > [data-settings-section]')].map(section => section.id === 'settings-section-' + section.dataset.settingsSection).every(Boolean)`), true);
    // A section registered later adds its tab and its panel.
    await evaluate(`import('/react/registry.ts').then(registry => registry.registerSection({ key: 'extra', title: 'Extra', when: () => true, Component: () => null }))`);
    await sleep(200);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.textContent.trim())`), ['General', 'Mouse', 'Hands', 'Debug', 'Render', 'Extra']);
    assert.equal(await evaluate(`document.querySelector('#settings-tab-extra').getAttribute('aria-controls')`), 'settings-section-extra');
    assert.equal(await evaluate(`!!document.querySelector('#settings-section-extra h2')`), true);
  });
});

test('the Settings card remembers its tab and its collapse, and keeps a dragged order that the panels follow', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    await open(browser, `${base}/design-system/react-settings.html?state=compact`);
    const visible = () => evaluate(`[...document.querySelectorAll('#settings-sections > [data-settings-section]')].filter(section => !section.hidden).map(section => section.dataset.settingsSection)`);
    assert.deepEqual(await visible(), ['general']);
    await evaluate(`document.querySelector('#settings-tab-debug').click()`);
    assert.deepEqual(await visible(), ['debug']);
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsTab')`), 'debug');
    // Arrow keys select the next tab and focus it.
    await evaluate(`document.querySelector('#settings-tab-debug').focus()`);
    // A moved tab keeps keyboard focus into the last place too: React would append it after the strip's underline.
    const altArrow = async (key: string, windowsVirtualKeyCode: number) => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode, modifiers: 1 });
      await sleep(200);
    };
    const tabOrder = `[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`;
    await altArrow('ArrowRight', 39);
    assert.deepEqual(await evaluate(tabOrder), ['general', 'mouse', 'hands', 'render', 'debug']);
    assert.equal(await evaluate(`document.activeElement.id`), 'settings-tab-debug', 'focus stays on the tab moved into the last place');
    await altArrow('ArrowLeft', 37);
    assert.deepEqual(await evaluate(tabOrder), ['general', 'mouse', 'hands', 'debug', 'render']);
    assert.equal(await evaluate(`document.activeElement.id`), 'settings-tab-debug', 'focus stays on the tab moved back');
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.deepEqual(await visible(), ['render']);
    // Alt+ArrowLeft moves the focused tab before its neighbour and saves the order.
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    await sleep(200);
    const order = `[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`;
    assert.deepEqual(await evaluate(order), ['general', 'mouse', 'hands', 'render', 'debug']);
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('xrb.tabOrder.' + location.pathname + '|Settings sections'))`), ['general', 'mouse', 'hands', 'render', 'debug']);
    // The chevron expands every section, in the same order, and the choice is kept.
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), false);
    assert.deepEqual(await visible(), ['general', 'mouse', 'hands', 'render', 'debug']);
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsCollapsed')`), '0');
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), true);
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsCollapsed')`), '1');
  });
});
