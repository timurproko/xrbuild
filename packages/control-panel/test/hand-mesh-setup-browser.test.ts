import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { isUiModule, serveUiModule } from '../src/ui-modules.ts';

test('the setup dialog asks for a required file, waits for it, then copies it before starting the install', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui'), received: { headers: http.IncomingHttpHeaders; body: string }[] = [], installs: unknown[] = [];
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname;
    const json = (value: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(value)); };
    let body = ''; for await (const chunk of req) body += chunk;
    if (pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/features/hands/hands.css"><main></main>'); return; }
    if (pathname === '/api/hands/postprocessing/setup-plan') return json({ owner: 'workspace:surface', kind: 'cpu', label: 'CPU runtime', consent: 'c0ffee', installed: false, refresh: false,
      destination: 'home', downloadBytes: 0, installedBytes: 0, licences: [], items: [], input: { label: 'Licensed model archive (models.zip)', accept: '.zip' } });
    if (pathname === '/api/hands/postprocessing/setup-input') { received.push({ headers: req.headers, body }); return json({ input: 'input-1' }); }
    if (pathname === '/api/hands/postprocessing/setup') { installs.push(JSON.parse(body)); return json({ id: 'job-1', state: 'done', lines: ['done'] }); }
    if (pathname === '/api/jobs') return json({ jobs: [] });
    if (isUiModule(pathname)) return serveUiModule(res, ui, pathname);
    const file = path.resolve(ui, '.' + pathname);
    if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
    try { res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(await fs.readFile(file)); } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('main')");
      await evaluate(`(async()=>{const {openMeshSetup}=await import('/features/hands/hands-mesh-setup.js');window.result=openMeshSetup({owner:'workspace:surface',label:'Surface mesh'});await new Promise(r=>setTimeout(r,300))})()`);
      const before = await evaluate(`(()=>{const d=document.querySelector('dialog.hands-mesh-setup'),i=d.querySelector('[data-setup-file-input]');
        return {row:!d.querySelector('[data-setup-file]').hidden,label:d.querySelector('[data-setup-file-label]').textContent,accept:i.accept,install:d.querySelector('[data-setup-install]').disabled,scroll:d.scrollWidth>d.clientWidth}})()`);
      assert.deepEqual(before, { row: true, label: 'Licensed model archive (models.zip)', accept: '.zip', install: true, scroll: false }, 'Install waits for the file');
      await evaluate(`(()=>{const i=document.querySelector('[data-setup-file-input]'),t=new DataTransfer();t.items.add(new File(['licensed'],'models.zip'));i.files=t.files;i.dispatchEvent(new Event('change'))})()`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), false);
      assert.match(String(await evaluate(`document.querySelector('[data-setup-file-name]').textContent`)), /^models\.zip · /, 'the chosen file shows beside the button');
      assert.equal(await evaluate(`document.querySelector('[data-setup-file-input]').hidden`), true, 'the native picker is never shown');
      await evaluate(`document.querySelector('[data-setup-install]').click()`);
      await evaluate(`new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('.ds-progress-status-icon').dataset.state==='done'){clearInterval(t);r()}},50)})`);
      assert.equal(received.length, 1);
      assert.deepEqual([received[0].headers['x-ds-setup-owner'], received[0].headers['x-ds-setup-name'], received[0].body], ['workspace:surface', 'models.zip', 'licensed']);
      assert.deepEqual(installs, [{ owner: 'workspace:surface', consent: 'c0ffee', input: 'input-1' }]);
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('Install starts at once when no file is needed, keeps the plan lines and shows every job line with the jump arrow', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui'), installs: unknown[] = [];
  const lines = Array.from({ length: 450 }, (_, i) => `step ${i + 1}`);
  let polls = 0;
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname;
    const json = (value: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(value)); };
    let body = ''; for await (const chunk of req) body += chunk;
    if (pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/features/hands/hands.css"><main></main>'); return; }
    if (pathname === '/api/hands/postprocessing/setup-plan') return json({ owner: 'workspace:surface', kind: 'cpu', label: 'CPU runtime', consent: 'c0ffee', installed: false, refresh: false,
      destination: 'home', downloadBytes: 1048576, installedBytes: 2097152, licences: [], items: [{ publisher: 'Example', name: 'runtime', version: '1.0', bytes: 1048576, licence: 'MIT' }] });
    if (pathname === '/api/hands/postprocessing/setup') { installs.push(JSON.parse(body)); return json({ id: 7, state: 'running', lines: [] }); }
    // The list sends the last lines only; the job itself carries all of them.
    if (pathname === '/api/jobs') return json({ jobs: [{ id: 7, state: 'running', lines: lines.slice(-200) }] });
    if (pathname === '/api/jobs/7') { polls++; return json({ id: 7, state: polls > 2 ? 'done' : 'running', lines }); }
    if (isUiModule(pathname)) return serveUiModule(res, ui, pathname);
    const file = path.resolve(ui, '.' + pathname);
    if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
    try { res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(await fs.readFile(file)); } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('main')");
      await evaluate(`(async()=>{const {openMeshSetup}=await import('/features/hands/hands-mesh-setup.js');window.result=openMeshSetup({owner:'workspace:surface',label:'Surface mesh',start:true})})()`);
      // Install was already pressed: while the plan is read the dialog shows progress and Cancel, never a second Install.
      const first = await evaluate(`new Promise(r=>{const t=setInterval(()=>{const d=document.querySelector('.hands-mesh-setup');if(d){clearInterval(t);r({install:d.querySelector('[data-setup-install]').hidden,cancel:!d.querySelector('[data-setup-cancel]').hidden,spinning:d.querySelector('.ds-progress-status-icon').dataset.state==='running',reading:/Reading the setup plan/.test(d.textContent)})}},1)})`);
      assert.deepEqual(first, { install: true, cancel: true, spinning: true, reading: false }, 'the first frame is the install in progress');
      await evaluate(`new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('.ds-progress-status-icon')?.dataset.state==='done'){clearInterval(t);r()}},50)})`);
      assert.deepEqual(installs, [{ owner: 'workspace:surface', consent: 'c0ffee' }], 'the install started without a second press');
      const log = await evaluate(`(async()=>{const pre=document.querySelector('[data-setup-output]');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const text=pre.textContent,end=pre.scrollHeight-pre.clientHeight-pre.scrollTop<=8;pre.scrollTop=0;pre.dispatchEvent(new Event('scroll'));
        const jump=pre.parentElement.querySelector('.ds-log-jump');return {plan:text.startsWith('Destination: home'),licence:text.includes('Example · runtime 1.0'),first:text.includes('\\nstep 1\\n'),last:text.endsWith('step 450'),end,arrow:!jump.hidden}})()`);
      assert.deepEqual(log, { plan: true, licence: true, first: true, last: true, end: true, arrow: true }, 'plan lines stay, every job line shows, the log opens at its end and offers the arrow when scrolled up');
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('every log in a copy block follows its output, including one added later', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 40000 }, async () => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname;
    if (pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system/design-system.css"><main><div class="ds-copy-block"><pre class="log" id="a" style="height:80px"></pre></div></main>'); return; }
    if (isUiModule(pathname)) return serveUiModule(res, ui, pathname);
    const file = path.resolve(ui, '.' + pathname);
    if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
    try { res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(await fs.readFile(file)); } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('main')");
      const result = await evaluate(`(async()=>{const {installLogFollowing}=await import('/design-system/enhancers/job-log.js');installLogFollowing(document);
        const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const later=document.createElement('div');later.className='ds-copy-block';later.innerHTML='<pre class="log" id="b" style="height:80px"></pre>';document.querySelector('main').append(later);await frame();
        const text=Array.from({length:300},(_,i)=>'line '+(i+1)).join('\\n');
        for(const id of ['a','b'])document.getElementById(id).textContent=text;await frame();
        return ['a','b'].map(id=>{const pre=document.getElementById(id);return {end:pre.scrollHeight-pre.clientHeight-pre.scrollTop<=8,arrow:!!pre.parentElement.querySelector('.ds-log-jump')}})})()`);
      assert.deepEqual(result, [{ end: true, arrow: true }, { end: true, arrow: true }]);
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
