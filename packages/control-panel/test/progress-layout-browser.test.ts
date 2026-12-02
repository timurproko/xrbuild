import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';

test('shared progress spacing and compact details keep maintenance logs stable', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const index = await fs.readFile(path.join(ui, 'index.html'), 'utf8');
  const jobDialog = index.match(/<dialog\b[^>]*id="job-progress"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(jobDialog, 'exercise the actual job progress template');
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname;
    if (pathname === '/') {
      res.setHeader('content-type', 'text/html');
      res.end(`<!doctype html><link rel="stylesheet" href="/design-system.css"><main></main>${jobDialog}`); return;
    }
    const file = path.resolve(ui, '.' + pathname);
    if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
    try { res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(await fs.readFile(file)); }
    catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('main')");
      await evaluate(`(async()=>{const {rebuildProgressDialog}=await import('/rebuild-dialog.js');window.progress=rebuildProgressDialog();progress.show({id:1,kind:'host-rebuild',state:'running',lines:['build']});})()`);
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme='${theme}'`);
        for (const width of [1000, 380]) {
          await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
          for (const kind of ['rebuild', 'job', 'compact']) {
            await evaluate(`(()=>{progress.close();const job=document.querySelector('#job-progress');if(job.open)job.close();
              window.d= '${kind}'==='job'?job:progress.element;
              d.classList.toggle('xrb-progress-dialog-compact-details','${kind}'==='compact');d.showModal();})()`);
            let shortHeight = 0;
            for (const count of [1, 50]) {
              await evaluate(`d.querySelector('.log').textContent=Array.from({length:${count}},(_,i)=>'output '+i+' '+ 'long-path/'.repeat(10)).join(String.fromCharCode(10))`);
              const geometry = await evaluate(`(()=>{const header=d.querySelector('.xrb-progress-status').getBoundingClientRect(),block=d.querySelector('.xrb-copy-block').getBoundingClientRect(),log=d.querySelector('.log'),actions=d.querySelector('.ask-buttons').getBoundingClientRect(),copy=d.querySelector('.xrb-copy-action').getBoundingClientRect();return {gap1:block.top-header.bottom,gap2:actions.top-block.bottom,height:log.getBoundingClientRect().height,scroll:log.scrollHeight>log.clientHeight,overflow:d.scrollWidth>d.clientWidth,copyTop:copy.top-block.top,copyRight:block.right-copy.right}})()`);
              assert.equal(geometry.gap1, 16, `${theme}/${width}/${kind}: header gap`);
              assert.equal(geometry.gap2, 16, `${theme}/${width}/${kind}: action gap`);
              assert.equal(geometry.overflow, false);
              assert.equal(geometry.copyTop, 4); assert.equal(geometry.copyRight, 6);
              if (kind === 'compact') {
                assert.ok(geometry.height >= 112 && geometry.height <= 168);
                if (count === 50) assert.equal(geometry.scroll, true);
              } else {
                assert.equal(geometry.height, 264, 'maintenance log keeps min(33vh, 280px)');
              }
              if (count === 1) shortHeight = geometry.height;
              else if (kind !== 'compact') assert.equal(geometry.height, shortHeight);
            }
          }
        }
      }
      await evaluate('progress.dispose()');
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
