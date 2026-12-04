// Explicit native lane: actual CEF, fixture-pinned HTTPS, no browser policy bypass.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { build } from 'esbuild';
import { handsMessage } from '../../runtime/test/fixtures.ts';
import { createHash, X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';

const exec = promisify(execFile);
const runtime = process.env.XRB_TEST_PUBLISHED_HOST;
const enabled = process.platform === 'win32' && !!runtime;
test('real CEF isolates published mesh to the admitted top-frame context and retires navigation', { skip: !enabled, timeout: 180000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'published-cef-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const key = path.join(root, 'key.pem'), cert = path.join(root, 'cert.pem');
  const openssl = process.env.XRB_TEST_OPENSSL ?? (process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Git/usr/bin/openssl.exe') : 'openssl');
  await exec(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const certificate = await fs.readFile(cert), pin = createHash('sha256').update(new X509Certificate(certificate).raw).digest('hex');
  let origin = '', foreignOrigin = '', nativeMode = false, action = '';
  const policyRequests: string[] = [];
  const probe = http.createServer((req, res) => {
    const sender = req.headers.origin ?? '';
    policyRequests.push(`${req.method} ${sender} private-network=${req.headers['access-control-request-private-network'] ?? 'absent'}`);
    const allowed = sender === origin || !!process.env.XRB_TEST_PUBLIC_HTTPS && sender === new URL(process.env.XRB_TEST_PUBLIC_HTTPS).origin;
    res.writeHead(req.method === 'OPTIONS' ? 204 : 200, { 'Access-Control-Allow-Origin': allowed ? sender : 'null', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Cache-Control': 'no-store' }); res.end(req.method === 'OPTIONS' ? undefined : 'probe');
  });
  await new Promise<void>(r => probe.listen(0, '127.0.0.1', r));
  t.after(async () => { probe.closeAllConnections(); await new Promise<void>(r => probe.close(() => r())); });
  const probeUrl = `http://127.0.0.1:${(probe.address() as any).port}/probe`;
  const bundle = await build({ stdin: { contents: `
    import * as THREE from 'three';
    import {createApp} from './src/index.ts';
    let app, frames=0, inputFrames=0;
    try {
      const renderer = new THREE.WebGLRenderer({antialias:false}); document.body.append(renderer.domElement);
      app=createApp(renderer,{runtime:{pointer:false,hands:{smoothing:false,prediction:false}}});
      const began=performance.now();
      const interval=setInterval(()=>{
        ++frames;
        if(app.runtime.currentHands.length) ++inputFrames;
        const group=app.runtime.handsObject.getObjectByName('app-hand-mesh');
        if(group?.children.length) {
          const count=group.children[0].geometry.getAttribute('position').count;
          clearInterval(interval); app.dispose(); console.log('DONE native-geometry vertices='+count+' skeletonFrames='+inputFrames+' frames='+frames);
        } else if(performance.now()-began>25000) {clearInterval(interval);console.log('DONE FAILURE native mesh '+app.runtime.handMeshStatus+' '+JSON.stringify(app.runtime.handMeshState));app.dispose();}
      },16);
      fetch(${JSON.stringify(probeUrl)},{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>console.log('POLICY https-loopback '+r.status)).catch(e=>console.log('POLICY https-loopback blocked '+e.name));
    } catch(e) {console.log('DONE FAILURE '+e.message);app?.dispose();}
  `, resolveDir: path.resolve('packages/runtime'), sourcefile: 'published-fixture.ts' }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  const sdkScript = bundle.outputFiles[0].text;
  const script = `
    const wait = ms => new Promise(r=>setTimeout(r,ms));
    const host=globalThis.__APP_HOST__;
    if(location.pathname==='/child/') {
      let refused=false; try {parent.__APP_HOST__.meshRequest('/frame','{"epoch":"fixture"}',()=>{});} catch {refused=true;}
      parent.postMessage({child:refused},'*');
    } else if(location.pathname==='/apps/surface/' && location.hostname==='localhost' && !location.search && !location.hash) { (async()=>{
      if(!host?.meshRequest) throw Error('missing bridge');
      const response=await new Promise(r=>host.meshRequest('/connect','{"epoch":"fixture"}',r));
      if(response.status!==200) throw Error('admission failed'); console.log('CONNECTED');
      if('__ACTION__'==='navigate') {location.href='/redirect-foreign/';return;}
      if('__ACTION__'==='inflight') {host.meshRequest('/frame','{"epoch":"fixture","testDelayMs":300}',()=>console.log('FAILURE late-response'));setTimeout(()=>location.href='/redirect-foreign/',100);return;}
      if('__ACTION__'==='reload') {if(!sessionStorage.getItem('did-reload')){sessionStorage.setItem('did-reload','yes');location.reload();}else console.log('DONE fresh-reload');return;}
      if('__ACTION__'==='replay') {let refused=false;try{host.meshRequest('/connect','{"epoch":"replayed"}',()=>console.log('FAILURE replayed response'));}catch{refused=true;}if(!refused)throw Error('replayed connect accepted');console.log('DONE replay-denied');return;}
      for(const src of ['/child/', '__FOREIGN_ORIGIN__'+'/child/']) {
        const child=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('child did not load '+src)),4000);addEventListener('message',e=>{if(e.data.child!==undefined){clearTimeout(timeout);resolve(e.data.child)}},{once:true});const f=document.createElement('iframe');f.src=src;document.body.append(f)});
        if(!child) throw Error('borrowed bridge accepted');
      }
      const popup=window.open('__FOREIGN_ORIGIN__'+'/other/'); if(popup){popup.close();throw Error('popup inherited browser');}
      history.pushState({},'', '/other/'); await wait(100);
      if(host.meshActive()) throw Error('navigation kept admission');
      history.pushState({},'', '/apps/surface/'); await wait(100);
      if(host.meshActive()) throw Error('route return revived admission');
      console.log('DONE admitted-frame-and-revocation');
    })().catch(e=>console.log('DONE FAILURE '+e.message));
    } else { console.log('DONE '+(host?.meshRequest?'FAILURE foreign bridge':'foreign-denied')); }
  `;
  const server = https.createServer({ key: await fs.readFile(key), cert: certificate }, (req, res) => {
    if (req.url === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(sdkScript); return; }
    if (nativeMode) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Published hand fixture</title><script type="module" src="/fixture.js"></script>'); return; }
    if (req.url === '/redirect-foreign/') { res.writeHead(302, { location: foreignOrigin + '/other/' }); res.end(); return; }
    if (req.url === '/redirect/') { res.writeHead(302, { location: '/other/' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Published hand fixture</title><script>${script.replaceAll('__ACTION__', action).replaceAll('__FOREIGN_ORIGIN__', foreignOrigin)}</script>`);
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); });
  const foreign = https.createServer({ key: await fs.readFile(key), cert: certificate }, server.listeners('request')[0] as any);
  await new Promise<void>(r => foreign.listen(0, '127.0.0.1', r));
  t.after(async () => { foreign.closeAllConnections(); await new Promise<void>(r => foreign.close(() => r())); });
  origin = `https://localhost:${(server.address() as any).port}`;
  foreignOrigin = `https://localhost:${(foreign.address() as any).port}`;
  const policy = publishedMeshAdmission(origin + '/apps/surface/', { publisher: 'fixture', id: 'surface' });
  const policyFile = path.join(root, 'policy.json'); await fs.writeFile(policyFile, JSON.stringify(policy));
  for (const [name, url, expected, exchanges] of [
    ['admitted', policy.url, 'admitted-frame-and-revocation', 1],
    ['same-origin-other-app', origin + '/other/', 'foreign-denied', 0],
    ['redirect', origin + '/redirect/', 'foreign-denied', 0],
    ['foreign-origin', foreignOrigin + '/other/', 'foreign-denied', 0],
    ['other-query', policy.url + '?other', 'foreign-denied', 0],
    ['other-fragment', policy.url + '#other', 'foreign-denied', 0],
    ['navigate-redirect', policy.url, 'foreign-denied', 1],
    ['replay', policy.url, 'replay-denied', 1],
    ['reload', policy.url, 'fresh-reload', 2],
    ['inflight', policy.url, 'foreign-denied', 2],
  ] as const) {
    action = name === 'navigate-redirect' ? 'navigate' : ['replay', 'reload', 'inflight'].includes(name) ? name : '';
    const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [url, policyFile, pin, path.join(root, `cache-${name}`)], { timeout: 35000, maxBuffer: 1024 * 1024 });
    t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
    assert.ok(!stdout.includes('FAILURE'), stdout); assert.ok(stdout.includes(`DONE ${expected}`), stdout);
    assert.ok(stdout.includes(`EXCHANGES ${exchanges}`), stdout);
  }
  nativeMode = true;
  const packageRoot = path.join(root, 'package'); await fs.mkdir(path.join(packageRoot, 'hand-mesh'), { recursive: true });
  await fs.copyFile(path.join(runtime!, 'mesh-fixture.exe'), path.join(packageRoot, 'hand-mesh/worker.exe'));
  await fs.copyFile(path.join(runtime!, 'mesh-supervisor.exe'), path.join(packageRoot, 'mesh-supervisor.exe'));
  const digest = async (file: string) => createHash('sha256').update(await fs.readFile(file)).digest('hex');
  await fs.writeFile(path.join(packageRoot, 'hand-mesh/mesh.json'), JSON.stringify({ version: 1, protocolVersion: 2, owner: 'workspace:fixture', id: 'surface', program: 'worker.exe', cwd: '.', args: ['--worker'],
    supervisorSha256: await digest(path.join(packageRoot, 'mesh-supervisor.exe')), settingsVersion: 1, settings: { quality: 2 }, capabilities: [], preparationTimeoutMs: 10000,
    files: [{ file: 'worker.exe', sha256: await digest(path.join(packageRoot, 'hand-mesh/worker.exe')) }] }));
  await fs.writeFile(path.join(packageRoot, 'sample-hands.bin'), Buffer.from(handsMessage([{ id: 1 }], 0)));
  const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-native'), packageRoot], { timeout: 50000, maxBuffer: 2 * 1024 * 1024 });
  t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
  assert.ok(!stdout.includes('FAILURE'), stdout);
  assert.match(stdout, /DONE native-geometry vertices=3 skeletonFrames=[1-9]/);
  assert.match(stdout, /POLICY https-loopback (?:200|blocked)/);
  if (process.env.XRB_TEST_PUBLIC_HTTPS) {
    const scriptFile = path.join(root, 'public-policy.js');
    await fs.writeFile(scriptFile, `fetch(${JSON.stringify(probeUrl)},{method:'POST',headers:{'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)}).then(r=>console.log('DONE public-loopback '+r.status)).catch(e=>console.log('DONE public-loopback blocked '+e.name));`);
    const observed = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [process.env.XRB_TEST_PUBLIC_HTTPS, policyFile, pin, path.join(root, 'cache-public-policy'), scriptFile, 'policy-only'], { timeout: 50000, maxBuffer: 1024 * 1024 });
    t.diagnostic(observed.stdout); t.diagnostic(JSON.stringify(policyRequests)); assert.match(observed.stdout, /DONE public-loopback (?:200|blocked)/);
  } else t.diagnostic('Local HTTPS is not public-address-space evidence; public network probe is an explicit opt-in.');
});
