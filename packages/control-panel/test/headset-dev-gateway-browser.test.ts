import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import http from 'node:http';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import config from '../src/dev-core.vite.mjs';
import { devCoreLinks } from '../src/core-copies.ts';
import { ManualHeadsetStartup, headsetPreviewHead } from '../src/headset-startup.ts';
import { HEADSET_RUNTIME_ID, HEADSET_RUNTIME_ORIGIN as logical, HEADSET_RUNTIME_PORT, openHeadsetRuntimeGateway } from '../src/headset-runtime-gateway.ts';

// The authorized sample app is supplied externally. Only a disposable copy is served.
const source = process.env.XRB_HEADSET_DEV_COPY;
const bundle = process.env.XRB_TEST_HEADSET_BUNDLE !== '0';
const core = path.resolve(import.meta.dirname, '../../..');
const xr = `(() => {
  const mark = window.__xrTrace = [];
  const push = (kind, mode) => mark.push({kind, mode, at: Math.round(performance.now())});
  const system = new EventTarget();
  system.isSessionSupported = async mode => {push('isSessionSupported', mode); return true};
  const local = new EventTarget();
  class Session extends EventTarget {
    visibilityState = 'visible'; inputSources = []; renderState = {}; environmentBlendMode = 'alpha-blend';
    updateRenderState(value) { Object.assign(this.renderState, value); }
    async requestReferenceSpace() { return local; }
    requestAnimationFrame(cb) { return requestAnimationFrame(ms => cb(ms, {
      session: this, getViewerPose: () => { const matrix = Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
        const transform = { position: {x:0,y:0,z:0}, orientation: {x:0,y:0,z:0,w:1}, matrix };
        return { transform, views: ['left','right'].map(eye => ({eye, transform, projectionMatrix: matrix})) }; },
    })); }
    cancelAnimationFrame(id) { cancelAnimationFrame(id); }
    async end() { this.dispatchEvent(new Event('end')); }
  }
  system.requestSession = async mode => { push('requestSession', mode); return new Session(); };
  Object.defineProperty(navigator,'xr',{value:system,configurable:true});
  window.XRWebGLBinding = undefined;
  for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (context) Object.defineProperty(context.prototype, 'makeXRCompatible', { configurable:true, value:async () => {} });
  }
  window.XRWebGLLayer = class { constructor(_session, gl) { this.framebuffer=gl.createFramebuffer();this.framebufferWidth=640;this.framebufferHeight=320; } getViewport(view) {return {x:view.eye==='left'?0:320,y:0,width:320,height:320};} };
})();`;

test('real headset app through the shipping Dev config and gateway', { skip: !source || !process.env.XRB_TEST_BROWSER, timeout: 100_000 }, async t => {
  const dir = await temporaryDirectory(t, { prefix: 'headset-dev-cold' });
  const app = path.join(dir,'star'); await fs.mkdir(app);
  for (const name of ['app.json','package.json','index.html','vite.config.js','src','runtime','libraries','public','assets'])
    await fs.cp(path.join(source!,name),path.join(app,name),{recursive:true}).catch(e=>{if(e.code!=='ENOENT')throw e});
  await fs.mkdir(path.join(app,'node_modules')); await fs.mkdir(path.join(app,'node_modules','@app'));
  const req = createRequire(path.join(source!,'package.json'));
  const {createServer} = await import(pathToFileURL(req.resolve('vite')).href);
  for(const name of await fs.readdir(path.join(source!,'node_modules'))){
    if(name.startsWith('.') || name==='@app')continue;
    await fs.symlink(await fs.realpath(path.join(source!,'node_modules',name)),path.join(app,'node_modules',name),'junction');
  }
  for (const [name, folder] of Object.entries({runtime:'runtime','ui-components':'libraries/app-ui-components'}))
    await fs.symlink(path.join(app,folder),path.join(app,'node_modules','@app',name),'junction');
  // Use the real settings client against an isolated loopback panel response, not the live panel.
  const panel = http.createServer((req,res)=>{
    const request = new URL(req.url!, 'http://127.0.0.1'); const endpoint=request.pathname;
    if (/^\/api\/(component-settings|app-rendering|app-cursor|hand)/.test(endpoint)) {
      res.writeHead(200,{'access-control-allow-origin':logical,'content-type':'application/json'}).end('{}');return;
    }
    res.writeHead(404).end();
  });
  panel.listen(0,'127.0.0.1'); await once(panel,'listening');
  t.after(() => new Promise<void>(resolve => { panel.close(() => resolve()); panel.closeAllConnections(); }));
  const addr = panel.address();
  assert.ok(addr && typeof addr !== 'string');
  const panelOrigin = `http://127.0.0.1:${addr.port}`;
  const prev = process.cwd();
  const stamp=path.join(dir,'head.html');
  await fs.writeFile(stamp,headsetPreviewHead(true)+'<script>window.__APP_HAND_POLICY__="webxr";window.__APP_XR_INPUTS__={hands:true,controllers:true,controllerModels:"simple"};</script>');
  const priorHead = process.env.XRB_DEV_HEAD, priorLinks = process.env.XRB_DEV_LINKS, priorBundle = process.env.XRB_HEADSET_DEV_BUNDLE;
  const links = await devCoreLinks(core, app, 'dev');
  for (const link of links) {
    const liveCopy = path.join(dir,'live',link.folder);
    await fs.mkdir(liveCopy,{recursive:true});
    for (const name of ['package.json','src']) await fs.cp(path.join(link.source,name),path.join(liveCopy,name),{recursive:true});
    link.source = liveCopy;
  }
  let dev;
  try {
    process.env.XRB_DEV_HEAD=stamp;
    process.env.XRB_DEV_LINKS=JSON.stringify(links);
    process.env.XRB_HEADSET_DEV_BUNDLE = bundle ? '1' : '0';
    process.chdir(app);
    dev = await createServer({...await config({command:'serve',mode:'development'}),configFile:false,root:app,cacheDir:path.join(dir,'vite-cache'),logLevel:'error',server:{host:'127.0.0.1',port:0}});
  } finally {
    process.chdir(prev);
    if (priorHead === undefined) delete process.env.XRB_DEV_HEAD; else process.env.XRB_DEV_HEAD = priorHead;
    if (priorLinks === undefined) delete process.env.XRB_DEV_LINKS; else process.env.XRB_DEV_LINKS = priorLinks;
    if (priorBundle === undefined) delete process.env.XRB_HEADSET_DEV_BUNDLE; else process.env.XRB_HEADSET_DEV_BUNDLE = priorBundle;
  }
  t.after(() => dev.close());
  const code: Record<string,number>={}, scripts: Record<string,number>={};
  const uniqueScripts = new Set<string>();
  const transfers = { successful: 0, bytes: 0, compressed: 0, notModified: 0 };
  const reports: Array<{stage:unknown;code:number;t:number}>=[];
  const marks: Record<string,number>={};
  await dev.listen();
  const url = new URL(logical);
  url.search = new URLSearchParams({ 'app-xr': 'enter', 'app-headset-entry': 'runtime', 'app-preview-panel': panelOrigin,
    'app-panel': `${panelOrigin}/`, 'app-project': 'test-app', 'app-preview-route': '/preview/core/test-app/',
    'app-preview-token': 'test-cold-app', 'app-preview-session': 'isolated-dev', 'app-resume': '1' }).toString();
  let begin=performance.now();
  const elapsed=()=>Math.round(performance.now()-begin);
  let startupProblem: string | undefined;
  const newAttempt = () => new ManualHeadsetStartup(url.href, () => {}, message => { startupProblem = message; });
  let startup = newAttempt(), reload: (() => void) | undefined, reloads = 0;
  const gate = await openHeadsetRuntimeGateway({ listenPort:HEADSET_RUNTIME_PORT, identity:{packageId:HEADSET_RUNTIME_ID,fingerprint:Array(32).fill('51').join(':')},upstream:new URL(dev.resolvedUrls!.local[0]),dev:true,matchLaunch:(u:URL)=>startup.matches(u),frame:body=>{const code=startup.receive(logical,body); if(body?.stage!=='lease' || code!==204)reports.push({stage:body?.stage,code,t:elapsed()});return code;},
    reload: () => { reloads++; reload?.(); }, compressAssets: (process.env.XRB_TEST_HEADSET_COMPRESSION ?? (bundle ? '1' : '0')) === '1',
    transfer: (bytes, compressed, notModified) => {
      transfers.successful++; transfers.bytes += bytes; transfers.compressed += +compressed; transfers.notModified += +notModified;
    } });
  try {
    await withBrowser(async ({send,on,evaluate}) => {
      await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
      await send('Network.setCacheDisabled',{cacheDisabled:true});
      await send('Network.setBypassServiceWorker',{bypass:true});
      const latency = Number(process.env.XRB_TEST_HEADSET_LATENCY) || 0;
      if (latency) await send('Network.emulateNetworkConditions', { offline:false, latency, downloadThroughput:5_000_000, uploadThroughput:1_000_000 });
      const exceptions:string[]=[];
      on<any>('Runtime.exceptionThrown', ({ exceptionDetails }) => exceptions.push(exceptionDetails.exception?.className ?? 'Error'));
      on('Page.domContentEventFired', () => { marks.domContentLoaded = elapsed(); });
      on('Page.loadEventFired', () => { marks.loadEvent = elapsed(); });
      on<any>('Network.responseReceived', ({ response, type }) => {
        const u = new URL(response.url), scope = u.origin === logical ? 'gateway' : u.origin === panelOrigin ? 'panel' : 'other';
        const key = `${scope}:${type}:${response.status}`;
        code[key] = (code[key] ?? 0) + 1;
        marks[key] ??= elapsed();
        if (scope !== 'gateway' || response.status !== 200 || type !== 'Script') return;
        uniqueScripts.add(u.pathname);
        const name = u.pathname.toLowerCase();
        const group = name.includes('xrb-headset-sdk/') ? 'SDK bundle' : name.includes('vite-cache/deps/') ? 'optimized-dependencies' : /\/node_modules\//.test(name) ? 'node_modules'
          : /\/(?:runtime|runtime-kit)\/src\//.test(name) ? 'runtime' : /\/(?:app-ui-components|ui-kit|ui-components)\/src\//.test(name) ? 'UI Kit'
          : name.startsWith('/src/') ? 'app' : name.startsWith('/@fs/') ? 'other filesystem modules' : 'other';
        scripts[group] = (scripts[group] ?? 0) + 1;
        if (u.pathname === '/@vite/client') marks.viteClient ??= elapsed();
        if (u.pathname.startsWith('/@fs/')) marks.viteFs ??= elapsed();
      });
      on<any>('Network.webSocketHandshakeResponseReceived', ({ response }) => { marks[`hmr-${response.status}`] = elapsed(); });
      await send('Page.addScriptToEvaluateOnNewDocument',{source:xr});
      begin=performance.now();
      await send('Page.navigate',{url:startup.address.href});
      for(let i=0;i<100 && !reports.some(r=>r.stage==='frame' && r.code===204);i++)await sleep(200);
      const page = await evaluate(`({entry:new URLSearchParams(location.search).get('app-headset-entry'),xr:new URLSearchParams(location.search).get('app-xr'),trace:window.__xrTrace??[],ready:document.readyState})`);
      const debug = () => JSON.stringify({ startupProblem, reports: reports.slice(0, 14), page, code, scripts, uniqueScripts: uniqueScripts.size, transfers, marks, exceptions: exceptions.slice(0, 8) }, null, 2);
      if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log(debug());
      for (const stage of ['boot', 'loaded', 'xr-requested', 'session', 'frame']) {
        if (!reports.some(r => r.stage === stage && r.code === 204)) assert.fail(`the real Dev app did not report ${stage}\n${debug()}`);
      }
      assert.equal(page.entry, 'runtime'); assert.equal(page.xr, 'enter');
      assert.deepEqual(page.trace.map(({kind,mode}: {kind:string;mode:string}) => [kind,mode]), [['isSessionSupported','immersive-ar'], ['requestSession','immersive-ar']]);
      assert.ok(code['gateway:Script:200'] > 10 && marks.viteClient && marks['hmr-101'], 'the actual Vite module graph and HMR crossed the gateway');
      if (bundle) assert.ok(scripts['SDK bundle'] > 0 && !scripts.runtime, 'the runtime is served from one graph of optimized entry points');
      else assert.ok(marks.viteFs && scripts.runtime > 50, 'the baseline uses the individual runtime modules');
      assert.ok(code['panel:Fetch:200'] > 0, 'the panel settings channel answered from the app origin');
      await evaluate(`(() => {
        const script = document.createElement('script');
        script.src = '/api/intentional-script-failure'; document.head.append(script);
      })()`);
      for (let i = 0; i < 50 && !reports.some(r => r.stage === 'script-error'); i++) await sleep(50);
      assert.ok(reports.some(r => r.stage === 'script-error' && r.code === 204), 'the page reports a failed script without sending its URL');
      if (bundle) {
        reload = () => {
          startup.revoke(); startup = newAttempt();
          void send('Page.navigate', { url: startup.address.href }).catch(() => {});
        };
        const linked = (name: string, local: string) => links.find(link => link.name === name)?.source ?? path.join(app,local);
        for (const [file, marker] of [
          [path.join(app,'src/main.tsx'),'__fastAppEdit'],
          [path.join(linked('@app/ui-components','libraries/app-ui-components'),'src/index.ts'),'__fastUiEdit'],
          [path.join(linked('@app/runtime','runtime'),'src/index.ts'),'__fastSdkEdit'],
        ]) {
          const before = reloads;
          await fs.appendFile(file, `\nObject.defineProperty(globalThis, '${marker}', { value: true, configurable: true });\n`);
          let seen = false;
          for (let i=0;i<80 && !seen;i++) {
            seen = await evaluate(`globalThis.${marker} === true && (window.__xrTrace ?? []).some(event => event.kind === 'requestSession')`).catch(() => false);
            if (!seen) await sleep(100);
          }
          assert.ok(seen, `${marker} reached the running app without another Play`);
          if (marker === '__fastSdkEdit') assert.ok(reloads > before, 'a changed SDK bundle used the gated Dev reload');
        }
      }
    });
  } finally { startup.revoke(); await gate.close(); }
});
