import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const dialog = 'dialog[data-ds-error-dialog][open]';
const files = Array.from({ length: 28 }, (_, index) => `src/machine-dependent-setting-${index + 1}.ts`);
const failed = { kind: 'update', state: 'failed', error: 'Workspace updated; core needs attention', lines: ['short log tail only'], result: {
  state: 'failed', restartRequired: true,
  repositories: [
    { role: 'core', state: 'failed', step: 'pull', from: 'a'.repeat(40), to: 'a'.repeat(40), error: 'Pull: Core: local work; reconcile', blockingFiles: files },
    { role: 'workspace', state: 'updated', from: 'b'.repeat(40), to: 'c'.repeat(40) },
  ], steps: [{ id: 'core-build', label: 'Rebuild host', state: 'deferred', reason: 'core source refused' }],
} };

test('failed Update uses the shared error dialog with the full clipboard diagnostics and explicit Retry and Close', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'update-error' });
  const app = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: new URL(app.url).origin });
    await navigate(app.url, '!!document.xrbStatusBar');
    await evaluate(`window.__updatePosts=0; window.__retrySucceeds=false; const realFetch=window.fetch;
      window.fetch=(url,init)=>{
        const route = new URL(url, location.href).pathname;
        if (route==='/api/update/incoming') return Promise.resolve(Response.json({error:'These tests drive the error dialog, not the review'},{status:404}));
        if (route==='/api/host/setup') return Promise.resolve(Response.json({canBuild:true}));
        if (route==='/api/update'&&init?.method==='POST') { ++__updatePosts; return Promise.resolve(Response.json({id:900+__updatePosts,kind:'update',state:'running',lines:[]},{status:202})); }
        if (route==='/api/jobs'&&__updatePosts) return Promise.resolve(Response.json({jobs:[__retrySucceeds ? {id:900+__updatePosts,kind:'update',state:'done',result:{title:'Updated',restartRequired:false},lines:[]} : {id:900+__updatePosts,...${JSON.stringify(failed)}}]}));
        return realFetch(url,init);
      };
      window.__start=async()=>{const {updateInPlace}=await import('/features/console/rebuild-dialog.ts');return updateInPlace(location.origin);};`);
    await evaluate('__start()');
    const width = `document.querySelector('${dialog}').getBoundingClientRect().width`;
    const viewportSize = `innerWidth + 'x' + innerHeight`, ownViewport = await evaluate(viewportSize);
    assert.equal(await evaluate(`document.querySelector('${dialog}').matches('.ds-dialog-small')`), true, 'Update uses the shared small dialog frame');
    for (const viewport of [900, 380]) {
      await send('Emulation.setDeviceMetricsOverride', { width: viewport, height: 800, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate(width), Math.min(420, viewport - 32), `the shared stylesheet bounds the dialog at ${viewport}px`);
    }
    await send('Emulation.clearDeviceMetricsOverride');
    // Chrome answers the clear before the page has its own size back, and the page can show the first emulated size on
    // the way. The Copy press below clicks a position, so the button is measured only at the page's own size: measured
    // sooner, the click lands beside the button and nothing is copied.
    for (let i = 0; i < 100 && await evaluate(viewportSize) !== ownViewport; i++) await sleep(30);
    assert.equal(await evaluate(viewportSize), ownViewport, 'the page has its own size back once emulation is cleared');
    const details = await evaluate(`document.querySelector('${dialog} [data-error-details]').textContent`);
    const state = await evaluate(`(()=>{const d=document.querySelector('${dialog}'),p=d.querySelector('[data-error-message]'),log=d.querySelector('pre');return {
      title:d.querySelector('h3').textContent, message:p.textContent, tooltip:!!p.closest('[title],[data-tooltip],[data-ds-tooltip-title]'),
      focus:document.activeElement.textContent, buttons:[...d.querySelectorAll('.ds-dialog-actions button:not([hidden])')].map(b=>b.textContent),
      scrollable:log.scrollHeight>log.clientHeight, old:!!document.querySelector('[data-ds-rebuild-dialog][open]')};})()`);
    assert.deepEqual(state, { title: 'Update needs attention', message: 'Local changes in the core would be overwritten. Reconcile them, then retry.', tooltip: false, focus: 'Close', buttons: ['Close', 'Retry', 'Restart'], scrollable: true, old: false });
    await evaluate(`import('/design-system/enhancers/error-dialog.js').then(({showErrorDialog}) => { showErrorDialog({ title: 'Something went wrong',
      message: 'Apps could not refresh.', details: 'HTTP 500: project inventory' }); })`);
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-title]').textContent`), 'Update needs attention');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-retry]').hidden`), false, 'a newer error leaves Update recovery intact');
    for (const file of files) assert.ok(details.includes(JSON.stringify(file)), file);
    assert.match(details, /Core:[\s\S]*Workspace:[\s\S]*Pending: Rebuild host \(deferred\).*core source refused/);
    assert.doesNotMatch(details, /short log tail only|…/);
    const copy = await evaluate(`(()=>{const r=document.querySelector('${dialog} [data-error-copy]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...copy, button: 'left', clickCount: 1 });
    for (let i = 0; i < 50 && !await evaluate(`!!document.querySelector('${dialog} .ds-copy-pill.is-shown')`); i++) await sleep(20);
    assert.equal(await evaluate(`document.querySelector('${dialog} .ds-copy-pill')?.textContent ?? null`), 'Copied', 'pressing Copy copies the details and confirms it');
    const copied = await evaluate('navigator.clipboard.readText()');
    assert.equal(copied.replace(/\r\n/g, '\n'), details);
    await evaluate(`document.querySelector('${dialog} [data-error-close]').click()`);
    const queued = `document.querySelector('${dialog} [data-error-title]')?.textContent === 'Something went wrong'`;
    for (let i = 0; i < 50 && !await evaluate(queued); i++) await sleep(20);
    assert.equal(await evaluate(queued), true, 'the generic error opens after Update is closed');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-details]').textContent`), 'HTTP 500: project inventory');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-retry]').hidden`), true);
    await evaluate(`document.querySelector('${dialog} [data-error-close]').click()`);
    assert.equal(await evaluate(`!!document.querySelector('${dialog}') || __updatePosts!==1`), false);
    await evaluate('__start()');
    await evaluate(`__retrySucceeds = true; const retry=document.querySelector('${dialog} [data-error-retry]'); retry.click(); retry.click();`);
    for (let i = 0; i < 100 && !await evaluate(`document.querySelector('[data-ds-rebuild-dialog][open] [data-ds-rebuild-title]')?.textContent === 'Updated successfully'`); i++) await sleep(30);
    assert.equal(await evaluate(`document.querySelector('[data-ds-rebuild-dialog][open] [data-ds-rebuild-title]')?.textContent`), 'Updated successfully');
    assert.equal(await evaluate('__updatePosts'), 3, 'one Retry, no duplicate start');
  });
});

for (const holdStart of [false, true]) test(`dismissing Update Retry during a stalled ${holdStart ? 'start response' : 'status read'} releases queued errors`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'update-retry-queue' });
  const app = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  const progress = '[data-ds-rebuild-dialog][open]';
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(app.url, '!!document.xrbStatusBar');
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(label);
    };
    await evaluate(`{
      const realFetch=window.fetch;
      window.updatePosts=0; window.cancelPosts=0;
      window.fetch=(url,init)=>{
        const route=new URL(url,location.href).pathname;
        if (route==='/api/update/incoming') return Promise.resolve(Response.json({error:'These tests drive the error dialog, not the review'},{status:404}));
        if(route==='/api/host/setup')return Promise.resolve(Response.json({canBuild:true}));
        if(route==='/api/update'&&init?.method==='POST'){
          const response=Response.json({id:900+(++updatePosts),kind:'update',state:'running',lines:[]},{status:202});
          if(updatePosts===2&&${holdStart})return new Promise(resolve=>{window.acknowledgeRetry=()=>resolve(response);});
          return Promise.resolve(response);
        }
        if(route==='/api/jobs'&&updatePosts===1)return Promise.resolve(Response.json({jobs:[{id:901,...${JSON.stringify(failed)}}]}));
        if(route==='/api/jobs'&&updatePosts===2)return new Promise(resolve=>{window.finishRetry=()=>resolve(Response.json({jobs:[{id:902,kind:'update',state:'done',lines:[],result:{title:'Updated',restartRequired:false}}]}));});
        if(route==='/api/jobs/902/cancel'){++cancelPosts;return Promise.resolve(Response.json({}));}
        return realFetch(url,init);
      };
    }`);
    await evaluate(`import('/features/console/rebuild-dialog.ts').then(({updateInPlace})=>updateInPlace(location.origin))`);
    await evaluate(`import('/design-system/enhancers/error-dialog.js').then(({showErrorDialog})=>{showErrorDialog({title:'Apps could not refresh',message:'Try again later.',details:'HTTP 500: project inventory'});})`);
    await evaluate(`document.querySelector('${dialog} [data-error-retry]').click()`);
    const stalled = holdStart ? 'window.acknowledgeRetry' : 'window.finishRetry';
    await until(`!!${stalled} && !!document.querySelector('${progress}')`, 'Retry progress opens before the held response');
    assert.equal(await evaluate(`!!document.querySelector('${dialog}')`), false, 'the queued error does not cover progress');
    await evaluate(`document.querySelector('${progress} [data-ds-rebuild-x]').click()`);
    await until(`document.querySelector('${dialog} [data-error-title]')?.textContent==='Apps could not refresh'`, 'the Apps notice opens while the Retry read is held');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-details]').textContent`), 'HTTP 500: project inventory');
    if (holdStart) {
      await evaluate('window.acknowledgeRetry()');
      await until('!!window.finishRetry', 'the job is followed after the start is acknowledged');
      assert.equal(await evaluate(`!!document.querySelector('${progress}')`), false, 'a late acknowledgement does not reopen progress');
      assert.equal(await evaluate(`document.activeElement.matches('${dialog} [data-error-close]')`), true, 'the Apps notice retains focus');
    }
    await evaluate('window.finishRetry()');
    await until(`document.querySelector('[data-ds-rebuild-title]').textContent==='Updated successfully'`, 'the job can finish after progress is dismissed');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-title]').textContent`), 'Apps could not refresh', 'the late job status does not replace the current notice');
    assert.deepEqual(await evaluate('[updatePosts,cancelPosts]'), [2, 0]);
  });
});

for (const outcome of ['job failed', 'start refused', 'dismissed before refusal', 'Run owns progress', 'Update owns progress during Run refusal', 'Update owns progress during Run status refusal'] as const) test(`Update after desktop setup: ${outcome}`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'update-after-setup' }), workspace = path.join(root, 'workspace');
  const runAfterUpdate = outcome === 'Run owns progress';
  const runBeforeUpdate = outcome.startsWith('Update owns');
  const refuseRunStart = outcome === 'Update owns progress during Run refusal';
  const withRun = runAfterUpdate || runBeforeUpdate;
  if (withRun) {
    const project = path.join(workspace, 'projects/Apps/fixture-app');
    await fs.mkdir(path.join(project, 'dist'), { recursive: true });
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Fixture app', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
    await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Fixture app</title>');
  }
  const app = createServer({ repo: withRun ? path.resolve(import.meta.dirname, '../../..') : path.join(root, 'core'), workspace, port: await freePort() });
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  const checklist = '[data-desktop-setup][open]', progress = '[data-ds-rebuild-dialog][open]';
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(app.url, '!!document.xrbStatusBar');
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(30); }
      assert.fail(label);
    };
    const start = '#run-dock button.ds-run-button';
    if (withRun) {
      await evaluate(`document.querySelector('[data-id="fixture-app"]').click()`);
      await until(`document.querySelector('${start}')?.disabled===false`, 'the Apps Run button is enabled');
    }
    const refusal = 'Another job is already running';
    const runRefusal = 'Run refused by fixture';
    const admit = outcome === 'job failed' || runBeforeUpdate;
    await evaluate(`{
      const realFetch=window.fetch;
      window.setupPosts=0; window.updatePosts=0; window.runPosts=0; window.installed=false;
      let updateAdmitted=false;
      const setupJob={id:950,kind:'desktop-setup',title:'Install native libraries',state:'running',lines:[]};
      const runJob={id:952,kind:'run',projectId:'fixture-app',state:'running',lines:[],cancellable:true};
      window.fetch=(url,init)=>{
        const route=new URL(url,location.href).pathname;
        if (route==='/api/update/incoming') return Promise.resolve(Response.json({error:'These tests drive the error dialog, not the review'},{status:404}));
        if(route==='/api/host/setup') {
          if(init?.method==='POST') { ++setupPosts; return Promise.resolve(Response.json(setupJob,{status:202})); }
          return Promise.resolve(Response.json({canBuild:installed,busy:false,revision:'setup',steps:[{id:'native-deps',label:'Native libraries',state:installed?'ready':'missing',action:'native-deps'}]}));
        }
        if(route.endsWith('/fixture-app/run')&&init?.method==='POST') {
          ++runPosts;
          if (${refuseRunStart}) return new Promise(resolve=>{window.refuseRun=()=>resolve(Response.json({error:${JSON.stringify(runRefusal)}},{status:409}));});
          return Promise.resolve(Response.json(runJob,{status:202}));
        }
        if(route==='/api/update'&&init?.method==='POST') {
          ++updatePosts;
          return new Promise(resolve=>{window.answerStart=()=>{
            updateAdmitted=${admit};
            resolve(updateAdmitted ? Response.json({id:951,kind:'update',state:'running',lines:[]},{status:202})
              : Response.json({error:${JSON.stringify(refusal)}},{status:409}));
          };});
        }
        if(route==='/api/jobs'&&runPosts&&!${refuseRunStart}&&!window.answerRunStatus) return new Promise(resolve=>{
          window.answerRunStatus=()=>resolve(${runAfterUpdate} ? Response.json({jobs:[{...runJob,state:'done'}]})
            : Response.json({error:${JSON.stringify(runRefusal)}},{status:409}));
        });
        if(route==='/api/jobs'&&updateAdmitted) return new Promise(resolve=>{window.failUpdate=()=>resolve(Response.json({jobs:[{id:951,...${JSON.stringify(failed)}}]}));});
        if(route==='/api/jobs'&&setupPosts) { installed=true; return Promise.resolve(Response.json({jobs:[{...setupJob,state:'done'}]})); }
        return realFetch(url,init);
      };
    }`);
    const progressTitle = `document.querySelector('${progress} [data-ds-rebuild-title]')?.textContent`;
    if (runBeforeUpdate) {
      await evaluate(`document.querySelector('${start}').click()`);
      if (refuseRunStart) await until('!!window.refuseRun', 'the Run POST is held');
      else {
        await until(`!!window.answerRunStatus`, 'the Run is following its job and its status request is held');
        assert.equal(await evaluate(`!!document.querySelector('${progress}')`), false, 'a Run preparing opens no progress dialog');
      }
    }
    await evaluate(`void (window.updateWork=import('/features/console/rebuild-dialog.ts').then(({updateInPlace})=>updateInPlace(location.origin)))`);
    await until(`!!document.querySelector('${checklist} [data-desktop-install="native-deps"]')`, 'the missing prerequisite checklist appears');
    assert.equal(await evaluate(`document.querySelector('${checklist} [data-desktop-build]').disabled`), true);
    await evaluate(`document.querySelector('${checklist} [data-desktop-install="native-deps"]').click()`);
    await until(`document.querySelector('${checklist} [data-desktop-build]')?.disabled===false`, 'install finishes and the checklist offers Update');
    assert.equal(await evaluate(`!!document.querySelector('${progress}')`), false, 'the installer closed its own progress');
    assert.deepEqual(await evaluate('[setupPosts,updatePosts]'), [1, 0]);
    await evaluate(`document.querySelector('${checklist} [data-desktop-build]').click()`);
    await until('!!window.answerStart', 'the newly confirmed Update sends its start request');
    assert.equal(await evaluate(`!!document.querySelector('${progress}')`), true, 'confirmation opens fresh progress');
    const dismissed = outcome === 'dismissed before refusal' || runAfterUpdate;
    if (dismissed) {
      await evaluate(`document.querySelector('${progress} [data-ds-rebuild-x]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('${progress}')`), false);
      if (runAfterUpdate) {
        await evaluate(`document.querySelector('${start}').click()`);
        await until(`!!window.answerRunStatus`, 'the real Run follows its own job');
        assert.equal(await evaluate(`!!document.querySelector('${progress}')`), false, 'the real Run opens no progress dialog');
      }
    }
    if (runBeforeUpdate) {
      const updateTitle = await evaluate(progressTitle);
      assert.match(updateTitle, /^Updating\b/);
      await evaluate(refuseRunStart ? 'window.refuseRun()' : 'window.answerRunStatus()');
      const runToast = refuseRunStart ? 'run-start-failed' : 'maintenance-progress-failed';
      await until(`document.querySelector('[data-toast-id="${runToast}"]')?.textContent.includes(${JSON.stringify(runRefusal)})`, 'the older Run reports its refusal non-modally');
      assert.equal(await evaluate(progressTitle), updateTitle, 'the Run refusal leaves Update progress visible and unchanged');
      assert.equal(await evaluate(`!!document.querySelector('${dialog}')`), false);
    }
    await evaluate('window.answerStart()');
    if (admit) {
      await until('!!window.failUpdate', 'the accepted Update is followed');
      assert.equal(await evaluate(`!!document.querySelector('${progress}')`), true);
      await evaluate('window.failUpdate()');
    }
    await evaluate('window.updateWork.then(()=>true)');
    if (dismissed) {
      assert.equal(await evaluate(`!!document.querySelector('${dialog}')`), false, 'a late refusal does not open an error modal');
      assert.equal(await evaluate(progressTitle), undefined, 'the refusal leaves the dismissed state untouched and no Run progress opens');
      assert.match(await evaluate(`document.querySelector('[data-toast-id="maintenance-start-failed"]')?.textContent ?? ''`), /Another job is already running/);
      if (runAfterUpdate) {
        await evaluate('window.answerRunStatus()');
        await until(`document.querySelector('${start}')?.getAttribute('aria-label')==='Start'`, 'the mocked Run finishes following its own job');
      }
    } else {
      assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-title]')?.textContent`), 'Update needs attention');
      assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-retry]').hidden`), false);
    }
    assert.deepEqual(await evaluate('[setupPosts,updatePosts]'), [1, 1]);
  });
});
