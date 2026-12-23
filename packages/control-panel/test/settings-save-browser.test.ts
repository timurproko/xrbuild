import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import type { Manifest } from '../src/projects.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('explicit-save Settings cards show a right-aligned Not saved label until saved or reverted', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const root=await temporaryDirectory(t,{prefix:'settings-dirty'}),core=path.join(root,'core'),plugin=path.join(root,'plugins/mock');
  await fs.mkdir(core);await fs.mkdir(plugin,{recursive:true});
  await fs.writeFile(path.join(plugin,'xrb-plugin.json'),JSON.stringify({title:'Mock Headset',type:'platform',version:'1.0.0',config:[{key:'label',label:'Label',type:'text',default:'Original'},{key:'amount',label:'Amount',type:'number',default:2,min:0,max:10}]}));
  const app=createServer({repo:core,workspace:root,port:await freePort()});await new Promise<void>(resolve=>app.server.listen(app.port,'127.0.0.1',resolve));
  onTeardown(t,()=>app.close());
  await withBrowser(async({navigate,evaluate})=>{
    const wait=async(expression:string)=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30)}assert.fail(expression)};
    await navigate(app.url+'settings/',`!!document.querySelector('[data-settings-owner="mock"] [data-settings-unsaved]')`);
    const hidden=()=>evaluate(`document.querySelector('[data-settings-owner="mock"] [data-settings-unsaved]').hidden`);
    assert.equal(await hidden(),true);
    await evaluate(`{const i=document.querySelector('[data-settings-owner="mock"] [name=label]');i.value='Changed';i.dispatchEvent(new Event('input',{bubbles:true}))}`);
    assert.equal(await hidden(),false);
    assert.equal(await evaluate(`document.querySelector('[data-settings-owner="mock"] [data-settings-unsaved]').textContent`),'Not saved');
    assert.ok(await evaluate(`(()=>{const h=document.querySelector('[data-settings-owner="mock"] .settings-owner-heading'),b=h.querySelector('[data-settings-unsaved]');return b.getBoundingClientRect().left>h.querySelector('h2').getBoundingClientRect().right})()`));
    await evaluate(`{const i=document.querySelector('[data-settings-owner="mock"] [name=label]');i.value='Original';i.dispatchEvent(new Event('input',{bubbles:true}))}`);assert.equal(await hidden(),true);
    await evaluate(`{const i=document.querySelector('[data-settings-owner="mock"] [name=label]');i.value='Saved value';i.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-settings-owner="mock"] button[type=submit]').click()}`);
    await wait(`document.querySelector('[data-settings-owner="mock"] [data-settings-unsaved]').hidden&&document.querySelector('[data-settings-owner="mock"] [name=label]').value==='Saved value'`);
    await navigate(app.url+'settings/',`document.querySelector('[data-settings-owner="mock"] [name=label]')?.value==='Saved value'`);assert.equal(await hidden(),true);
  });
});

test('rapid project settings edits persist without a reload modal; a conflict offers Retry and blocks Start', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // Theme retains a rejected project edit for Retry; an app-defined text field instead rolls back on conflict.
  const f = await componentSettingsFixture(t);
  const library = 'bundled:ui-kit';
  const manifestFile = path.join(f.local, 'xrb-project.json');
  const current = async (): Promise<Manifest> => (await f.get()).manifest;
  const savedTheme = async () => (await current()).componentSettings?.[library]?.theme;
  const until = async (condition: () => Promise<unknown>, message: string) => {
    for (let i = 0; i < 150; i++) { if (await condition()) return; await sleep(50); }
    assert.fail(message);
  };
  const waitForTheme = (value: string) => until(async () => await savedTheme() === value, `saved Theme did not reach ${value}`);
  await withBrowser(async ({ navigate, evaluate }) => {
    const launcher = `document.querySelector('#projects [data-id="launcher"]')`;
    const field = `document.querySelector('[name="componentSettings.${library}.theme"]')`;
    const start = `document.querySelector('#run-dock button:not([data-run-pause])')`;
    const toast = `document.querySelector('[data-toast-id="settings-save-launcher"]:not([data-leaving])')`;
    const wait = (expr: string, message: string) => until(() => evaluate(expr), message);
    const runTop = () => evaluate(`${start}.getBoundingClientRect().top`);
    const openLauncher = async () => {
      await navigate(f.server.url, `!!${launcher}`);
      await evaluate(`${launcher}.click()`);
      await wait(`!!${field}`, 'the workspace Launcher does not show UI Kit Theme');
    };
    const assertNoModal = async () => assert.equal(await evaluate(`!!document.querySelector('dialog:modal')`), false, 'settings saves do not open a modal');
    const choose = async (label: string, holdRead = false) => {
      await wait(`!!${field}?.closest('.dropdown')?.querySelector('.dropdown-btn:not(:disabled)')`, 'Theme dropdown is not ready');
      await evaluate(`${field}.closest('.dropdown').querySelector('.dropdown-btn').click()`);
      const option = `[...document.querySelectorAll('[role="option"]')].find(o => o.getClientRects().length && o.textContent.trim() === ${JSON.stringify(label)})`;
      await wait(`!!(${option})`, `Theme option ${label} is not visible`);
      await evaluate(`window.holdNextRead = ${holdRead}; (${option}).click()`);
    };
    const writeAlongside = async (label: string, change: (manifest: Manifest) => Manifest) => {
      // Queue the browser edit against its shown value before the other editor writes to disk.
      await choose(label, true);
      await wait('!!window.releaseRead', 'the save did not read the latest manifest');
      try {
        const disk = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
        await fs.writeFile(manifestFile, JSON.stringify(change(disk)));
      } finally {
        await evaluate('window.releaseRead(); window.releaseRead = null');
      }
    };

    await openLauncher();
    await wait(`${start}?.getClientRects().length > 0 && ${runSettingsRead('launcher')}`, 'Launcher Start and saved Run settings are not ready');
    await evaluate(`{
      const actualFetch = window.fetch;
      window.launches = [];
      let heldFirstSave = false;
      window.fetch = async (input, init) => {
        const route = new URL(input, location.href).pathname;
        if (route === '/api/projects/launcher/manifest' && init?.method === 'PUT' && !heldFirstSave) {
          heldFirstSave = true;
          await new Promise(resolve => { window.releaseFirstSave = resolve; });
        }
        if (route === '/api/projects/launcher' && init?.method === 'GET' && window.holdNextRead) {
          window.holdNextRead = false;
          await new Promise(resolve => { window.releaseRead = resolve; });
        }
        if (init?.method === 'POST' && ['/api/projects/launcher/run', '/api/projects/launcher/preview'].includes(route)) {
          window.launches.push(route);
          throw new Error('Unexpected launch during the settings save journey');
        }
        return actualFetch(input, init);
      };
    }`);
    const initialRunTop = await runTop();
    await choose('Classic');
    await wait('!!window.releaseFirstSave', 'the first Theme write did not start');
    assert.equal(await evaluate(`!!document.querySelector('[data-settings-status]')`), false, 'no pending status beside Run');
    assert.equal(await runTop(), initialRunTop, 'pending save does not move Run');
    await choose('Glass');
    await evaluate('window.releaseFirstSave()');
    await waitForTheme('glass');
    const rapid = await savedTheme();
    await assertNoModal();

    await writeAlongside('Hardware', disk => ({ ...disk, name: 'External name' }));
    await waitForTheme('hardware');
    const rebased = await current();
    assert.equal(rebased.name, 'External name', 'the unrelated external edit survives');
    await assertNoModal();

    const beforeConflict = await runTop();
    await writeAlongside('Default', disk => ({ ...disk, componentSettings: {
      ...disk.componentSettings, [library]: { ...disk.componentSettings?.[library], theme: 'default' },
    } }));
    await wait(`!!${toast}`, 'no Retry toast for the conflicting Theme edit');
    const notice = await evaluate(`({
      title: ${toast}.querySelector('strong')?.textContent,
      reason: ${toast}.querySelector('.xrb-toast-text')?.textContent,
      actions: [...${toast}.querySelectorAll('.xrb-toast-actions button')].map(button => button.textContent),
    })`);
    assert.equal(notice.title, 'Not saved');
    assert.match(notice.reason, /theme changed in another editor/);
    assert.deepEqual(notice.actions, ['Retry']);
    assert.equal(await runTop(), beforeConflict, 'conflict feedback does not move Run');
    assert.equal(await evaluate(`!!document.querySelector('[data-settings-status]')`), false, 'no conflict status beside Run');
    const kept = await savedTheme();
    assert.equal(kept, 'default', 'the other editor’s Theme remains saved before Retry');
    await assertNoModal();

    assert.equal(await evaluate(`!${start}.disabled && ${start}.getClientRects().length > 0`), true, 'Start is available to click');
    await evaluate(`${start}.click(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    assert.deepEqual(await evaluate('window.launches'), [], 'failed settings never launch stale saved choices');
    await assertNoModal();
    await evaluate(`${toast}.querySelector('.xrb-toast-actions button').click()`);
    await waitForTheme('accent');
    await wait(`!${toast}`, 'the settings error toast did not close');
    assert.deepEqual(await evaluate('window.launches'), [], 'Retry does not resume a blocked launch');
    await openLauncher();
    const reopened = await evaluate(`${field}.value`);
    assert.equal(reopened, 'accent', 'reopening Launcher shows the retried Theme');
    await assertNoModal();
    t.diagnostic(`Saved Theme: rapid ${rapid}; rebased ${rebased.componentSettings?.[library]?.theme} with name ${rebased.name}; ` +
      `conflict kept ${kept} and showed ${notice.title} (${notice.reason}) with ${notice.actions.join(', ')}; reopened ${reopened}.`);
  });
});
