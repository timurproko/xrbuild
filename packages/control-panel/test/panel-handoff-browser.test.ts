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
