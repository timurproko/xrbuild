import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Runtime is its own card under Run on every tab, with shared dividers and normal dropdowns, autosaves and never changes platform settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-surface]')).map(x=>x.textContent.trim())`), ['Run', 'Build']);
    await until(`!document.querySelector('#settings [aria-busy="true"]') && !!document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]') && !!document.querySelector('#component-settings [data-settings-key="hands"]') && ${runSettingsRead('launcher')}`);
    const run = await evaluate(`document.querySelector('#settings').innerHTML`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card .settings-owner-heading h2').textContent`), 'Other', 'the card is named for its first tab, Other');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#settings-sections > .component-settings-group')).map(g=>g.querySelector('h2')?.textContent ?? null)`), [null, 'Display', 'Mouse', 'Hands', 'Render'], 'Runtime starts with an unheaded section; Application is separate');
    assert.ok(await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('#settings-sections > .component-settings-group'));return groups.length===5&&!groups[0].classList.contains('ds-section-divider')&&groups.slice(1).every(g=>g.classList.contains('ds-section-divider')&&getComputedStyle(g).borderTopStyle==='solid')})()`));
    assert.deepEqual(await evaluate(`Object.fromEntries(Array.from(document.querySelectorAll('#component-settings [data-settings-key]')).map(g=>[g.dataset.settingsKey, Array.from(g.querySelectorAll('.dropdown input[name]')).filter(i=>!i.closest('[data-ai-section]')&&!i.name.startsWith('rendering')).map(i=>i.name)]))`),
      { main: [], general: ['display', 'inputs'], mouse: ['cursor'], hands: ['handPreset'], render: [], app: ['componentSettings.bundled:ui-kit.theme'] });
    assert.equal(await evaluate(`!!document.querySelector('#component-settings .ds-help:not(.settings-empty):not([data-app-section="ai"] .ds-help):not(.ds-field-label:has([name="domain"]) .ds-help)')`), false);
    await evaluate(`document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').parentElement.querySelector('.dropdown-btn').click()`);
    await until(`!!document.querySelector('[role="option"]')`);
    await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(x=>x.textContent.trim()==='Classic').click()`);
    await until(`document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]')?.value==='default'`);
    for (let i = 0; i < 100 && (await f.get()).manifest.componentSettings?.['bundled:ui-kit']?.theme !== 'default'; i++) await sleep(50);
    assert.equal((await f.get()).manifest.componentSettings['bundled:ui-kit'].theme, 'default');
    // A second quick edit uses the existing serialized settings writer.
    await evaluate(`document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').parentElement.querySelector('.dropdown-btn').click()`);
    await until(`!!document.querySelector('[role="option"]')`);
    await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(x=>x.textContent.trim()==='Default').click()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.componentSettings?.['bundled:ui-kit']?.theme !== 'accent'; i++) await sleep(50);
    assert.equal((await f.get()).manifest.componentSettings['bundled:ui-kit'].theme, 'accent');
    await navigate(f.server.url, `!!document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]')`);
    assert.equal(await evaluate(`document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]').value`), 'accent');
    await until(`!document.querySelector('#settings [aria-busy="true"]')`);
    assert.equal(await evaluate(`document.querySelector('#settings').innerHTML`), run, 'component edits never touch the Run form');
    // The card stays on Build too, with the same sections.
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await until(`!!document.querySelector('[data-surface="build"][aria-selected="true"]')`);
    assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="componentSettings.bundled:ui-kit.theme"]')`), true);
    const saved = (await f.get()).manifest;
    assert.equal(saved.description, 'Keep me');
    assert.equal(saved.platformSettings, undefined);
    assert.equal(saved.target, undefined);
    assert.equal(saved.platform, undefined);

    // The App card stays live even when the Build surface above it locks for the run.
    const runner = f.server.panel.runner as any, idle = runner.state();
    const runState = (state: object) => { runner.s = state; f.server.hub.send('run', state); };
    const theme = `document.querySelector('.app-settings-card [name="componentSettings.bundled:ui-kit.theme"]')`;
    // The page reads the run's values when it starts, and that read redraws the card. Hold it so the edit comes after it,
    // as a person's does; an edit made before it is redrawn by it and hides a card that keeps the old value.
    await evaluate(`(() => {
      const realFetch = window.fetch, gate = new Promise(resolve => { window.releaseRunRead = resolve; });
      window.fetch = async (url, init) => {
        const response = await realFetch(url, init);
        if (url !== '/api/projects/launcher/runtime-settings' || init?.method !== 'GET') return response;
        window.fetch = realFetch;
        window.runReadWaiting = true;
        await gate;
        return response;
      };
    })()`);
    try {
      runState({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
      await until(`window.runReadWaiting && !!document.querySelector('[data-locked-by-run]') && !!${theme}?.closest('.dropdown').querySelector('.dropdown-btn:not(:disabled)')`);
      await evaluate(`window.themeBeforeRunRead = ${theme}; window.releaseRunRead()`);
      await until(`!!${theme} && ${theme} !== window.themeBeforeRunRead && !!${theme}.closest('.dropdown').querySelector('.dropdown-btn:not(:disabled)')`);
      await evaluate(`${theme}.value = 'default'; ${theme}.dispatchEvent(new Event('change', { bubbles: true }))`);
      await until(`fetch('/api/projects/launcher/runtime-settings').then(r=>r.json()).then(v=>v.componentSettings?.['bundled:ui-kit']?.theme==='default')`);
      assert.equal(await evaluate(`${theme}.value`), 'default');
      // A redraw of the card's own, a fold here or an AI settings read arriving, keeps showing the run's value.
      await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
      await until(`document.querySelector('.app-settings-card').hasAttribute('data-collapsed')`);
      await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
      await until(`!document.querySelector('.app-settings-card').hasAttribute('data-collapsed')`);
      assert.equal(await evaluate(`${theme}.value`), 'default', 'a live edit is not undone by the card\'s own redraw');
      assert.equal((await f.get()).manifest.componentSettings['bundled:ui-kit'].theme, 'accent');
    } finally { runState(idle); }
    await until(`${theme}?.value==='accent' && !document.querySelector('[data-locked-by-run]')`);
    await evaluate(`localStorage.setItem('panel.selected','plain')`);
    await navigate(`${f.server.url}?project=plain`, `!!document.querySelector('[data-surface="display"]')`);
    // Select by rendered name rather than relying on persisted preference keys.
    await evaluate(`Array.from(document.querySelectorAll('#projects .proj')).find(x=>x.textContent.trim()==='plain')?.click()`);
    await until(`document.querySelector('#projects .proj.selected')?.textContent.trim()==='plain'`);
    await until(`!!document.querySelector('#component-settings [name="handPreset"]')`);
    // No Hands presets exist yet: the field shows "No presets" with an empty value (the built-in Default is not listed).
    assert.equal(await evaluate(`document.querySelector('[name="handPreset"]').value`), '');
  });
});
