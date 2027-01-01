import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { saveRunLocalSettings } from '../src/run-local-settings.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Settings shows both kept Reset paths and reasons despite a failed settings reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  const base = '/api/projects/launcher/';
  const ok = async (method: string, route: string, body?: unknown) => {
    const response = await f.request(method, base + route, body);
    assert.equal(response.status, 200, JSON.stringify(response.json));
    return response.json;
  };
  const view = await ok('GET', 'portable-run');
  await ok('PUT', 'active-run-slot', { platform: 'desktop', revision: view.slotRevision });
  await ok('PUT', 'portable-run', { action: 'write', platform: 'desktop', revision: view.workingRevision, values: { general: { fullscreen: true } } });
  // The Debug overlay switch as earlier versions kept it on this computer.
  await saveRunLocalSettings(f.workspace, (await (f.server.panel.runSettings as any).app('launcher')).scope, false, view.localRevision);
  const folder = path.join(f.workspace, 'config/projects');
  const names = await fs.readdir(folder, { recursive: true });
  const document = (name: string) => {
    const entry = names.find(file => path.basename(file) === name);
    assert.ok(entry, `the fixture wrote ${name}`);
    return { full: path.join(folder, entry), relative: `config/projects/${entry.split(path.sep).join('/')}` };
  };
  const slot = document('active-run-slot.json'), working = document('portable-run-working.json'), overlay = document('run-local.json');
  const workingBytes = '{', overlayBytes = JSON.stringify({ ...JSON.parse(await fs.readFile(overlay.full, 'utf8')), debugOverlayEnabled: 'invalid' });
  await fs.writeFile(working.full, workingBytes);
  await fs.writeFile(overlay.full, overlayBytes);
  const former = path.join(f.workspace, 'former-launcher');
  await fs.rename(f.local, former);
  await fs.cp(former, f.local, { recursive: true });
  const before = await f.request('GET', base + 'portable-run');
  assert.equal(before.status, 409);
  assert.equal(before.json.details.document, slot.relative, 'the still-valid foreign slot makes Reset available');

  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(condition)) return; await sleep(40); }
      assert.fail(label);
    };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[data-run-settings-reset]')`, 'Settings offers Reset for the replaced folder');
    await evaluate(`{
      const realFetch=window.fetch;
      window.redraws=0;
      document.addEventListener('run-settings-shown',()=>{++redraws;});
      window.fetch=async (url,init)=>{
        const route=new URL(url,location.href).pathname;
        // A read that began before the Reset answered can still answer after it: only one begun later reads what the Reset left.
        const afterReset=!!window.resetReport;
        const response=await realFetch(url,init);
        if(route==='${base}portable-run/reset'&&init?.method==='POST')window.resetReport=await response.clone().json();
        if(route==='${base}portable-run'&&afterReset&&!window.releaseRead) {
          window.resetReadStatus=response.status;
          await new Promise(resolve=>{window.releaseRead=resolve;});
        }
        return response;
      };
      document.querySelector('[data-run-settings-reset]').click();
    }`);
    const report = '#component-settings [data-run-settings-kept]';
    const displayed = `[...document.querySelectorAll('${report} li')].map(li=>({document:li.querySelector('code').textContent,reason:li.querySelector('span').textContent}))`;
    await until(`!!window.releaseRead`, 'the follow-up settings read is held');
    const answer = await evaluate('window.resetReport');
    assert.deepEqual(answer.reset, [slot.relative]);
    assert.deepEqual(answer.kept.map((entry: { document: string }) => entry.document).sort(), [working.relative, overlay.relative].sort());
    assert.notEqual(answer.kept[0].reason, answer.kept[1].reason);
    await until(`document.querySelectorAll('${report} li').length===2`, 'both entries show before the follow-up read completes');
    assert.deepEqual(await evaluate(displayed), answer.kept);
    assert.equal(await evaluate('window.resetReadStatus'), 409);
    await evaluate('window.beforeReloadAnswer=redraws; window.releaseRead()');
    await until('redraws>window.beforeReloadAnswer', 'Settings redrew after the failed read');
    assert.deepEqual(await evaluate(displayed), answer.kept, 'the failed read cannot hide either path or reason');
    assert.equal(await evaluate(`!!document.querySelector('[data-ds-error-dialog][open]')`), false, 'a one-file error modal does not cover the Reset report');
    await evaluate(`document.querySelector('[data-id="plain"]').click()`);
    await until(`document.querySelector('[data-settings-owner="plain"]') && !document.querySelector('${report}')`, 'the report belongs only to the reset app');
  });
  await assert.rejects(fs.stat(slot.full), { code: 'ENOENT' });
  assert.equal(await fs.readFile(working.full, 'utf8'), workingBytes);
  assert.equal(await fs.readFile(overlay.full, 'utf8'), overlayBytes);
});
