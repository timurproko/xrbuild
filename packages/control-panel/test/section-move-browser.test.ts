import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

for (const phase of ['PUT', 'reload']) test(`a drop during the preceding ${phase} persists; a refused move says why`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'section-move' });
  const core = path.join(workspace, 'core');
  const project = async (rel: string) => {
    const dir = path.join(workspace, 'projects', rel);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: path.basename(rel), kind: 'app', entry: 'dist' }));
  };
  await project('core/first');
  await project('core/second');
  await project('core/held');
  await fs.mkdir(path.join(workspace, 'projects/apps'));
  await fs.writeFile(path.join(workspace, 'xrb-panel.json'), JSON.stringify({ sections: [{ name: 'core', items: ['first', 'second', 'held'] }, { name: 'apps', items: [] }] }));
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ evaluate, navigate }) => {
    const groups = () => evaluate(`[...document.querySelectorAll('#projects .sec')].map(s=>[s.querySelector('.sec-name').textContent,[...s.querySelectorAll('.proj')].map(p=>p.dataset.id)])`);
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===3`);
    // Hold the first write or its reload. The projects-changed event can also start a reload.
    await evaluate(`{
      window.__puts = [];
      const fetchNow = window.fetch, gate = new Promise(resolve => window.__release = resolve);
      window.fetch = async (url, opts) => {
        const write = url === '/api/layout' && opts?.method === 'PUT';
        if (write && '${phase}' === 'PUT' && !window.__puts.length) {
          window.__waiting = true;
          await gate;
        }
        const reload = url === '/api/projects' && window.__puts.length === 1;
        const response = await fetchNow(url, opts);
        if (write) window.__puts.push(response.status);
        if (reload && '${phase}' === 'reload') {
          window.__waiting = true;
          await gate;
        }
        return response;
      };
    }`);
    const drop = (id: string) => evaluate(`{const p=document.querySelector('.proj[data-id="${id}"]'), target=document.querySelector('.sec[data-sec="1"] .sec-head'), data=new DataTransfer();p.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:data}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));p.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:data}))}`);
    const folders = async () => Object.fromEntries(await Promise.all(['core', 'apps'].map(async section => [section, (await fs.readdir(path.join(workspace, 'projects', section)).catch(() => [])).filter(name => !name.startsWith('.')).sort()])));
    // The second drop lands while the first is still being saved: it shows at once and is saved after it.
    await drop('first');
    await until(`window.__waiting`);
    assert.deepEqual(await evaluate('window.__puts'), phase === 'reload' ? [200] : []);
    await drop('second');
    assert.deepEqual(await groups(), [['core', ['held']], ['apps', ['first', 'second']]], 'both show at once');
    await evaluate('window.__release()');
    await until(`window.__puts.length===2`);
    assert.deepEqual(await evaluate(`window.__puts`), [200, 200], 'neither save is refused');
    assert.deepEqual(await folders(), { core: ['held'], apps: ['first', 'second'] });
    assert.equal(await evaluate(`document.querySelector('#ask').open`), false);
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length===3`);
    assert.deepEqual(await groups(), [['core', ['held']], ['apps', ['first', 'second']]], 'the moves survive a reload');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(workspace, 'xrb-panel.json'), 'utf8')).sections, [{ name: 'core', items: ['held'] }, { name: 'apps', items: ['first', 'second'] }]);
    // A live delivery folder cannot move: the card returns and a notice says why.
    const held = path.join(workspace, 'projects/core/held');
    await fs.writeFile(path.join(held, '.delivery-live'), JSON.stringify({ version: 1, folder: held, expiresAt: new Date(Date.now() + 3600000).toISOString() }));
    await evaluate(`{window.__puts=[];const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='PUT')window.__puts.push(r.status);return r}}`);
    await drop('held');
    await until(`window.__puts.length===1`);
    await until(`document.querySelector('.sec[data-sec="0"] .proj[data-id="held"]')!==null`);
    assert.deepEqual(await evaluate(`window.__puts`), [409]);
    assert.deepEqual(await groups(), [['core', ['held']], ['apps', ['first', 'second']]], 'the card is back in its section');
    const notice = await evaluate(`(()=>{const t=document.querySelector('.xrb-toast[data-toast-id="layout-refused"]');return t&&{tone:t.dataset.tone,title:t.querySelector('strong').textContent,text:t.querySelector('.xrb-toast-text').textContent,box:t.getBoundingClientRect().width>0}})()`);
    assert.equal(notice?.title, 'Not moved');
    assert.equal(notice.tone, 'err');
    assert.equal(notice.box, true, 'the notice is visible');
    assert.match(notice.text, /^held cannot be moved: its folder is a live delivery folder until .+ Turn live delivery off for it, or wait until it ends\.$/);
    assert.equal(await evaluate(`document.querySelector('#ask').open`), false, 'no generic failure dialog');
    assert.deepEqual(await folders(), { core: ['held'], apps: ['first', 'second'] }, 'the live folder stayed where it was');
  });
});
