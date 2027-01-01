import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { isUiModule, serveUiModule } from '../src/ui-modules.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

test('the reviewed authored template is pinned and resources contain no authoring transport/recovery', async () => {
  const source = await fs.readFile(new URL('../ui/features/hands/mesh-setup-view.js', import.meta.url), 'utf8');
  const template = /dialog.innerHTML = `([\s\S]*?)`;/.exec(source)![1].replace(/\r\n/g, '\n');
  // Reviewed difference: the action row uses the shared dialog class and a dedicated local hook.
  assert.equal(createHash('sha256').update(template).digest('hex'), '93f1701b74dd6ae1c484d0c692c9809359dfd5d90fb5218ed62194ca54f22f9b');
  const resources = await buildPrerequisiteResources();
  for (const [file, text] of Object.entries(resources.files)) assert.doesNotMatch(text, /XR Build|\/api\/|setup-input|XMLHttpRequest|Choose Rebuild|https?:\/\//i, file);
  const stripComments = (source: string) => source.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const setup = stripComments(await fs.readFile(new URL('../ui/design-system/components/setup.css', import.meta.url), 'utf8'));
  for (const [file, path] of [['design-system.css', 'design-system/design-system.css'], ['style.css', 'pages/style.css'], ['hands.css', 'features/hands/hands.css']]) {
    const source = stripComments(await fs.readFile(new URL(`../ui/${path}`, import.meta.url), 'utf8'));
    const expected = file === 'design-system.css' ? source.replace('@import url("./components/setup.css");', setup) : source;
    assert.equal(resources.files[file], expected, 'shared stylesheet bytes, with comments omitted and the setup import inlined');
  }
  await resources.verify();
});

test('real shared view matches panel geometry and supports local picker, Done, Copy, Cancel, X and Escape', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async () => {
  const resources = await buildPrerequisiteResources(), ui = path.resolve(import.meta.dirname, '../ui');
  let uploads = 0;
  const server = http.createServer(async (req, res) => {
    const route = new URL(req.url!, 'http://localhost').pathname;
    if (route === '/') return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/assets/design-system.css"><link rel="stylesheet" href="/assets/style.css"><link rel="stylesheet" href="/assets/hands.css"><main></main>');
    if (route === '/api/hands/postprocessing/setup-plan') {
      res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ items: [], downloadBytes: 0, installedBytes: 0, destination: 'home', input: { label: 'Surface archive', accept: '.zip' } }));
    }
    if (route.startsWith('/api/')) { uploads++; res.writeHead(500).end(); return; }
    if (isUiModule(route)) return serveUiModule(res, ui, route);
    try {
      const name = route.replace(/^\/assets\//, '');
      const content = route.startsWith('/assets/') && Object.hasOwn(resources.files, name) ? resources.files[name] : await fs.readFile(path.join(ui, route.slice(1)), 'utf8');
      res.setHeader('content-type', /\.(?:mjs|js)$/.test(route) ? 'text/javascript' : 'text/css'); res.end(content);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await new Promise<void>(r => server.once('listening', r));
  try {
    await withBrowser(async ({ navigate, evaluate: rawEvaluate, send }) => {
      const evaluate = (script: string) => rawEvaluate(script.includes('await ') && !script.startsWith('(async') ? `(async()=>{${script}})()` : script);
      await navigate(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`, '!!document.querySelector("main")');
      await evaluate(`window.prerequisite=${JSON.stringify(surfacePrerequisite())}; window.calls=[];
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}},configurable:true});
        window.openHost=async()=>{const {openPackagedSetup}=await import('/assets/setup.mjs');
          window.hostResult=openPackagedSetup({prerequisite,bridge:{choose:async()=>({token:'file-one',name:'surface.zip',size:3}),
            install:(token,progress)=>{calls.push(['install',token]);progress({step:'converting',percent:42});return new Promise(r=>window.finishInstall=r)},
            cancel:async()=>{calls.push(['cancel']);finishInstall({state:'cancelled'})},hide:state=>calls.push(['hide',state])}});
          await new Promise(r=>setTimeout(r,30));};
        window.waitFor=async expression=>{for(let i=0;i<100;i++){if(expression())return;await new Promise(r=>setTimeout(r,20))}throw Error('state timed out')};`);
      // Same state/text and same actual styles, at multiple themes and viewports. No screenshot tolerance hides drift.
      const geometry = `(()=>{document.querySelector('[data-setup-output]').textContent='Details';return [...document.querySelector('dialog').querySelectorAll('*')].map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return [e.tagName,e.className?.baseVal??e.className,s.display,s.padding,s.margin,s.gap,s.font,s.color,s.backgroundColor,r.width,r.height,r.x,r.y]})})()`;
      for (const theme of ['light', 'dark']) for (const width of [400, 1000]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await evaluate(`document.documentElement.dataset.theme='${theme}';prerequisite.texts.status='Surface: choose Surface archive. It is copied to your user folder only for this install.';`);
        await evaluate(`(async()=>{const {openMeshSetup}=await import('/features/hands/hands-mesh-setup.js');window.panelResult=openMeshSetup({owner:'workspace:surface',label:'Surface'});await waitFor(()=>!document.querySelector('[data-setup-file]').hidden)})()`);
        const panel = await evaluate(geometry);
        await evaluate(`document.querySelector('[data-setup-x]').click();await panelResult;await openHost()`);
        const host = await evaluate(geometry); assert.deepEqual(host, panel, `${theme}/${width}`);
        await evaluate(`document.querySelector('[data-setup-x]').click();await hostResult`);
      }
      await evaluate(`prerequisite.texts.fileLabel='A very long local file label '.repeat(5);await openHost()`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), true);
      await evaluate(`document.querySelector('[data-setup-choose]').click();await waitFor(()=>!document.querySelector('[data-setup-install]').disabled)`);
      assert.match(await evaluate(`document.querySelector('[data-setup-file-name]').textContent`), /^surface.zip/);
      assert.equal(await evaluate(`document.querySelector('[data-setup-file-input]').accept`), '.zip');
      await evaluate(`document.querySelector('[data-setup-install]').click();await waitFor(()=>document.querySelector('.ds-progress-status-icon').dataset.state==='running')`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-cancel]').hidden&&document.querySelector('[data-setup-install]').disabled&&!document.querySelector('[data-setup-install]').hidden`), true, 'first-run keeps disabled Install, with no Cancel');
      assert.equal(await evaluate(`document.activeElement.hasAttribute('data-setup-x')`), true, 'focus moves from disabled Install to X');
      assert.equal(await evaluate(`document.querySelector('h3').textContent`), 'Install prerequisites (2/3)', 'converting is the second of the three stages; the percentage stays out of the title');
      await evaluate(`finishInstall({state:'available'});await waitFor(()=>document.querySelector('.ds-progress-status-icon').dataset.state==='done')`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-file]').hidden`), true);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog button.action-button')].filter(b=>b.checkVisibility()).map(b=>({text:b.textContent,primary:b.classList.contains('primary')}))`), [{ text: 'Close', primary: true }], 'success ends with one primary Close');
      assert.equal(await evaluate(`document.activeElement.hasAttribute('data-setup-cancel')`), true, 'focus moves to Close');
      await evaluate(`document.querySelector('[data-setup-copy]').click();await waitFor(()=>!!window.copied)`);
      assert.match(await evaluate('window.copied'), /Installing prerequisites/);
      assert.equal(await evaluate(`document.querySelector('.ds-copy-pill').textContent`), 'Copied');
      await evaluate(`document.querySelector('[data-setup-x]').click();await hostResult;await openHost();document.querySelector('[data-setup-choose]').click();await waitFor(()=>!document.querySelector('[data-setup-install]').disabled);document.querySelector('[data-setup-install]').click();finishInstall({state:'cancelled'});await waitFor(()=>document.querySelector('[data-setup-message]').textContent==='Install cancelled.')`);
      assert.equal((await evaluate('calls')).some((c: any[]) => c[0] === 'cancel'), false, 'first-run has no cancellation control');
      await evaluate(`document.querySelector('[data-setup-x]').click();await hostResult;await openHost();document.querySelector('[data-setup-choose]').click();await waitFor(()=>!document.querySelector('[data-setup-install]').disabled);document.querySelector('[data-setup-install]').click();document.querySelector('[data-setup-x]').click();await hostResult;finishInstall({state:'available'});await new Promise(r=>setTimeout(r,30))`);
      assert.equal(await evaluate(`!!document.querySelector('dialog')`), false);
      const calls = await evaluate('calls'); assert.equal(calls.filter((c: any[]) => c[0] === 'cancel').length, 0, 'X did not cancel hidden work');
      assert.ok(calls.some((c: any[]) => c[0] === 'hide' && c[1].running), 'host sees running dismissal to suppress attachment');
      await evaluate(`await openHost();document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}));await hostResult`);
      assert.equal(await evaluate(`!!document.querySelector('dialog')`), false);
      await evaluate(`await openHost();document.querySelector('[data-setup-choose]').click();await waitFor(()=>!document.querySelector('[data-setup-install]').disabled);document.querySelector('[data-setup-install]').click();finishInstall({state:'failed'});await waitFor(()=>document.querySelector('[data-setup-message]').textContent.startsWith('Install failed.'))`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-install]').hidden||document.querySelector('[data-setup-install]').disabled||document.querySelector('[data-setup-choose]').disabled`), false, 'failed installs retry inside the same dialog');
      assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'failed');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-progress-error')).display`), 'block', 'failure keeps the standard visible error-circle');
      await evaluate(`window.copied='';document.querySelector('[data-setup-copy]').click();await waitFor(()=>!!window.copied)`);
      assert.match(await evaluate('window.copied'), /Install failed/);
      assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'failed', 'Copy does not clear failure');
      await evaluate(`document.querySelector('[data-setup-install]').click();await waitFor(()=>document.querySelector('.ds-progress-status-icon').dataset.state==='running')`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), true, 'retry starts with disabled Install');
      await evaluate(`finishInstall({state:'failed'});await waitFor(()=>document.querySelector('.ds-progress-status-icon').dataset.state==='failed')`);
      await evaluate(`document.querySelector('[data-setup-choose]').click();await new Promise(r=>setTimeout(r,20))`);
      assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'idle', 'a new file starts a new attempt');
      assert.equal(await evaluate(`document.querySelectorAll('dialog').length`), 1, 'no second error or notice dialog');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await evaluate('await hostResult');
      assert.equal(await evaluate(`!!document.querySelector('dialog')`), false, 'native keyboard Escape closes the shared dialog');
      assert.equal(uploads, 0, 'host picker never uploads to the panel');
    });
  } finally { await new Promise<void>(r => server.close(() => r())); }
});
