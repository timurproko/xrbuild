import test from 'node:test';
import assert from 'node:assert/strict';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// A saved Hands the platform cannot use here (no hand provider) stays checked and reads "Hands (not available)"; it can be
// unchecked, never newly checked, and a preset holds only what was chosen. The app's own Input is never rewritten.
test('Desktop Input keeps an unavailable Hands checked as not available, removable but never added', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard', 'hand'], 'the fixture saves Hands with no hand provider');
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } throw Error(expr); };
    const input = `document.querySelector('#component-settings [name="inputs"]')`, drop = `${input}.closest('.dropdown')`;
    const shown = () => evaluate(`(async()=>{${drop}.querySelector('.dropdown-btn').click();await new Promise(r=>setTimeout(r,100));
      const items=[...document.querySelectorAll('.dropdown-list [role="option"]')].map(e=>[e.textContent.trim(),e.getAttribute('aria-selected')]);${drop}.querySelector('.dropdown-btn').click();
      return {value:JSON.parse(${input}.value),items};})()`);
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!${input} && ${drop}.dataset.options==='mouse|keyboard|hand' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'`);
    const before = await shown();
    assert.deepEqual(before.value, ['mouse', 'keyboard', 'hand']);
    assert.deepEqual(before.items, [['Mouse', 'true'], ['Keyboard', 'true'], ['Hands (not available)', 'true']], 'the saved choice stays checked, named as not available');
    assert.equal(await evaluate(`!!document.querySelector('.run-chips')`), false, 'no summary chips');

    // A preset holds only what was chosen: the inputs are the app's own.
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Desk';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Desk'))`);
    // Save preset then applies it: the next edit waits until the menu is idle again, so it never races that Apply.
    await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.choice?.kind==='preset')`);
    const stored = (await client.presets('launcher')).find(preset => preset.name === 'Desk')!;
    assert.deepEqual(stored.values, {});

    // Unchecking removes it from this app's Run values; it is then not offered to add again.
    await evaluate(`(()=>{${input}.value='["mouse","keyboard"]';${input}.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>JSON.stringify(s.values.general?.inputs)==='["mouse","keyboard"]')`);
    await until(`${drop}.dataset.options==='mouse|keyboard'`);
    await evaluate(`(()=>{${input}.value='["mouse","keyboard","hand"]';${input}.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(500);
    assert.deepEqual((await client.view('launcher')).values.general.inputs, ['mouse', 'keyboard'], 'an unoffered choice cannot be added');
    assert.deepEqual((await f.get()).manifest.inputs, ['mouse', 'keyboard', 'hand'], 'the app\'s own Input is not rewritten');

    // Choosing the preset again puts the app's own inputs back, Hands not available again, and leaves the preset as it was.
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-id="${stored.id}"]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-id="${stored.id}"]').click()`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.choice.id==='${stored.id}')`);
    await until(`${drop}.dataset.options==='mouse|keyboard|hand'`);
    assert.deepEqual((await client.presets('launcher')).find(preset => preset.id === stored.id)!.values, {});
  });
});

// Save preset applies what it saved; an edit made while that Save is still being stored is newer and is never undone by it.
test('an edit made while Save preset is busy survives the Apply that follows the Save', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }) as any;
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } throw Error(expr); };
    const input = `document.querySelector('#component-settings [name="inputs"]')`, drop = `${input}.closest('.dropdown')`;
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!${input} && ${drop}.dataset.options==='mouse|keyboard|hand' && ${drop}.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'`);
    // Hold the library write of Save preset until the edit is queued behind it.
    await evaluate(`(()=>{const real=window.fetch;window.__realFetch=real;window.__held=new Promise(r=>window.__release=r);
      window.fetch=async(url,init)=>{if(String(url).includes('/api/portable-presets')&&init?.method==='PUT'){window.__holding=true;await window.__held;}return real(url,init);};})()`);
    await evaluate(`document.querySelector('.run-presets [data-presets-button]').click()`);
    await until(`!!document.querySelector('.run-presets [data-preset-store]')`);
    await evaluate(`document.querySelector('.run-presets [data-preset-store]').click()`);
    await evaluate(`(()=>{const n=document.querySelector('[data-preset-save-name]');n.value='Desk';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
    await until(`window.__holding===true`);
    await evaluate(`(()=>{${input}.value='["mouse","keyboard"]';${input}.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await evaluate(`window.__release()`);
    await until(`!document.querySelector('.run-presets [data-presets-button]').disabled`);
    await until(`fetch('/api/projects/launcher/portable-run').then(r=>r.json()).then(s=>s.presets.some(p=>p.name==='Desk'))`);
    await sleep(500);
    assert.deepEqual((await client.view('launcher')).values.general?.inputs, ['mouse', 'keyboard'], 'the edit made during Save stays saved');
    assert.equal(await evaluate(`${drop}.dataset.options`), 'mouse|keyboard', 'and stays shown');
    await evaluate(`window.fetch=window.__realFetch`);
  });
});
