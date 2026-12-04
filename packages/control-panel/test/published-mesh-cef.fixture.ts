// Explicit native lane: actual CEF, fixture-pinned HTTPS, no browser policy bypass.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { build } from 'esbuild';
import { handsMessage } from '../../runtime/test/fixtures.ts';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { createHash, X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { inspectZip } from '../src/artifact-zip.ts';

const exec = promisify(execFile);
const runtime = process.env.XRB_TEST_PUBLISHED_HOST ?? (process.env.XRB_TEST_NATIVE_WORKSPACE
  ? (await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir : undefined);
const enabled = process.platform === 'win32' && !!runtime;
test('native admission and prerequisite document fences', { skip: !enabled, timeout: 20000 }, async t => {
  for (const [file, expected] of [['mesh-admission-tests.exe', 'PASS published document admission'], ['mesh-prerequisite-tests.exe', 'PASS page withdrawal preserves host setup']] as const) {
    const { stdout } = await exec(path.join(runtime!, file), [], { timeout: 10000 }); t.diagnostic(stdout); assert.ok(stdout.includes(expected));
  }
});
test('real CEF isolates published mesh to the admitted top-frame context and retires navigation', { skip: !enabled, timeout: 180000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'published-cef-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const key = path.join(root, 'key.pem'), cert = path.join(root, 'cert.pem');
  const openssl = process.env.XRB_TEST_OPENSSL ?? (process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Git/usr/bin/openssl.exe') : 'openssl');
  await exec(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const certificate = await fs.readFile(cert), pin = createHash('sha256').update(new X509Certificate(certificate).raw).digest('hex');
  let origin = '', foreignOrigin = '', nativeMode = false, action = '', appMode = 'normal';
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
    import {HostChannel} from './src/channel.ts';
    import {handSourcePolicy} from './src/hand-source.ts';
    const mode='__APP_MODE__';
    if(mode==='legacy'){
      if(handSourcePolicy(true,location.search,globalThis.__APP_HAND_POLICY__)!=='native')throw Error('Published browser policy overrode the native package');
      const channel=new HostChannel(globalThis.__APP_HOST__,{createSocket:url=>new WebSocket(url)});
      const timeout=setTimeout(()=>{channel.close();console.log('DONE FAILURE legacy channel');},8000);
      channel.onHands(m=>{if(m.hands.length){clearTimeout(timeout);channel.close();console.log('DONE legacy-skeleton');}});
    }else{
    let app, frames=0, inputFrames=0;
    try {
      const renderer = new THREE.WebGLRenderer({antialias:false}); document.body.append(renderer.domElement);
      app=createApp(renderer,{runtime:{pointer:false,hands:{smoothing:false,prediction:false}}});
      const began=performance.now();
      const interval=setInterval(()=>{
        ++frames;
        if(app.runtime.currentHands.length) {++inputFrames;if(Math.abs(app.runtime.currentHands[0].keypoints[0][0])>.9){clearInterval(interval);app.dispose();console.log('DONE FAILURE published profile overrode package');return;}}
        const group=app.runtime.handsObject.getObjectByName('app-hand-mesh');
        if(mode==='missing'&&inputFrames>=10&&app.runtime.handMeshStatus.startsWith('Skeleton fallback')) {
          clearInterval(interval);app.dispose();console.log('DONE skeleton-only frames='+inputFrames);return;
        }
        if(group?.children.length) {
          const count=group.children[0].geometry.getAttribute('position').count;
          clearInterval(interval); app.dispose(); console.log('DONE native-geometry vertices='+count+' skeletonFrames='+inputFrames+' frames='+frames);
        } else if(performance.now()-began>25000) {clearInterval(interval);console.log('DONE FAILURE native mesh '+app.runtime.handMeshStatus+' '+JSON.stringify(app.runtime.handMeshState));app.dispose();}
      },16);
      fetch(${JSON.stringify(probeUrl)},{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>console.log('POLICY https-loopback '+r.status)).catch(e=>console.log('POLICY https-loopback blocked '+e.name));
    } catch(e) {console.log('DONE FAILURE '+e.message);app?.dispose();}
    }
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
    if (req.url === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(sdkScript.replaceAll('__APP_MODE__', appMode)); return; }
    if (action === 'unavailable') { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Content unavailable</title><script>console.log("DONE content-unavailable")</script>'); return; }
    if (nativeMode) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Published hand fixture</title><script>globalThis.__APP_HAND_POLICY__="webxr";globalThis.__APP_HAND_PROFILE__={version:1,offsetMm:{x:1000,y:0,z:0},sizeFactor:1};</script><script type="module" src="/fixture.js"></script>'); return; }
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
    ['unavailable', policy.url, 'content-unavailable', 0],
  ] as const) {
    action = name === 'navigate-redirect' ? 'navigate' : ['replay', 'reload', 'inflight', 'unavailable'].includes(name) ? name : '';
    const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [url, policyFile, pin, path.join(root, `cache-${name}`)], { timeout: 35000, maxBuffer: 1024 * 1024 });
    t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
    assert.ok(!stdout.includes('FAILURE'), stdout); assert.ok(stdout.includes(`DONE ${expected}`), stdout);
    assert.ok(stdout.includes(`EXCHANGES ${exchanges}`), stdout);
  }
  nativeMode = true; action = '';
  const app = path.join(root, 'app'), sourceRoot = path.join(root, 'layer'), generation = path.join(root, 'user/plugins/surface/g1');
  for (const dir of [app, sourceRoot, generation]) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><title>Published hand fixture</title><script type="module" src="fixture.js"></script>');
  await fs.writeFile(path.join(app, 'fixture.js'), sdkScript.replaceAll('__APP_MODE__', 'normal'));
  await fs.writeFile(path.join(sourceRoot, 'xrb-mesh-payload.json'), JSON.stringify({ version: 2, notices: ['NOTICE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'NOTICE.txt'], redistributable: true }] }));
  await fs.copyFile(path.join(runtime!, 'mesh-fixture.exe'), path.join(generation, 'worker.exe')); await fs.writeFile(path.join(generation, 'NOTICE.txt'), 'Native test fixture. No model or device data.');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture surface', program: 'worker.exe', args: ['--worker'], runtime: { id: 'surface', generation: 'g1' }, packagePolicy: { version: 1 }, capabilities: [], settingsVersion: 1, preparationTimeoutMs: 10000 });
  const owner = { key: 'workspace:fixture', sourceRoot, dependencyRoot: root, meta: { handMesh: declaration } };
  await fs.writeFile(path.join(generation, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, generation)));
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const built = await packager.build({ app, runtimeDir: runtime!, plugins: [], selection, config: { ...selection, plugins: {} }, handProfile: handProfile(), handPolicy: 'native', embed: false, launchUrl: policy.url, publication: { publisher: 'fixture', id: 'surface' },
    mesh: { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
    projectName: 'Published hand fixture', identity: { id: 'published-surface', title: 'Published hand fixture', version: '1.0.0' }, out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: message => t.diagnostic(message) });
  const packageRoot = path.join(root, 'package'); await fs.mkdir(packageRoot);
  await inspectZip(built.file, async (name, bytes) => {
    assert.ok(!name.startsWith('app/'), 'Embed off must not carry app content');
    const file = path.join(packageRoot, name); await fs.mkdir(path.dirname(file), { recursive: true });
    await pipeline(bytes, createWriteStream(file, { flags: 'wx' }));
  });
  const installed = JSON.parse(await fs.readFile(path.join(packageRoot, 'xrb-app.json'), 'utf8'));
  assert.deepEqual(installed.handMeshAdmission, policy); assert.equal(installed.url, policy.url); assert.ok(installed.handMesh);
  assert.equal(JSON.stringify(installed).includes('token'), false);
  await fs.writeFile(policyFile, JSON.stringify(installed.handMeshAdmission));
  t.diagnostic(`Verified online Desktop ZIP: ${built.sizeBytes} bytes, frozen config read from extracted artifact`);
  await fs.writeFile(path.join(packageRoot, 'sample-hands.bin'), Buffer.from(handsMessage([{ id: 1 }], 0)));
  const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-native'), packageRoot], { timeout: 50000, maxBuffer: 2 * 1024 * 1024 });
  t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
  assert.ok(!stdout.includes('FAILURE'), stdout);
  assert.match(stdout, /DONE native-geometry vertices=3 skeletonFrames=[1-9]/);
  assert.match(stdout, /POLICY https-loopback (?:200|blocked)/);
  appMode = 'legacy';
  const legacy = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-legacy'), packageRoot], { timeout: 35000, maxBuffer: 1024 * 1024 });
  t.diagnostic(legacy.stdout); assert.match(legacy.stdout, /DONE legacy-skeleton/); assert.match(legacy.stdout, /EXCHANGES 0/);
  appMode = 'missing'; await fs.rename(path.join(packageRoot, 'hand-mesh/worker.exe'), path.join(packageRoot, 'hand-mesh/worker.missing'));
  const missing = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-missing'), packageRoot], { timeout: 35000, maxBuffer: 1024 * 1024 });
  t.diagnostic(missing.stdout); assert.match(missing.stdout, /DONE skeleton-only frames=/); assert.ok(!missing.stdout.includes('FAILURE'));
  if (process.env.XRB_TEST_PUBLIC_HTTPS) {
    const scriptFile = path.join(root, 'public-policy.js');
    await fs.writeFile(scriptFile, `fetch(${JSON.stringify(probeUrl)},{method:'POST',headers:{'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)}).then(r=>console.log('DONE public-loopback '+r.status)).catch(e=>console.log('DONE public-loopback blocked '+e.name));`);
    const observed = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [process.env.XRB_TEST_PUBLIC_HTTPS, policyFile, pin, path.join(root, 'cache-public-policy'), scriptFile, 'policy-only'], { timeout: 50000, maxBuffer: 1024 * 1024 });
    t.diagnostic(observed.stdout); t.diagnostic(JSON.stringify(policyRequests)); assert.match(observed.stdout, /DONE public-loopback (?:200|blocked)/);
  } else t.diagnostic('Local HTTPS is not public-address-space evidence; public network probe is an explicit opt-in.');
});
