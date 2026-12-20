import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Runtime is its own card under Run on every tab, with shared dividers and normal dropdowns, autosaves and never changes platform settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-surface]')).map(x=>x.textContent.trim())`), ['Run', 'Build']);
    await until(`!document.querySelector('#settings [aria-busy="true"]') && !!document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]') && !!document.querySelector('#component-settings [data-settings-key="hands"]') && ${runSettingsRead('launcher')}`);
    const run = await evaluate(`document.querySelector('#settings').innerHTML`);
    assert.equal(await evaluate(`document.querySelector('.component-settings-card .settings-owner-heading h2').textContent`), 'Runtime', 'the card is named Runtime');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#settings-sections > .component-settings-group')).map(g=>g.querySelector('h2')?.textContent ?? null)`), [null, 'Mouse', 'Hands', 'Render'], 'Runtime starts with an unheaded section; Application is separate');
    assert.ok(await evaluate(`(()=>{const groups=Array.from(document.querySelectorAll('#settings-sections > .component-settings-group'));return groups.length===4&&!groups[0].classList.contains('xrb-section-divider')&&groups.slice(1).every(g=>g.classList.contains('xrb-section-divider')&&getComputedStyle(g).borderTopStyle==='solid')})()`));
    // Each section's own dropdowns: the Run values in General, no Run preset dropdown anywhere; UI Kit's Theme inside App.
    assert.deepEqual(await evaluate(`Object.fromEntries(Array.from(document.querySelectorAll('#component-settings [data-settings-key]')).map(g=>[g.dataset.settingsKey, Array.from(g.querySelectorAll('.dropdown input[name]')).map(i=>i.name).filter(n=>!n.startsWith('rendering'))]))`),
      { general: ['display', 'inputs'], mouse: ['cursor'], hands: ['handPreset'], render: [], app: ['componentSettings.bundled:ui-kit.theme'] });
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-settings-key="app"] .settings-subgroup h3')).map(h=>h.textContent.trim())`), ['UI Kit'], 'UI Kit is a group inside App, not its own section');
    assert.equal(await evaluate(`!!document.querySelector('#component-settings .xrb-help:not(.settings-empty)')`), false);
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
    try {
      runState({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
      await until(`!!document.querySelector('[data-locked-by-run]') && !!${theme}?.closest('.dropdown').querySelector('.dropdown-btn:not(:disabled)')`);
      await evaluate(`${theme}.value = 'default'; ${theme}.dispatchEvent(new Event('change', { bubbles: true }))`);
      await until(`fetch('/api/projects/launcher/runtime-settings').then(r=>r.json()).then(v=>v.componentSettings?.['bundled:ui-kit']?.theme==='default')`);
      assert.equal(await evaluate(`${theme}.value`), 'default');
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
