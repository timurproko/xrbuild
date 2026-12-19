import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 };

test('approved warm handoff keeps the Apps document and reconnects its event stream once', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-browser' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const core = path.join(root, 'core');
  await fs.mkdir(path.join(core, 'packages', 'runtime'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages', 'runtime', 'src'), path.join(core, 'packages', 'runtime', 'src'), { recursive: true });
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace: path.join(root, 'workspace'), projects: path.join(root, 'workspace') });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const Original = window.EventSource; window.__streamOpens = 0;
      window.EventSource = class extends Original { constructor(...args) { super(...args); if (new URL(args[0], location.href).pathname === '/api/events') this.addEventListener('open', () => window.__streamOpens++); } }; 
    })();` });
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar`);
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+8000; const check=()=>window.__streamOpens ? resolve() : Date.now()>end ? reject(Error('event stream did not open')) : setTimeout(check, 20); check(); })`);
    const before = await evaluate(`({ opens: window.__streamOpens })`);
    await evaluate(`window.__handoffMarker = true; window.__sawLabel = false; window.__sawDialog = false;
      const observer = new MutationObserver(() => { const label=document.querySelector('[data-status-reloading]'); if(label && !label.hidden) window.__sawLabel=true; if(document.querySelector('dialog[open]')) window.__sawDialog=true; });
      observer.observe(document.body, {subtree:true,attributes:true,childList:true});
      window.__handoff = import('/navigation.js').then(m => m.restartPanelInPlace(location.origin));`);
    const result = await evaluate('window.__handoff');
    assert.equal(result, 'resumed');
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+8000; const check=()=>window.__streamOpens>${before.opens} ? resolve() : Date.now()>end ? reject(Error('event stream did not reconnect')) : setTimeout(check, 20); check(); })`);
    const after = await evaluate(`({ marker: window.__handoffMarker, opens: window.__streamOpens, label: window.__sawLabel, dialog: window.__sawDialog })`);
    assert.equal(after.marker, true);
    assert.equal(after.opens, before.opens + 1);
    assert.equal(after.label, true);
    assert.equal(after.dialog, false);
  });
});

test('approved warm handoff shows preparation failure while the old panel stays usable', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-failure-browser' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(path.join(core, 'packages', 'runtime'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages', 'runtime', 'src'), path.join(core, 'packages', 'runtime', 'src'), { recursive: true });
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace, projects: workspace });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar`);
    const before = await fetch(`${origin}/api/ping`).then(response => response.json());
    const plugin = path.join(workspace, 'plugins', 'station');
    await fs.mkdir(plugin, { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
    await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
    await fs.writeFile(path.join(plugin, 'packager.mjs'), `export function createPackager() { return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
    await fs.link(path.join(plugin, 'packager.mjs'), path.join(plugin, 'duplicate.mjs'));
    await evaluate(`window.__failureMarker = true; import('/navigation.js').then(m => m.restartPanelInPlace(location.origin))`);
    const notice = await evaluate(`(()=>{const n=document.querySelector('[data-toast-id="panel-restart-failed"]');return { text:n?.textContent, label:document.querySelector('[data-status-reloading]')?.hidden, marker:window.__failureMarker, restarting:!!document.xrbPanelRestarting };})()`);
    assert.match(notice.text, /Restart failed/);
    assert.match(notice.text, /hard link/);
    assert.equal(notice.label, true);
    assert.equal(notice.marker, true);
    assert.equal(notice.restarting, false);
    const after = await fetch(`${origin}/api/ping`).then(response => response.json());
    assert.equal(after.instanceId, before.instanceId);
    assert.equal((await fetch(`${origin}/api/panel`)).status, 200);
  });
});
