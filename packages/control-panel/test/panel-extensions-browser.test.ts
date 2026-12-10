import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('owned contributions mount after Pause, share console lifecycle and fence replaced targets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(base, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(base, 'extension-browser-')), plugin = path.join(workspace, 'plugins/example');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Example', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'server.mjs'), `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`);
  await fs.writeFile(path.join(plugin, 'browser.mjs'), `export const version=1;export function mount(host){const tab=host.consoleTabs.register({id:'example',label:'Example'});tab.body.innerHTML='<div class="empty-note">No examples yet.</div>';tab.strip.textContent='Fixed strip';host.runControls.register(context=>{(window.__extensionRuns??=[]).push(context);const {element}=context;const b=element.ownerDocument.createElement('button');b.textContent='Example control';element.append(b);return ()=>b.remove()});}`);
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const page of ['/', '/hands/']) {
      await navigate(new URL(page, server.url).href, '!!document.xrbConsole');
      for (let i = 0; i < 150 && !await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'); i++) await sleep(40);
      assert.equal(await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'), true);
      await evaluate('document.querySelector("[data-console-item=plugin-workspace-example-example]").click()');
      assert.equal(await evaluate('document.xrbConsole.tab'), 'plugin-workspace-example-example');
      assert.equal(await evaluate('document.querySelector("#activity-plugin-workspace-example-example .empty-note").textContent'), 'No examples yet.');
      assert.equal(await evaluate('Math.round(document.xrbConsole.element.getBoundingClientRect().height)'), 320);
      assert.equal(await evaluate('document.querySelector("[data-panel-run-control] [data-run-pause], [data-panel-run-control] .xrb-run-pause").nextElementSibling.className'), 'xrb-run-extension');
      await evaluate('document.xrbConsole.hide()');
      assert.equal(await evaluate('document.xrbConsole.open'), false);
    }
    await evaluate(`(async()=>{
      const {setRunControlTarget}=await import('/run-control-target.js');
      const {setRunStatus}=await import('/design-system.js');
      window.__setTarget=setRunControlTarget;window.__setStatus=setRunStatus;
      const host=document.createElement('div');host.dataset.panelRunControl='';
      host.innerHTML='<button data-run-pause></button><span class="xrb-run-status">Running</span>';
      document.body.append(host);window.__targetHost=host;window.__targetChip=host.querySelector('span');
      setRunControlTarget(host,'target-a',true);
    })()`);
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-a"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__oldA=window.__extensionRuns.find(c=>c.target.id==="target-a"&&c.target.active);window.__oldA.setStatus({text:"Recording",tone:"recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Recording');
    // The old setter runs synchronously, before MutationObserver can observe the real Stop.
    await evaluate('window.__setStatus(window.__targetChip,"Stopped");window.__oldA.setStatus({text:"Recording",tone:"recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Stopped');
    assert.equal(await evaluate('window.__oldA.signal.aborted'), true);
    await evaluate('window.__setTarget(window.__targetHost,"target-b",true);window.__setStatus(window.__targetChip,"Running")');
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-b"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__oldB=window.__extensionRuns.find(c=>c.target.id==="target-b"&&c.target.active);new Promise(resolve=>setTimeout(()=>{window.__oldA.setStatus({text:"Recording"});resolve()},60))');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Running', 'late stopped-target callback cannot paint the replacement');
    await evaluate('window.__oldB.setStatus({text:"Recording",tone:"recording"});window.__setTarget(window.__targetHost,"target-c",true);window.__setStatus(window.__targetChip,"Running")');
    assert.equal(await evaluate('window.__oldB.signal.aborted'), true, 'same-label replacement retires the explicit generation');
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-c"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__currentC=window.__extensionRuns.find(c=>c.target.id==="target-c"&&c.target.active);window.__oldB.setStatus({text:"Recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Running');
    assert.equal(await evaluate('window.__currentC.target.generation>window.__oldB.target.generation'), true);
    await evaluate('window.__currentC.setStatus({text:"Recording",tone:"recording"});window.__setStatus(window.__targetChip,"Failed");window.__currentC.setStatus({text:"Recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Failed');
    assert.equal(await evaluate('window.__currentC.signal.aborted'), true);
    assert.equal(await evaluate('window.__targetChip.classList.contains("xrb-extension-recording")'), false);
  });
});
