import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { appSource } from './app-source.ts';

const app = await appSource();
test('silent folder opening propagates errors while the default plugin-folder feedback remains unchanged', async () => {
  const source = app.slice(app.indexOf('async function openWithStatus('), app.indexOf('/** This app\'s package build is queued'));
  const calls: unknown[][] = [];
  const open = new Function('showActionStatus', 'performance', 'OPENING_HOLD_MS', `${source};return openWithStatus;`)((...args: unknown[]) => calls.push(args), { now: () => 1 }, 3000);
  await open({}, async () => {}, { silent: true }); assert.deepEqual(calls, []);
  await assert.rejects(open({}, async () => { throw Error('refused'); }, { silent: true }), /refused/); assert.deepEqual(calls, []);
  await open({}, async () => {}); assert.deepEqual(calls.map(args => args[1]), ['Opening', 'Opening']);
  assert.match(app, /openFolder: \(button\) => action\(\(\) => openWithStatus\(button, \(\) => api\('POST', `\/api\/plugins\/manage\/\$\{encodeURIComponent\(p\.id\)\}\/open-folder`\)\)\)\(\)/);
});

test('Project tools uses More, contains the surface folder first, opens silently and keeps keyboard/alignment/error behavior', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [{ dir: f.core, packager }], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  f.server.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => { throw Error('No publishing in UI fixture'); } } as any }], problems: [] } as any;
  const broken = path.join(f.workspace, 'projects/unsorted/broken'); await fs.mkdir(broken, { recursive: true }); await fs.writeFile(path.join(broken, 'app.json'), '{');
  const opened: string[] = [];
  const refusal = 'Could not open the project folder';
  let refuseShellOpen = false;
  t.mock.method(f.server.panel, 'openInShell', (target: string) => {
    if (refuseShellOpen) throw new Error(refusal);
    opened.push(target);
  });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const fetchFromPanel = window.fetch;
      let holdOpen = true;
      window.__openingSeen = false;
      window.fetch = async (...args) => {
        if (holdOpen && String(args[0]).endsWith('/open-folder') && args[1]?.method === 'POST') {
          await new Promise(resolve => {
            window.__releaseOpen = () => { holdOpen = false; resolve(); };
          });
        }
        return fetchFromPanel(...args);
      };
      new MutationObserver(() => {
        if ([...document.querySelectorAll('.ds-action-pill')].some(p => p.textContent.includes('Opening'))) window.__openingSeen = true;
      }).observe(document, { subtree: true, childList: true, attributes: true });
    })()` });
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`); await until(`!!document.querySelector('#project-tools') && !!document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]')`);
    assert.equal(await evaluate(`!!document.querySelector('.hero-actions #open-dir,.hero-actions #out-path')`), false);
    assert.equal(await evaluate(`(async()=>{const {iconSvg}=await import('/design-system/design-system.js');const template=document.createElement('div');template.innerHTML=iconSvg('more-vertical');return document.querySelector('#project-tools').innerHTML===template.innerHTML;})()`), true);
    assert.equal(await evaluate(`(async()=>{const {iconSvg}=await import('/design-system/design-system.js');const template=document.createElement('div');template.innerHTML=iconSvg('presets');return document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]').innerHTML===template.innerHTML;})()`), true, 'the lower Settings presets icon is unchanged');
    const labels = () => evaluate(`[...document.querySelectorAll('#project-tools-menu [role="menuitem"]')].map(e=>e.textContent)`);
    const openMenu = async () => { await evaluate(`document.querySelector('#project-tools').click()`); await until(`!document.querySelector('#project-tools-menu').hidden`); };
    const alignment = async () => {
      const box = await evaluate(`(()=>{const b=document.querySelector('#project-tools').getBoundingClientRect(),m=document.querySelector('#project-tools-menu').getBoundingClientRect(),c=document.querySelector('.project-hero').getBoundingClientRect();return {right:Math.abs(m.right-b.right),top:Math.abs(m.top-b.bottom-6),inside:m.right<=c.right+1};})()`);
      assert.ok(box.right < 1 && box.top < 1 && box.inside, JSON.stringify(box));
    };
    await openMenu(); assert.deepEqual(await labels(), ['Open project folder…', 'Export ZIP…', 'Open JSON…']); await alignment();
    const toolsTop = await evaluate(`document.querySelector('#project-tools-menu').getBoundingClientRect().top`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    // The Run presets menu (now in the Settings header) keeps the shared placement: end-aligned, the same gap below its button.
    // Its button stays disabled ("Run presets are not available yet") until the app's Run settings have loaded.
    await until(`!document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]').disabled`);
    await evaluate(`document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets-menu .ds-preset-menu:not([hidden])')`);
    const presetPlacement = await evaluate(`(()=>{const b=document.querySelector('.run-presets-menu [data-presets-button]').getBoundingClientRect(),m=document.querySelector('.run-presets-menu .ds-preset-menu').getBoundingClientRect(),t=document.querySelector('#project-tools').getBoundingClientRect();return {right:Math.abs(m.right-b.right),gap:m.top-b.bottom,toolsGap:${toolsTop}-t.bottom};})()`);
    assert.ok(presetPlacement.right < 1); assert.ok(Math.abs(presetPlacement.gap-presetPlacement.toolsGap)<1, 'both header menus share placement and vertical offset');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await openMenu();
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown' });
    assert.equal(await evaluate(`document.activeElement.id`), 'export-source');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }); assert.equal(await evaluate(`document.activeElement.id`), 'project-tools');
    await openMenu(); assert.equal(await evaluate(`document.activeElement.id`), 'open-dir');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until(`typeof window.__releaseOpen==='function'`); assert.equal(await evaluate(`document.querySelector('#project-tools-menu').hidden`), true);
    assert.equal(await evaluate(`window.__openingSeen`), false, 'no Opening before the reply');
    await evaluate(`window.__releaseOpen()`);
    for (let i = 0; i < 100 && opened.length < 1; i++) await sleep(20);
    assert.deepEqual(opened, [path.join(f.workspace, 'projects/unsorted/launcher')]);
    await evaluate(`document.querySelector('[data-surface="build"]').click()`); await until(`document.querySelector('[data-surface="build"]')?.getAttribute('aria-selected')==='true'`);
    await openMenu(); assert.deepEqual(await labels(), ['Open package folder…', 'Export ZIP…', 'Open JSON…']); await alignment();
    await evaluate(`document.querySelector('#out-path').click()`);
    for (let i = 0; i < 100 && opened.length < 2; i++) await sleep(20);
    assert.equal(opened[1], path.join(f.workspace, 'builds/desktop')); assert.equal(await evaluate(`window.__openingSeen`), false);
    await evaluate(`document.querySelector('[data-surface="publish"]').click()`); await until(`document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected')==='true'`);
    await openMenu(); assert.deepEqual(await labels(), ['Export ZIP…', 'Open JSON…']); await alignment();
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 1100, deviceScaleFactor: 1, mobile: false });
    await openMenu(); await alignment(); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await evaluate(`document.querySelector('[data-surface="display"]').click()`); await until(`document.querySelector('[data-surface="display"]')?.getAttribute('aria-selected')==='true'`);
    refuseShellOpen = true;
    await openMenu(); await evaluate(`document.querySelector('#open-dir').click()`);
    // Platform Targets requires normal error feedback without an Opening pill; generic errors use the shared dialog.
    const errorDialog = 'dialog[data-ds-error-dialog]:modal';
    await until(`!!document.querySelector('${errorDialog}')`);
    assert.equal(await evaluate(`document.querySelector('${errorDialog} [data-error-details]').textContent`), refusal);
    assert.equal(await evaluate(`window.__openingSeen`), false, 'failure still reports normally, without an Opening pill');
    await evaluate(`document.querySelector('${errorDialog} [data-error-close]').click()`);
    assert.equal(await evaluate(`!!document.querySelector('${errorDialog}')`), false, 'Close dismisses the folder error');
    refuseShellOpen = false;
    await evaluate(`document.querySelector('button.proj[data-id="broken"]').click()`);
    await until(`!!document.querySelector('.project-hero-bare #project-tools')`); await openMenu(); assert.deepEqual(await labels(), ['Open project folder…']);
    await evaluate(`document.querySelector('#open-dir').click()`);
    for (let i = 0; i < 100 && opened.length < 3; i++) await sleep(20);
    assert.equal(opened[2], broken); assert.equal(await evaluate(`window.__openingSeen`), false);
  });
});
