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
  await navigate(url, url.includes('/design?') ? "!!document.querySelector('.design-page') && !document.querySelector('[data-page-pending]')" : "document.documentElement.dataset.fixtureReady === 'true'");
  // Enhancers run on the next frames; the page is settled once they had their turn.
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

test('design-system enhancers rewrite plain markup but leave a React root alone, and an island inside it is plain markup again', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, `${base}/design?page=button`);
    const sample = `<select name="pick"><option value="a">A</option></select><input type="number" name="count" value="1"><span class="probe" title="Hint"></span><p class="ds-help probe-help">no full stop</p><span class="probe-icon" data-ds-icon="folder"></span><div class="probe-tabs" role="tablist"><button type="button" role="tab" class="ds-tab" aria-selected="true">One</button></div>`;
    // The panel installs these two enhancers on its own pages; the preview page installs the rest.
    await evaluate(`import('/design-system/design-system.js').then(system => { system.enhanceSelects(document); system.enhanceHelpText(document); })`);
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
      return { select: !!box.querySelector(':scope > select:not([hidden])'), stepper: !!box.querySelector('.ds-number-control'), tipMoved: box.querySelector('.probe').hasAttribute('data-ds-tooltip-title'), help: box.querySelector('.probe-help').textContent, icon: !!box.querySelector('.probe-icon svg'), tabs: box.querySelector('.probe-tabs').hasAttribute('data-ds-tabs-enhanced') }; })()`);
    assert.deepEqual(await read('outside'), { select: false, stepper: true, tipMoved: true, help: 'No full stop.', icon: true, tabs: true }, 'plain markup is enhanced');
    assert.deepEqual(await read('inside'), { select: true, stepper: false, tipMoved: false, help: 'no full stop', icon: false, tabs: false }, 'a React root is left as it is');
    assert.deepEqual(await read('island'), { select: false, stepper: true, tipMoved: true, help: 'No full stop.', icon: true, tabs: true }, 'an island inside a root is enhanced');
  });
});

test('the Runtime card draws its tabs and panels from the registry, in order, with the Application card after them and a dot where attention is needed', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, `${base}/gallery/fixtures/settings-card.html?state=attention`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`), ['general', 'mouse', 'hands', 'debug', 'render', 'controllers']);
    assert.deepEqual(await evaluate(`import('/features/settings/registry.ts').then(registry => registry.sectionKeys())`), ['main', 'general', 'mouse', 'pointer', 'hands', 'debug', 'render', 'controllers'], 'the registry is the one list of sections');
    assert.equal(await evaluate(`document.querySelector('.component-settings-card + .app-settings-card [data-settings-library], .component-settings-card + .app-settings-card h2') !== null`), true, 'App is a card of its own after Settings, not a tab');
    for (let i = 0; i < 50 && !(await evaluate(`!!document.querySelector('#settings-tab-hands').dataset.dot`)); i++) await sleep(50);
    assert.equal(await evaluate(`document.querySelector('#settings-tab-hands').dataset.dot`), 'warning');
    assert.equal(await evaluate(`document.querySelector('#settings-tab-debug').dataset.dot ?? null`), null);
    assert.equal(await evaluate(`[...document.querySelectorAll('#settings-sections > [data-settings-section]')].map(section => section.id === 'settings-section-' + section.dataset.settingsSection).every(Boolean)`), true);
    // A section registered later adds its tab and its panel.
    await evaluate(`import('/features/settings/registry.ts').then(registry => registry.registerSection({ key: 'extra', title: 'Extra', when: () => true, Component: () => null }))`);
    await sleep(200);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.textContent.trim())`), ['Display', 'Mouse', 'Hands', 'Debug', 'Render', 'Controllers', 'Extra']);
    assert.equal(await evaluate(`document.querySelector('#settings-tab-extra').getAttribute('aria-controls')`), 'settings-section-extra');
    assert.equal(await evaluate(`!!document.querySelector('#settings-section-extra h2')`), true);
  });
});

test('the Runtime card remembers its tab and its collapse, and keeps a dragged order that the panels follow', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    await open(browser, `${base}/gallery/fixtures/settings-card.html?state=compact`);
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
    assert.deepEqual(await evaluate(tabOrder), ['general', 'mouse', 'hands', 'render', 'debug', 'controllers']);
    assert.equal(await evaluate(`document.activeElement.id`), 'settings-tab-debug', 'focus stays on the tab moved into the last place');
    await altArrow('ArrowLeft', 37);
    assert.deepEqual(await evaluate(tabOrder), ['general', 'mouse', 'hands', 'debug', 'render', 'controllers']);
    assert.equal(await evaluate(`document.activeElement.id`), 'settings-tab-debug', 'focus stays on the tab moved back');
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.deepEqual(await visible(), ['render']);
    // Alt+ArrowLeft moves the focused tab before its neighbour and saves the order.
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    await sleep(200);
    const order = `[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`;
    assert.deepEqual(await evaluate(order), ['general', 'mouse', 'hands', 'render', 'debug', 'controllers']);
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('xrb.tabOrder.' + location.pathname + '|Settings sections'))`), ['main', 'general', 'mouse', 'pointer', 'hands', 'render', 'debug', 'controllers']);
    // The chevron expands every section, in the same order, and the choice is kept.
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), false);
    assert.deepEqual(await visible(), ['general', 'mouse', 'hands', 'render', 'debug', 'controllers']);
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsCollapsed')`), '0');
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), true);
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsCollapsed')`), '1');
  });
});

// Intent (the On/Off label lives in the shared switch): a switch with no labels of its own names its state on its right,
// and the word follows a click and a value set by script; a switch with side labels keeps them and shows no On or Off.
test('a switch says On or Off on its right unless it has side labels of its own', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, `${base}/design?page=switch`);
    const words = (name: string) => evaluate(`(() => { const input = document.querySelector('[name="${name}"]'), box = input.getBoundingClientRect();
      return [...input.closest('.ds-switch').children].filter(e => e !== input && e.getClientRects().length).map(e => [e.textContent, e.getBoundingClientRect().left >= box.right]); })()`);
    assert.deepEqual(await words('sample-switch'), [['On', true]]);
    await evaluate(`document.querySelector('[name="sample-switch"]').click()`);
    assert.deepEqual(await words('sample-switch'), [['Off', true]]);
    await evaluate(`document.querySelector('[name="sample-switch"]').checked = true`);
    assert.deepEqual(await words('sample-switch'), [['On', true]], 'a value set by script shows its word too');
    assert.deepEqual(await words('sample-sides'), [['3D', false], ['2D', true]]);
  });
});

// Intent (the App card folds to its own tabs): it folds to its own section tabs like Runtime, keeps its
// fold and tab apart from Runtime's, and its sections follow a dragged tab order.
test('the App card folds to its own section tabs and keeps its tab, fold and order apart from Runtime', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    await open(browser, `${base}/gallery/fixtures/settings-card.html?state=full`);
    const view = () => evaluate(`(() => { const card = document.querySelector('.app-settings-card'), sections = [...card.querySelectorAll('#app-sections > [data-app-section]')];
      return { title: card.querySelector('#app-settings-title').textContent, folded: card.hasAttribute('data-collapsed'), tabs: card.querySelector('.app-section-tabs').hidden ? null : [...card.querySelectorAll('.app-section-tabs [role=tab]')].map(tab => tab.textContent),
        sections: sections.map(s => s.dataset.appSection), shown: sections.filter(s => s.getClientRects().length).map(s => s.dataset.appSection),
        headings: sections.filter(s => s.getClientRects().length).map(s => s.querySelector('h3')).filter(h => h?.getClientRects().length).map(h => h.textContent) }; })()`);
    const all = ['general', 'own-sound', 'library-theme'];
    assert.deepEqual(await view(), { title: 'App', folded: false, tabs: null, sections: all, shown: all, headings: ['Sound', 'Theme'] });
    assert.equal(await evaluate(`document.querySelector('#component-settings-title').textContent`), 'Display');
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    assert.deepEqual(await view(), { title: 'App', folded: true, tabs: ['App', 'Sound', 'Theme'], sections: all, shown: ['general'], headings: [] });
    assert.deepEqual(await evaluate(`[localStorage.getItem('panel.applicationCollapsed'), localStorage.getItem('panel.appSettingsCollapsed'), document.querySelector('.component-settings-card').hasAttribute('data-collapsed')]`), ['1', '0', false], 'Runtime stays expanded');
    await evaluate(`document.querySelector('#app-tab-own-sound').click()`);
    assert.deepEqual((await view()).shown, ['own-sound']);
    assert.deepEqual(await evaluate(`[localStorage.getItem('panel.applicationTab'), localStorage.getItem('panel.appSettingsTab')]`), ['own-sound', 'general']);
    // Alt+ArrowLeft moves the focused tab before its neighbour; the sections follow and the order is saved under its own name.
    await evaluate(`document.querySelector('#app-tab-own-sound').focus()`);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    await sleep(200);
    const moved = ['own-sound', 'general', 'library-theme'];
    assert.deepEqual(await view(), { title: 'Sound', folded: true, tabs: ['Sound', 'App', 'Theme'], sections: moved, shown: ['own-sound'], headings: [] });
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('xrb.tabOrder.' + location.pathname + '|Application sections'))`), moved);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab => tab.dataset.tab)`), ['general', 'mouse', 'hands', 'debug', 'render', 'controllers'], 'Runtime keeps its order');
  });
});

// Intent (a reported defect): selecting Headset in the panel logged React's removeChild NotFoundError from the controller
// map. Each redraw of the Settings card (Headset selected, a hand tab, a saved binding) took the map's own React root away
// inside the card's commit, and React then removed nodes its host no longer held. The map is drawn again with its bindings.
test('a headset app\'s controller map is drawn again through Settings card redraws, with its bindings and no page error', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__pageErrors = [];
      window.addEventListener('error', event => window.__pageErrors.push(String(event.error?.stack ?? event.message)));` });
    await open(browser, `${base}/gallery/fixtures/controller-map.html?state=left`);
    const until = async (expression: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(`${expression}\n${JSON.stringify(await evaluate('window.__pageErrors'))}`);
    };
    const shown = (slot: string) => `document.querySelector('[data-slot="${slot}"] .dropdown-btn')?.textContent.trim()`;
    const settled = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await until(`!!document.querySelector('.ds-controller-map [data-hand="left"]')`);

    await evaluate(`[...document.querySelectorAll('.controller-settings-tabs [role=tab]')].find(tab => tab.textContent === 'Right').click()`);
    await until(`!!document.querySelector('.ds-controller-map [data-hand="right"]') && !document.querySelector('.ds-controller-map [data-hand="left"]')`);
    await settled();
    assert.deepEqual(await evaluate('window.__pageErrors'), [], 'switching the hand tab raises no page error');

    // The fixture saves a binding and draws the card again, as the panel does when a save or a platform change redraws it.
    await evaluate(`document.querySelector('[data-slot="right.face-lower"] .dropdown-btn').click()`);
    await until(`!!document.querySelector('.dropdown-list [role=option]')`);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(option => option.textContent.trim() === 'Fire').click()`);
    await until(`${shown('right.face-lower')} === 'Fire'`);
    await settled();
    assert.deepEqual(await evaluate('window.__pageErrors'), [], 'the redraw after a saved binding raises no page error');
    assert.equal(await evaluate(shown('right.trigger')), 'Press / drag', 'the bindings not edited stay as they were');
    assert.equal(await evaluate(`document.querySelectorAll('.ds-controller-map').length`), 1, 'one map shows after the redraw');
  });
});
