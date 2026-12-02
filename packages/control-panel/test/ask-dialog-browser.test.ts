import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('panel dialogs close on Cancel and answer on confirm: Delete project sends its request', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const workspace = await fs.mkdtemp(path.join(REPO, '.artifacts/ask-dialog-'));
  const core = path.join(workspace, 'core');
  const dir = path.join(workspace, 'projects/Unsorted/doomed');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'doomed', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(expr); };
    await navigate(panel.url, `!!document.querySelector('.proj[data-id="doomed"]')`);
    // Record the delete request without moving a folder to the Recycle Bin.
    await evaluate(`window.errors=[];addEventListener('error',e=>errors.push(e.message));window.deletes=0;const original=fetch;window.fetch=(url,init)=>{if(init?.method==='POST'&&String(url).endsWith('/delete')){deletes++;return Promise.resolve(new Response('{"deleted":"doomed"}',{headers:{'content-type':'application/json'}}));}return original(url,init);}`);
    const openDelete = `(()=>{const row=document.querySelector('.proj[data-id="doomed"]'),r=row.getBoundingClientRect();row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.x+10,clientY:r.y+10}));document.querySelector('#ctx-menu button[data-act="delete"]').click();})()`;
    await evaluate(openDelete);
    await until(`document.querySelector('#ask').open`);
    await evaluate(`document.querySelector('#ask-cancel').click()`);
    await until(`!document.querySelector('#ask').open`);
    assert.equal(await evaluate('deletes'), 0, 'Cancel deletes nothing');
    await evaluate(openDelete);
    await until(`document.querySelector('#ask').open`);
    await evaluate(`document.querySelector('#ask-ok').click()`);
    await until(`!document.querySelector('#ask').open && deletes===1`);
    assert.deepEqual(await evaluate('errors'), [], 'closing a dialog throws nothing');
  });
});
