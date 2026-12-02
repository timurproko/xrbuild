import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
async function setupFixture(run: (browser: Browser, fixture: {
  plan: { input: boolean; installed: boolean; refresh: boolean; fail: boolean };
  job: { state: string; lines: string[]; error: string };
  received: { headers: http.IncomingHttpHeaders; body: string }[];
  installs: unknown[];
  cancellations: () => number;
}) => Promise<void>) {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const plan = { input: true, installed: false, refresh: false, fail: false };
  const job = { state: 'done', lines: ['done'], error: '' };
  const received: { headers: http.IncomingHttpHeaders; body: string }[] = [], installs: unknown[] = [];
  let cancellations = 0;
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname;
    const json = (value: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(value)); };
    let body = ''; for await (const chunk of req) body += chunk;
    if (pathname === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/hands.css"><main></main>'); return; }
    if (pathname === '/api/hands/postprocessing/setup-plan') {
      if (plan.fail) { res.statusCode = 500; return json({ error: 'Synthetic plan failure' }); }
      return json({ owner: 'workspace:surface', kind: 'cpu', label: 'CPU runtime', consent: 'c0ffee', installed: plan.installed, refresh: plan.refresh,
        destination: 'home', downloadBytes: 0, installedBytes: 0, licences: [], items: [], ...(plan.input ? { input: { label: 'Licensed model archive (models.zip)', accept: '.zip' } } : {}) });
    }
    if (pathname === '/api/hands/postprocessing/setup-input') { received.push({ headers: req.headers, body }); return json({ input: 'input-1' }); }
    if (pathname === '/api/hands/postprocessing/setup') { installs.push(JSON.parse(body)); return json({ id: 'job-1', ...job }); }
    if (pathname === '/api/hands/postprocessing/setup/cancel') { cancellations++; job.state = 'cancelled'; return json({}); }
    if (pathname === '/api/jobs') return json({ jobs: [{ id: 'job-1', ...job }] });
    const file = path.resolve(ui, '.' + pathname);
    if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
    try { res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(await fs.readFile(file)); } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, "!!document.querySelector('main')");
      await browser.evaluate(`(async()=>{const {openMeshSetup}=await import('/hands-mesh-setup.js');window.openSetup=()=>{window.result=openMeshSetup({owner:'workspace:surface',label:'Surface mesh'});};
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});})()`);
      await run(browser, { plan, job, received, installs, cancellations: () => cancellations });
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
const open = async ({ evaluate }: Browser) => {
  await evaluate('openSetup()');
  await evaluate(`new Promise(resolve=>{const t=setInterval(()=>{if(!document.querySelector('[data-setup-message]').textContent.includes('Reading')){clearInterval(t);resolve()}},20)})`);
};
const waitState = async ({ evaluate }: Browser, state: string) => {
  for (let i = 0; i < 100; i++) {
    if (await evaluate(`document.querySelector('.xrb-progress-status-icon')?.dataset.state === '${state}'`)) return;
    await sleep(20);
  }
  assert.fail(`Setup did not reach ${state}`);
};
const choose = async ({ evaluate }: Browser, name = 'models.zip') => {
  await evaluate(`(()=>{const input=document.querySelector('[data-setup-file-input]'),transfer=new DataTransfer();transfer.items.add(new File(['licensed'],${JSON.stringify(name)}));input.files=transfer.files;input.dispatchEvent(new Event('change'));})()`);
};
const doneLayout = async ({ evaluate }: Browser) => {
  assert.deepEqual(await evaluate(`(()=>{const d=document.querySelector('dialog'),controls=d.querySelector('[data-setup-controls]');return {controls:getComputedStyle(controls).display,visibleButtons:[...d.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.getAttribute('aria-label')||b.textContent),gap:d.querySelector('.xrb-copy-block').getBoundingClientRect().top-d.querySelector('.xrb-progress-status').getBoundingClientRect().bottom};})()`),
    { controls: 'none', visibleButtons: ['Close', 'Copy setup log'], gap: 16 });
};

test('setup asks for a file, copies it before install, then hides all file controls on success', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  await setupFixture(async (browser, fixture) => {
    const { evaluate } = browser;
    await open(browser);
    assert.deepEqual(await evaluate(`(()=>{const d=document.querySelector('dialog'),input=d.querySelector('[data-setup-file-input]');return {label:d.querySelector('[data-setup-file-label]').textContent,accept:input.accept,disabled:d.querySelector('[data-setup-install]').disabled,nativeHidden:input.hidden}})()`),
      { label: 'Licensed model archive (models.zip)', accept: '.zip', disabled: true, nativeHidden: true });
    await evaluate(`(()=>{const input=document.querySelector('[data-setup-file-input]');input.click=()=>{window.pickerOpened=true};document.querySelector('[data-setup-choose]').click()})()`);
    assert.equal(await evaluate('pickerOpened'), true, 'Choose file forwards to the native picker');
    await choose(browser);
    assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), false);
    assert.match(String(await evaluate(`document.querySelector('[data-setup-file-name]').textContent`)), /^models\.zip · /);
    await evaluate(`document.querySelector('[data-setup-install]').focus();document.querySelector('[data-setup-install]').click()`);
    await waitState(browser, 'done'); await doneLayout(browser);
    assert.equal(await evaluate(`document.activeElement.matches('[data-setup-x]')`), true, 'focus returns to visible close');
    assert.deepEqual([fixture.received[0].headers['x-xrb-setup-owner'], fixture.received[0].headers['x-xrb-setup-name'], fixture.received[0].body], ['workspace:surface', 'models.zip', 'licensed']);
    assert.deepEqual(fixture.installs, [{ owner: 'workspace:surface', consent: 'c0ffee', input: 'input-1' }]);
    await evaluate(`document.querySelector('[data-setup-copy]').click()`); await sleep(20);
    assert.equal(await evaluate('copied'), 'Starting…', 'existing immediate-job diagnostic content is retained');
    await evaluate(`document.querySelector('[data-setup-x]').click()`);
    assert.equal(await evaluate('window.result'), true);
  });
});

test('file setup cancellation retains the chosen archive for resume', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  await setupFixture(async (browser, fixture) => {
    const { evaluate } = browser;
    fixture.job.state = 'running';
    await open(browser); await choose(browser);
    await evaluate(`document.querySelector('[data-setup-install]').click()`);
    for (let i = 0; i < 100 && fixture.installs.length === 0; i++) await sleep(20);
    assert.equal(fixture.installs.length, 1, 'upload completed before cancelling the job');
    await evaluate(`document.querySelector('[data-setup-cancel]').click()`);
    await waitState(browser, 'idle');
    assert.equal(await evaluate(`document.querySelector('[data-setup-choose]').disabled`), false);
    assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), false);
    assert.match(await evaluate(`document.querySelector('[data-setup-file-name]').textContent`), /^models\.zip/);
    fixture.job.state = 'done';
    await evaluate(`document.querySelector('[data-setup-install]').click()`);
    await waitState(browser, 'done'); await doneLayout(browser);
    assert.equal(fixture.received.length, 2);
    assert.equal(fixture.installs.length, 2);
  });
});

test('compact setup fits both themes, bounded logs, long file names and narrow windows', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  await setupFixture(async (browser, fixture) => {
    const { evaluate, send } = browser;
    for (const needsFile of [true, false]) {
      fixture.plan.input = needsFile;
      await open(browser);
      const longName = 'a-very-long-licensed-model-archive-from-user-storage-for-installation.zip';
      if (needsFile) await choose(browser, longName);
      for (const theme of ['light', 'dark']) for (const width of [1000, 380, 320]) {
        await evaluate(`document.documentElement.dataset.theme='${theme}'`);
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        for (const count of [1, 50]) {
          await evaluate(`document.querySelector('[data-setup-output]').textContent=Array.from({length:${count}},(_,i)=>'output '+i+' '+ 'long-path/'.repeat(10)).join(String.fromCharCode(10))`);
          const layout = await evaluate(`(()=>{const d=document.querySelector('dialog'),header=d.querySelector('.xrb-progress-status').getBoundingClientRect(),block=d.querySelector('.xrb-copy-block').getBoundingClientRect(),controls=d.querySelector('[data-setup-controls]').getBoundingClientRect(),install=d.querySelector('[data-setup-install]'),action=install.getBoundingClientRect(),picker=d.querySelector('[data-setup-choose]').getBoundingClientRect(),log=d.querySelector('.log');return {gaps:[block.top-header.bottom,controls.top-block.bottom],overflow:d.scrollWidth>d.clientWidth,logHeight:log.getBoundingClientRect().height,scroll:log.scrollHeight>log.clientHeight,actionRight:controls.right-action.right,center:getComputedStyle(install).justifyContent,pickerHidden:!picker.width,sameRow:!picker.width||picker.top===action.top,name:d.querySelector('[data-setup-file-name]').title};})()`);
          assert.deepEqual(layout.gaps, [16, 16], `${theme}/${width}/${needsFile}`);
          assert.equal(layout.overflow, false, `${theme}/${width}/${needsFile}: no horizontal overflow`);
          assert.ok(layout.logHeight >= 112 && layout.logHeight <= 168);
          if (count === 50) assert.equal(layout.scroll, true);
          assert.equal(layout.actionRight, 0); assert.equal(layout.center, 'center');
          assert.equal(layout.pickerHidden, !needsFile); assert.equal(layout.sameRow, true);
          if (needsFile) assert.equal(layout.name, longName);
        }
      }
      await evaluate(`document.querySelector('[data-setup-x]').click()`);
    }
  });
});

test('setup preserves cancellation and resume, refresh, Reinstall, failure, copy and keyboard close', { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  await setupFixture(async (browser, fixture) => {
    const { evaluate, send } = browser;
    fixture.plan.input = false; fixture.job.state = 'running';
    await open(browser);
    await evaluate(`document.querySelector('[data-setup-install]').focus();document.querySelector('[data-setup-install]').click()`);
    assert.equal(await evaluate(`document.activeElement.matches('[data-setup-cancel]')`), true);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-setup-cancel]')).justifyContent`), 'center');
    await evaluate(`document.querySelector('[data-setup-cancel]').click()`);
    await waitState(browser, 'idle');
    assert.equal(fixture.cancellations(), 1);
    assert.equal(await evaluate(`document.querySelector('[data-setup-install]').hidden`), false);
    assert.equal(await evaluate(`document.activeElement.matches('[data-setup-install]')`), true, 'resume restores action focus');
    assert.match(await evaluate(`document.querySelector('[data-setup-message]').textContent`), /continue where it stopped/);
    fixture.job.state = 'done';
    await evaluate(`document.querySelector('[data-setup-install]').click()`);
    await waitState(browser, 'done'); await doneLayout(browser);
    assert.equal(fixture.installs.length, 2);
    await evaluate(`document.querySelector('[data-setup-x]').click()`);
    fixture.plan.installed = true;
    await open(browser);
    assert.equal(await evaluate(`document.querySelector('[data-setup-install]').textContent`), 'Reinstall');
    await evaluate(`document.querySelector('[data-setup-x]').click()`);
    fixture.plan.refresh = true;
    await open(browser);
    assert.match(await evaluate(`document.querySelector('[data-setup-message]').textContent`), /nothing is downloaded/);
    assert.equal(await evaluate(`document.querySelector('[data-setup-install]').textContent`), 'Install');
    fixture.job.state = 'failed'; fixture.job.error = 'Synthetic installer failure';
    await evaluate(`document.querySelector('[data-setup-install]').click()`);
    await waitState(browser, 'failed');
    assert.match(await evaluate(`document.querySelector('[data-setup-message]').textContent`), /Synthetic installer failure/);
    await evaluate(`document.querySelector('[data-setup-copy]').click()`); await sleep(20);
    assert.equal(await evaluate(`typeof copied`), 'string');
    await evaluate(`document.querySelector('[data-setup-x]').click()`);
    fixture.plan.fail = true;
    await open(browser); await waitState(browser, 'failed');
    assert.equal(await evaluate(`document.querySelector('[data-setup-output]').textContent`), 'Synthetic plan failure');
    await evaluate(`document.querySelector('[data-setup-x]').click()`);
    fixture.plan.fail = false; fixture.plan.refresh = fixture.plan.installed = false; fixture.plan.input = true;
    await open(browser); await choose(browser);
    await evaluate(`document.querySelector('[data-setup-choose]').focus()`);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.equal(await evaluate(`document.activeElement.matches('[data-setup-install]')`), true, 'keyboard order reaches Install after Choose file');
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`!!document.querySelector('dialog')`), false);
    assert.equal(await evaluate('window.result'), false);
    fixture.plan.input = false; fixture.job.state = 'running';
    for (const method of ['x', 'escape']) {
      fixture.job.state = 'running';
      await open(browser);
      await evaluate(`document.querySelector('[data-setup-install]').click()`);
      await waitState(browser, 'running');
      if (method === 'x') await evaluate(`document.querySelector('[data-setup-x]').click()`);
      else for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      assert.equal(await evaluate('window.result'), false);
      assert.equal(fixture.cancellations(), 1, 'X and Escape do not cancel a running setup');
      fixture.job.state = 'done'; await sleep(600); // drain the hidden dialog polling loop before opening another
    }
  });
});
