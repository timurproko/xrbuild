import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

const dialog = 'dialog[data-xrb-error-dialog][open]';
const files = Array.from({ length: 28 }, (_, index) => `src/machine-dependent-setting-${index + 1}.ts`);
const failed = { kind: 'update', state: 'failed', error: 'Workspace updated; core needs attention', lines: ['short log tail only'], result: {
  state: 'failed', restartRequired: true,
  repositories: [
    { role: 'core', state: 'failed', step: 'pull', from: 'a'.repeat(40), to: 'a'.repeat(40), error: 'Pull: Core: local work; reconcile', blockingFiles: files },
    { role: 'workspace', state: 'updated', from: 'b'.repeat(40), to: 'c'.repeat(40) },
  ], steps: [{ id: 'core-build', label: 'Rebuild host', state: 'deferred', reason: 'core source refused' }],
} };

test('failed Update uses the shared error dialog with the full clipboard diagnostics and explicit Retry and Close', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60_000 }, async t => {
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
        if (route==='/api/host/setup') return Promise.resolve(Response.json({canBuild:true}));
        if (route==='/api/update'&&init?.method==='POST') { ++__updatePosts; return Promise.resolve(Response.json({id:900+__updatePosts,kind:'update',state:'running',lines:[]},{status:202})); }
        if (route==='/api/jobs'&&__updatePosts) return Promise.resolve(Response.json({jobs:[__retrySucceeds ? {id:900+__updatePosts,kind:'update',state:'done',result:{title:'Updated',restartRequired:false},lines:[]} : {id:900+__updatePosts,...${JSON.stringify(failed)}}]}));
        return realFetch(url,init);
      };
      window.__start=async()=>{const {updateInPlace}=await import('/rebuild-dialog.js');return updateInPlace(location.origin);};`);
    await evaluate('__start()');
    const sized = `document.querySelector('${dialog}').getBoundingClientRect().width === Math.min(540, innerWidth - 32)`;
    for (let i = 0; i < 50 && !await evaluate(sized); i++) await sleep(20);
    assert.equal(await evaluate(sized), true, 'the panel-only stylesheet bounds the dialog');
    const details = await evaluate(`document.querySelector('${dialog} [data-error-details]').textContent`);
    const state = await evaluate(`(()=>{const d=document.querySelector('${dialog}'),p=d.querySelector('[data-error-message]'),log=d.querySelector('pre');return {
      title:d.querySelector('h3').textContent, message:p.textContent, tooltip:!!p.closest('[title],[data-tooltip],[data-xrb-tooltip-title]'),
      focus:document.activeElement.textContent, buttons:[...d.querySelectorAll('.xrb-dialog-actions button:not([hidden])')].map(b=>b.textContent),
      scrollable:log.scrollHeight>log.clientHeight, old:!!document.querySelector('[data-xrb-rebuild-dialog][open]')};})()`);
    assert.deepEqual(state, { title: 'Update needs attention', message: 'Local changes in the core would be overwritten. Reconcile them, then retry.', tooltip: false, focus: 'Close', buttons: ['Close', 'Retry', 'Restart'], scrollable: true, old: false });
    await evaluate(`import('/error-dialog.js').then(({showErrorDialog}) => { showErrorDialog({ title: 'Something went wrong',
      message: 'Apps could not refresh.', details: 'HTTP 500: project inventory' }); })`);
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-title]').textContent`), 'Update needs attention');
    assert.equal(await evaluate(`document.querySelector('${dialog} [data-error-retry]').hidden`), false, 'a newer error leaves Update recovery intact');
    for (const file of files) assert.ok(details.includes(JSON.stringify(file)), file);
    assert.match(details, /Core:[\s\S]*Workspace:[\s\S]*Pending: Rebuild host \(deferred\).*core source refused/);
    assert.doesNotMatch(details, /short log tail only|…/);
    const copy = await evaluate(`(()=>{const r=document.querySelector('${dialog} [data-error-copy]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...copy, button: 'left', clickCount: 1 });
    for (let i = 0; i < 50 && !await evaluate(`!!document.querySelector('${dialog} .xrb-copy-pill.is-shown')`); i++) await sleep(20);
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
    for (let i = 0; i < 100 && !await evaluate(`document.querySelector('[data-xrb-rebuild-dialog][open] [data-xrb-rebuild-title]')?.textContent === 'Updated successfully'`); i++) await sleep(30);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-rebuild-dialog][open] [data-xrb-rebuild-title]')?.textContent`), 'Updated successfully');
    assert.equal(await evaluate('__updatePosts'), 3, 'one Retry, no duplicate start');
  });
});
