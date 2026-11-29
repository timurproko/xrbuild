import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { appLaunchUrl } from '../../runtime/src/launch-context.ts';
import { cameraProjectionFromLaunch } from '../../runtime/src/index.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('real Apps load renders cards and icons, and Open JSON uses each selected manifest', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const scratch = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'app-panel-load-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core);
  for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
    const dir = path.join(workspace, 'projects/unsorted', id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, file), JSON.stringify({ name: id, kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  }
  // Compile the frozen pre-migration readers, not current helpers disguised as an old app.
  const oldSource = await Promise.all(['legacy-launch-context.ts', 'legacy-hand-policy.ts'].map(file => fs.readFile(new URL(`./fixtures/${file}`, import.meta.url), 'utf8')));
  const oldBundle = oldSource.map(source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).join('\n');
  const dist = path.join(workspace, 'projects/unsorted/legacy/dist'); await fs.mkdir(dist);
  await fs.writeFile(path.join(dist, 'index.html'), '<html><head></head><body><script type="module" src="legacy.js"></script></body></html>');
  await fs.writeFile(path.join(dist, 'legacy.js'), oldBundle + `\nconst ctx=appLaunchContext();const q=new URLSearchParams(location.search);document.body.dataset.projection=ctx?.projection;document.body.dataset.hand=handSourcePolicy(false,location.search);document.body.dataset.mouse=q.get('xrb-mouse');const link=document.createElement('a');link.id='legacy-return';link.href=appResumeUrl(ctx.returnUrl,ctx.projection);link.textContent='Return';document.body.append(link);`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'globalThis.__errors=[];addEventListener("error",e=>__errors.push(e.message));addEventListener("unhandledrejection",e=>__errors.push(String(e.reason)));' });
    await navigate(server.url, `document.querySelectorAll('#projects .proj').length===2`);
    assert.equal(await evaluate(`document.body.classList.contains('workspace-pending')`), false);
    assert.ok(await evaluate(`document.querySelectorAll('[data-app-icon] svg').length>0`));
    for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
      const meta = await (await fetch(`${server.url}api/projects/${id}`)).json() as { manifestFile: string };
      assert.equal(meta.manifestFile, file);
      await evaluate(`document.querySelector('#projects .proj[data-id="${id}"]').click()`);
      for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#project-tools')`); i++) await sleep(30);
      await evaluate(`document.querySelector('#project-tools').click()`);
      for (let i = 0; i < 100 && !await evaluate(`document.querySelector('#open-manifest')?.getAttribute('href')?.endsWith('/${file}')`); i++) await sleep(30);
      assert.ok(await evaluate(`decodeURIComponent(document.querySelector('#open-manifest').href).endsWith('/${file}')`));
    }
    await evaluate(`{const box=document.createElement('div');box.innerHTML='<span id="nested-icon" data-app-icon="play"></span><span id="old-icon" data-xrb-icon="folder"></span>';document.body.append(box);const direct=document.createElement('span');direct.id='direct-icon';direct.dataset.appIcon='code';document.body.append(direct);}`);
    for (let i = 0; i < 100 && !await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`); i++) await sleep(20);
    assert.ok(await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`));
    assert.deepEqual(await evaluate('globalThis.__errors'), []);
    const parent = new URL(server.url); parent.search = 'app-hand=off&app-mouse=0&app-camera=perspective';
    const destination = appLaunchUrl(new URL('/preview/legacy/', server.url), { returnUrl: parent.href, projection: 'orthographic' });
    await navigate(destination, `!!document.querySelector('#legacy-return')`);
    assert.equal(await evaluate('document.body.dataset.projection'), 'orthographic');
    assert.equal(await evaluate('document.body.dataset.hand'), 'off');
    assert.equal(await evaluate('document.body.dataset.mouse'), '0');
    assert.deepEqual(await evaluate('globalThis.__errors'), []);
    const returnUrl = new URL(await evaluate(`document.querySelector('#legacy-return').href`) as string);
    assert.equal(cameraProjectionFromLaunch(returnUrl.search, returnUrl), 'orthographic');
    await navigate(returnUrl.href, `document.querySelectorAll('#projects .proj').length===2`);
    assert.deepEqual(await evaluate('globalThis.__errors'), []);
  });
});
