import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { rebuildPresentation, updateFailureNotice } from '../ui/rebuild-dialog.js';
import { updateRebuildChip } from '../ui/design-system.js';
import { isUiModule, serveUiModule, serveVendorModule } from '../src/ui-modules.ts';
import { withBrowser } from './browser-fixture.ts';
import { appSource } from './app-source.ts';

test('component refresh uses the existing Rebuild concept and truthful header state', () => {
  const chip = { className: '', textContent: '', hidden: true };
  assert.equal(updateRebuildChip(chip, { exists: true, outdated: false, componentsNeedRebuild: true }), true);
  assert.equal(chip.textContent, 'Rebuild'); assert.equal(chip.hidden, false);
  assert.equal(rebuildPresentation({ kind: 'run', state: 'running', lines: ['Rebuild: prepare application components…'] }).message, 'Prepare application components…');
  const restart = rebuildPresentation({ kind: 'run', state: 'failed', error: 'Restart the panel to load changed code.', result: { restart: true }, lines: [] });
  assert.equal(restart.title, 'Restart needed'); assert.equal(restart.succeeded, false);
});

test('a divergence after fetch shows reconciliation, not remote access advice', () => {
  const failed = (error: string) => updateFailureNotice({ result: { repositories: [{ role: 'core', state: 'failed', step: 'fetch', error }] } });
  const divergence = failed('Fetch: Core: Local and remote branches have diverged; reconcile main with origin/main manually before retrying Update.');
  assert.match(divergence.message, /diverged.*Reconcile/);
  assert.doesNotMatch(divergence.message, /remote access/);
  assert.match(divergence.details, /reconcile main with origin\/main/);
  assert.match(failed('Fetch: Core: authentication failed').message, /Check remote access/);
});

const recoveryFiles = async () => new Map(await Promise.all([
  'rebuild-dialog.js', 'update-notice.js', 'console-views.js', 'error-dialog.js', 'error-dialog.css', 'job-lines.js', 'job-log.js', 'toast.js', 'design-system.js', 'react-root.js',
  'dom-controls.js', 'range-control.js', 'tab-reorder.js', 'horizontal-drop.js', 'scrollbars.js', 'workspace-layout.js', 'design-system.css',
].map(async name => [name, await fs.readFile(path.resolve(import.meta.dirname, '../ui', name), 'utf8')] as const)));

// The dialog's markup is a React module that imports React through the page's import map, so the page maps it and the
// server serves the bundled React and the module sources beside the plain files.
const recoveryServer = (files: Map<string, string>) => {
  const uiDir = path.resolve(import.meta.dirname, '../ui');
  const importMap = '<script type="importmap">{"imports":{"react":"/vendor/react.js","react/jsx-runtime":"/vendor/react-jsx-runtime.js","react-dom":"/vendor/react-dom.js","react-dom/client":"/vendor/react-dom-client.js"}}</script>';
  return createServer(async (req, res) => {
    const name = req.url!.slice(1);
    if (name.startsWith('vendor/') && await serveVendorModule(res, name.slice('vendor/'.length))) return;
    if (name.startsWith('react/') && isUiModule(name)) return serveUiModule(res, uiDir, req.url!);
    res.setHeader('content-type', name.endsWith('.css') ? 'text/css' : name ? 'text/javascript' : 'text/html');
    res.end(!name ? `<html><head>${importMap}<link rel="stylesheet" href="/design-system.css"></head><body></body></html>` : files.get(name) ?? 'export async function desktopSetupBeforeRebuild(){return true;}');
  });
};

test('shared progress offers Retry or Restart in place, preserving failed output', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async () => {
  const files = await recoveryFiles();
  const server = recoveryServer(files);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    await withBrowser(async browser => {
      await browser.navigate(origin, 'document.body');
      await browser.evaluate(`(async()=>{
        const {rebuildProgressDialog}=await import('/rebuild-dialog.js');
        window.progress=rebuildProgressDialog();
        window.restartPresses=0;
        progress.setRecovery({retry:()=>document.body.dataset.retried='yes',restart:()=>{window.restartPresses++;document.body.dataset.restarted='yes';}});
        progress.show({id:1,kind:'run',state:'failed',error:'Download failed; retry Run.',lines:['Rebuild: prepare application components…','download failed']});
      })()`);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-retry]').hidden"), false);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-restart]').hidden"), true);
      assert.match(await browser.evaluate("document.querySelector('[data-xrb-rebuild-output]').textContent"), /download failed/);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-view]') === null"), true);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-close]').classList.contains('primary')"), true);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-copy]').checkVisibility()"), true);
      await browser.evaluate(`(async()=>{
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedLog=text;}}});
        document.querySelector('[data-xrb-rebuild-copy]').click();
        await Promise.resolve();await Promise.resolve();
      })()`);
      assert.equal(await browser.evaluate('window.copiedLog'), 'Rebuild: prepare application components…\ndownload failed');
      await browser.evaluate("document.querySelector('[data-xrb-rebuild-retry]').click()");
      assert.equal(await browser.evaluate('document.body.dataset.retried'), 'yes');
      await browser.evaluate("progress.render({id:1,kind:'run',state:'failed',error:'Restart the panel to load changed code.',result:{restart:true},lines:['changed loaded code']})");
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-retry]').hidden"), true);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-restart]').hidden"), false);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-close]').classList.contains('primary')"), false);
      await browser.evaluate("document.querySelector('[data-xrb-rebuild-restart]').click()");
      assert.equal(await browser.evaluate('document.body.dataset.restarted'), 'yes');
      await browser.evaluate(`(() => {
        document.querySelector('[data-xrb-rebuild-autoclose]').checked=true;
        delete document.body.dataset.restarted;
        progress.show({id:2,kind:'update',state:'failed',result:{title:'Core updated; workspace needs attention',restartRequired:true,
          repositories:[{role:'core',state:'updated'},{role:'workspace',state:'failed',step:'pull',blockingFiles:['plugins/tracker/src/main.cpp']}],
          repositoryLines:['Core: 1234567 → abcdef0.','Workspace: 7654321 → 7654321; source conflict in plugins/tracker/src/main.cpp.'],
          nextAction:'Reconcile the source file and retry Update; workspace plugins deferred; Restart to load updated code.'},
          lines:Array.from({length:60},(_,i)=>'Full revision / step '+i)});
      })()`);
      assert.equal(await browser.evaluate("document.querySelector('[data-error-title]').textContent"), 'Update needs attention');
      assert.match(await browser.evaluate("document.querySelector('[data-error-details]').textContent"), /Core:[\s\S]*Workspace:[\s\S]*plugins\/tracker\/src\/main.cpp[\s\S]*Restart to load updated code/);
      assert.equal(await browser.evaluate("!!document.querySelector('[data-xrb-error-dialog][open]') && !progress.element.open"), true);
      assert.equal(await browser.evaluate('document.body.dataset.restarted'), undefined, 'a failed Update never restarts even with autoclose on');
      assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('[data-xrb-error-dialog] .xrb-dialog-actions button:not([hidden])')].map(button=>button.textContent)"), ['Close', 'Retry', 'Restart']);
      if (process.env.XRB_UPDATE_PROOF) {
        const picture = await browser.send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(process.env.XRB_UPDATE_PROOF, Buffer.from(picture.data, 'base64'));
      }
      await browser.evaluate("document.querySelector('[data-error-restart]').click(); document.querySelector('[data-error-restart]').click()");
      assert.equal(await browser.evaluate('window.restartPresses'), 2, 'one Restart for the Run and one explicit Restart for Update');
      assert.equal(await browser.evaluate("!!document.querySelector('[data-xrb-error-dialog][open]')"), false);
      await browser.evaluate(`progress.show({id:3,kind:'update',state:'done',result:{restartRequired:true,repositories:[],repositoryLines:['Core: updated.']},lines:['full log']})`);
      assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('[data-xrb-rebuild-actions] button')].filter(button=>button.checkVisibility()).map(button=>({text:button.textContent,primary:button.classList.contains('primary')}))"), [{text:'Restart',primary:true}]);
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-copy]').checkVisibility()"), false);
      await browser.evaluate("document.querySelector('[data-xrb-rebuild-close]').click();progress.show({id:4,kind:'host-rebuild',state:'running',lines:['compiling']})");
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-copy]').checkVisibility()"), true, 'returning to output restores Copy');
      await browser.evaluate("document.querySelector('[data-xrb-rebuild-autoclose]').checked=false;progress.render({id:4,kind:'host-rebuild',state:'done',lines:['ready']})");
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-close]').classList.contains('primary')"), true);
      assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('[data-xrb-rebuild-actions] button')].filter(button=>button.checkVisibility()).map(button=>({text:button.textContent,primary:button.classList.contains('primary')}))"), [{text:'Close',primary:true}], 'success ends with one primary Close');
      assert.equal(await browser.evaluate("document.querySelector('[data-xrb-rebuild-copy]').checkVisibility()"), true, 'successful rebuild output keeps Copy');
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

// A job that finished successfully has nothing to retry, also when it needs a restart (a Rebuild's 'Restart needed'):
// Retry shows only for a failed or cancelled job, in every job dialog.
test('job dialogs offer Retry only after a failure or cancel, never after a success', { skip: !process.env.XRB_TEST_BROWSER, timeout: 30000 }, async () => {
  const files = await recoveryFiles();
  const server = recoveryServer(files);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    await withBrowser(async browser => {
      await browser.navigate(origin, 'document.body');
      await browser.evaluate(`(async()=>{
        const {rebuildProgressDialog}=await import('/rebuild-dialog.js');
        window.progress=rebuildProgressDialog();
        progress.setRecovery({retry:()=>{},restart:()=>{}});
      })()`);
      const visible = async (job: object) => browser.evaluate(`(() => { progress.render(${JSON.stringify(job)}); return [...document.querySelectorAll('[data-xrb-rebuild-actions] button')].filter(b => !b.hidden).map(b => b.textContent.trim()); })()`) as Promise<string[]>;
      const successes = [
        { id: 1, kind: 'host-rebuild', state: 'done', result: { restart: true }, lines: ['Rebuild complete.'] },
        { id: 2, kind: 'host-rebuild', state: 'done', lines: ['Rebuild complete.'] },
        { id: 3, kind: 'update', state: 'done', result: { restartRequired: true, repositories: [], repositoryLines: ['Core: updated.'] }, lines: ['done'] },
        { id: 4, kind: 'run', state: 'done', lines: ['ready'] },
        { id: 5, kind: 'preview-run', state: 'done', result: { restart: true }, lines: ['ready'] },
        { id: 6, kind: 'desktop-setup', state: 'done', result: { restartRequired: true }, lines: ['done'] },
        { id: 7, kind: 'desktop-setup', state: 'done', lines: ['done'] },
      ];
      for (const job of successes) assert.equal((await visible(job)).includes('Retry'), false, `no Retry after a successful ${job.kind}${'result' in job ? ' that needs a restart' : ''}`);
      for (const job of [{ id: 8, kind: 'host-rebuild', state: 'failed', error: 'compile failed', lines: ['error'] }, { id: 9, kind: 'run', state: 'failed', error: 'Download failed', lines: ['x'] }, { id: 10, kind: 'host-rebuild', state: 'cancelled', cancelled: true, lines: ['x'] }])
        assert.equal((await visible(job)).includes('Retry'), true, `Retry after a ${job.state} ${job.kind}`);
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  // Build, Export, Publish and prepare use the package job dialog: its Retry shows only for a failure.
  const app = await appSource();
  assert.match(app, /\$\('#job-progress-retry'\)\.hidden = running \|\| !failed \|\| /, 'the package job dialog: Retry only when the job failed');
  assert.match(app, /const failed = !!state\.progressError \|\| job\?\.state === 'failed';/);
});
