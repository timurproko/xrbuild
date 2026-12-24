import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { JobRunner } from '../src/jobs.ts';
import { isUiModule, serveUiModule, serveVendorModule } from '../src/ui-modules.ts';
import { withBrowser } from './browser-fixture.ts';

test('maintenance Cancel in Chrome', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  // Reuse the browser under its startup budget; each job gets a fresh server and its own 30-second journey.
  await withBrowser(async browser => {
    for (const kind of ['host-rebuild', 'update'] as const) {
      let completed = false;
      await t.test(`${kind} shows a real footer Cancel, reports request failure, stops work and closes only on cancelled result`, { timeout: 30000 }, async t => {
        const jobs = new JobRunner(); let rejectCancel = true, restarts = 0, laterStep = false;
        const job = jobs.start(kind, null, kind, async ctx => {
          if (kind === 'update') ctx.line('step pull');
          await ctx.run(process.execPath, ['-e', 'console.log("active command");setInterval(()=>{},1000)']);
          laterStep = true;
        });
        t.after(async () => { if (!job.endedMs) { jobs.cancel(job.id); await jobs.wait(job); } });
        const server = createServer(async (req, res) => {
          const json = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
          if (req.url === '/api/jobs') return json(200, { jobs: jobs.list() });
          if (req.url === `/api/jobs/${job.id}`) return json(200, job);
          if (req.url === `/api/jobs/${job.id}/cancel`) {
            if (rejectCancel) { rejectCancel = false; return json(409, { error: 'Temporary refusal' }); }
            jobs.cancel(job.id); return json(200, job);
          }
          if (req.url === '/api/restart') { restarts++; return json(200, {}); }
          if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end('<html><head><script type="importmap">{"imports":{"react":"/vendor/react.js","react/jsx-runtime":"/vendor/react-jsx-runtime.js","react-dom":"/vendor/react-dom.js","react-dom/client":"/vendor/react-dom-client.js"}}</script><link rel="stylesheet" href="/design-system/design-system.css"></head><body></body></html>'); }
          // The rebuild dialog's markup is a React module that imports React through the page's import map.
          if (req.url!.startsWith('/vendor/') && await serveVendorModule(res, req.url!.slice('/vendor/'.length))) return;
          if (req.url!.startsWith('/react/') && isUiModule(req.url!)) return serveUiModule(res, path.join(import.meta.dirname, '../ui'), req.url!);
          if (!/^\/[a-z-]+\.(js|css)$/.test(req.url!)) { res.writeHead(404); return res.end(); }
          try { res.setHeader('content-type', req.url!.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(await fs.readFile(path.join(import.meta.dirname, '../ui', req.url!.slice(1)))); }
          catch { res.writeHead(404); res.end(); }
        });
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }));
        const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
        await browser.navigate(origin, `document.readyState === 'complete'`);
        await browser.evaluate(`(async()=>{const {followStartedJobInPlace}=await import('/features/console/rebuild-dialog.js');window.result=followStartedJobInPlace(location.origin,${JSON.stringify(job)});})()`);
        for (const [theme, width] of [['light', 1200], ['dark', 1200], ['dark', 360]] as const) {
          await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
          await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
          const layout = await browser.evaluate(`(()=>{const q=s=>document.querySelector(s),cancel=q('[data-xrb-rebuild-cancel]'),toggle=q('[data-xrb-rebuild-autoclose]').closest('label'),a=cancel.getBoundingClientRect(),b=toggle.getBoundingClientRect(),footer=q('[data-xrb-rebuild-actions]').getBoundingClientRect();
            return {visible:cancel.checkVisibility(),autoClose:toggle.checkVisibility(),sameRow:Math.abs(a.y+a.height/2-b.y-b.height/2)<2,right:a.x>b.right,footerRight:Math.abs(footer.right-a.right)<2 && a.top>=footer.top && a.bottom<=footer.bottom,border:getComputedStyle(q('[data-xrb-rebuild-output]')).borderWidth,title:q('[data-xrb-rebuild-title]').textContent,message:q('[data-xrb-rebuild-message]').textContent};})()`);
          assert.equal(layout.visible, true); assert.equal(layout.border, '0px');
          if (kind === 'update') {
            assert.equal(layout.autoClose, false, 'Update restarts on its own');
            assert.equal(layout.footerRight, true, 'Cancel occupies the right edge of the Update footer');
          } else {
            assert.equal(layout.autoClose, true); assert.equal(layout.sameRow, true); assert.equal(layout.right, true);
          }
          // The step count follows the title, never the description (panel feedback conventions).
          assert.equal(layout.title, kind === 'update' ? 'Updating (4/6)' : 'Rebuilding');
          if (kind === 'update') assert.equal(layout.message, 'Apply latest changes…');
          if (process.env.XRB_TEST_ARTIFACTS) {
            const image = await browser.send('Page.captureScreenshot', { format: 'png' });
            await fs.writeFile(path.join(process.env.XRB_TEST_ARTIFACTS, `${kind}-cancel-${theme}-${width}.png`), Buffer.from(image.data, 'base64'));
          }
        }
        await browser.evaluate(`new Promise(resolve => {
          const dialog = document.querySelector('dialog');
          const cancel = dialog.querySelector('[data-xrb-rebuild-cancel]');
          const message = dialog.querySelector('[data-xrb-rebuild-message]');
          const observer = new MutationObserver(() => {
            if (cancel.disabled || !message.textContent.includes('Temporary refusal')) return;
            observer.disconnect();
            resolve();
          });
          observer.observe(dialog, { attributes: true, childList: true, characterData: true, subtree: true });
          cancel.click();
        })`);
        assert.equal(await browser.evaluate(`document.querySelector('dialog').open`), true);
        assert.match(await browser.evaluate(`document.querySelector('[data-xrb-rebuild-message]').textContent`), /Could not cancel: Temporary refusal/);
        assert.equal(await browser.evaluate(`document.querySelector('[data-xrb-rebuild-cancel]').disabled`), false);
        await browser.evaluate(`document.querySelector('[data-xrb-rebuild-cancel]').click()`);
        const ended = await browser.evaluate('window.result');
        assert.equal(ended.cancelled, true); assert.equal(ended.state, 'cancelled'); assert.match(ended.error, /cancelled/);
        assert.equal(await browser.evaluate(`document.querySelector('dialog').open`), false);
        assert.match(await browser.evaluate(`document.querySelector('.xrb-toast').textContent`), /cancelled/);
        assert.equal(laterStep, false); assert.equal(restarts, 0);
        completed = true;
      });
      // Node reports a failed subtest without rejecting t.test; keep the browser failure capture on that page.
      if (!completed) throw new Error(`${kind} Cancel journey failed`);
    }
  });
});
