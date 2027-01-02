// Explicit native lane: actual CEF, fixture-pinned HTTPS, no browser policy bypass.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import http from 'node:http';
import { build } from 'esbuild';
import { handsMessage, readHandsRecording } from '@app/runtime/testing';
import { recordingDataRoot } from '@xr-build/sdk/testing';
import { handProfile } from '@app/runtime/core';
import { createHash, X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';
import { checkPublishedAddress } from '../src/package-embed.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { surfacePackageFixturePaths } from './native-package-paths.fixture.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { inspectZip } from '../src/artifact-zip.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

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
  const root = await temporaryDirectory(t, { prefix: 'published-cef' });
  const key = path.join(root, 'key.pem'), cert = path.join(root, 'cert.pem');
  const openssl = process.env.XRB_TEST_OPENSSL ?? (process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Git/usr/bin/openssl.exe') : 'openssl');
  await exec(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const certificate = await fs.readFile(cert), pin = createHash('sha256').update(new X509Certificate(certificate).raw).digest('hex');
  let origin = '', foreignOrigin = '', nativeMode = false, action = '', appMode = 'normal';
  const proofDir = process.env.XRB_PROOF_DIR;
  if (proofDir) await fs.mkdir(proofDir, { recursive: true });
  const policyRequests: string[] = [];
  const probe = http.createServer((req, res) => {
    const sender = req.headers.origin ?? '';
    policyRequests.push(`${req.method} ${sender} private-network=${req.headers['access-control-request-private-network'] ?? 'absent'}`);
    const allowed = sender === origin || !!process.env.XRB_TEST_PUBLIC_HTTPS && sender === new URL(process.env.XRB_TEST_PUBLIC_HTTPS).origin;
    res.writeHead(req.method === 'OPTIONS' ? 204 : 200, { 'Access-Control-Allow-Origin': allowed ? sender : 'null', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Cache-Control': 'no-store' }); res.end(req.method === 'OPTIONS' ? undefined : 'probe');
  });
  await new Promise<void>(r => probe.listen(0, '127.0.0.1', r));
  onTeardown(t, async () => { probe.closeAllConnections(); await new Promise<void>(r => probe.close(() => r())); });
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
    let app, frames=0, inputFrames=0, meshDrawn=false;
    try {
      const late=mode==='late-connect';
      const keepProof=late && ${!!proofDir};
      const renderer = new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:keepProof}); document.body.append(renderer.domElement);
      app=createApp(renderer,{runtime:{pointer:false,hands:{smoothing:false,prediction:false}}});
      const began=performance.now();
      const finish=async text=>{
        clearInterval(interval);
        try {
          if(keepProof){
            const png=await new Promise(resolve=>renderer.domElement.toBlob(resolve));
            if(!png || !(await fetch('/mesh-proof.png',{method:'POST',body:png})).ok)throw Error('capture failed');
          }
          console.log('DONE '+text);
        } catch(e){console.log('DONE FAILURE '+e.message);}
        finally {app.dispose();}
      };
      const interval=setInterval(()=>{
        ++frames;
        if(app.runtime.currentHands.length) {++inputFrames;if(Math.abs(app.runtime.currentHands[0].keypoints[0][0])>.9){void finish('FAILURE published profile overrode package');return;}}
        const mesh=app.runtime.handsObject.getObjectByName('app-hand-mesh')?.children[0];
        if(late && inputFrames===10 && !mesh)console.log('MESH skeleton before geometry frames='+inputFrames);
        if(mode==='missing'&&inputFrames>=10&&app.runtime.handMeshStatus.startsWith('Skeleton fallback')) {
          void finish('skeleton-only frames='+inputFrames);return;
        }
        if(mesh && late && !meshDrawn) mesh.onAfterRender=()=>{meshDrawn=true;};
        if(mesh && (!late || meshDrawn)) {
          const count=mesh.geometry.getAttribute('position').count;
          void finish('native-geometry vertices='+count+' skeletonFrames='+inputFrames+' frames='+frames+' elapsed-ms='+Math.round(performance.now()-began));
        } else if(performance.now()-began>25000) void finish('FAILURE native mesh '+app.runtime.handMeshStatus+' '+JSON.stringify(app.runtime.handMeshState));
      },16);
      if(!late) fetch(${JSON.stringify(probeUrl)},{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>console.log('POLICY https-loopback '+r.status)).catch(e=>console.log('POLICY https-loopback blocked '+e.name));
    } catch(e) {console.log('DONE FAILURE '+e.message);app?.dispose();}
    }
  `, resolveDir: path.resolve('packages/runtime'), sourcefile: 'published-fixture.ts' }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  const sdkScript = bundle.outputFiles[0].text;
  const channelBundle = await build({ stdin: { contents: `
    import {HostChannel} from './src/channel.ts';
    import {NativeChannel} from './src/native-channel.ts';
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    export function watchHands(legacy=false){
      const host=globalThis.__APP_HOST__;if(!host?.display||!host?.channelRequest)throw Error('Missing skeleton host metadata');
      const channel=new HostChannel(host,legacy?{createSocket:url=>new WebSocket(url)}:{});let count=0;
      channel.onHands(m=>{if(m.hands.length)++count;});
      return {close:()=>channel.close(),async advance(label){const before=count,start=performance.now();while(count<before+6&&performance.now()-start<5000)await wait(5);if(count<before+6)throw Error('Skeleton stopped '+label);console.log('SKELETON '+label+' frames='+count);}};
    }
    export async function measureCadence(){
      const host=globalThis.__APP_HOST__,native=new NativeChannel(host),old=new WebSocket(host.fixtureChannelUrl);old.binaryType='arraybuffer';
      const samples=[new Map(),new Map()];
      function sample(index,data){const view=new DataView(data);if(view.getUint8(0)===2)samples[index].set(view.getUint32(4,true),{capture:view.getFloat64(8,true),received:host.hostNow()});}
      native.onmessage=e=>sample(0,e.data);old.onmessage=e=>sample(1,e.data);
      await wait(500);const start=host.hostNow();await wait(3000);const end=host.hostNow();await wait(100);
      const values=samples.map(map=>[...map.values()].filter(s=>s.capture>=start&&s.capture<=end));
      const percentile=(list,q)=>list.sort((a,b)=>a-b)[Math.floor((list.length-1)*q)];
      const stats=values.map(list=>({frames:list.length,hz:list.length*1000/(end-start),p50:percentile(list.map(s=>s.received-s.capture),.5),p95:percentile(list.map(s=>s.received-s.capture),.95)}));
      const result={native:stats[0],websocket:stats[1]};native.close();old.close();console.log('CADENCE '+JSON.stringify(result));
      if(stats[0].frames<270||stats[0].frames<stats[1].frames*.98)throw Error('Pushed channel lost cadence');
      if(stats[0].p50>stats[1].p50+1||stats[0].p95>stats[1].p95+1)throw Error('Pushed channel added latency beyond 1 ms scheduling tolerance');
      console.log('DONE cadence');
    }
  `, resolveDir: path.resolve('packages/runtime'), sourcefile: 'channel-fixture.ts' }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  const script = `
    import {watchHands,measureCadence} from '/channel-fixture.js';
    const wait = ms => new Promise(r=>setTimeout(r,ms));
    const host=globalThis.__APP_HOST__;
    if(location.pathname==='/child/') {
      let refused=false,channelRefused=false; try {parent.__APP_HOST__.meshRequest('/frame','{"epoch":"fixture"}',()=>{});} catch {refused=true;}
      try {parent.__APP_HOST__.channelListen(()=>{});}catch{channelRefused=true;}
      parent.postMessage({child:refused&&channelRefused},'*');
    } else if('__ACTION__'==='early-replace'){(async()=>{const skeleton=watchHands();await skeleton.advance('early-replace');if(host.meshActive?.())throw Error('Early route change retained mesh');skeleton.close();console.log('DONE early-route-skeleton');})().catch(e=>console.log('DONE FAILURE '+e.message));
    } else if('__ACTION__'==='cadence'){measureCadence().catch(e=>console.log('DONE FAILURE '+e.message));
    } else if(host?.meshRequest && location.pathname==='/apps/surface/') { (async()=>{
      const skeleton=watchHands('__ACTION__'.startsWith('legacy-'));
      await skeleton.advance('initial');
      if(!host?.meshRequest) throw Error('missing bridge');
      const response=await new Promise(r=>host.meshRequest('/connect','{"epoch":"fixture"}',r));
      if(response.status!==200) throw Error('admission failed'); console.log('CONNECTED');
      if('__ACTION__'==='navigate') {location.href='/redirect-foreign/';return;}
      if('__ACTION__'==='inflight') {host.meshRequest('/frame','{"epoch":"fixture","testDelayMs":300}',r=>{if(r.status===200)console.log('FAILURE late-response');});setTimeout(()=>location.href='/redirect-foreign/',100);return;}
      if('__ACTION__'==='reopen') {skeleton.close();await wait(100);const next=watchHands();await next.advance('reopened');next.close();console.log('DONE channel-reopened');return;}
      if('__ACTION__'==='busy') {
        const call=body=>new Promise(r=>host.meshRequest('/frame',JSON.stringify({epoch:'fixture',...body}),r));
        if((await call({testDelayMs:1500})).status!==408)throw Error('Native deadline did not release pending slot');
        if((await call({})).status!==429)throw Error('Busy refusal was not answered');
        await wait(700);
        for(let i=0;i<100;i++)if((await call({})).status!==200)throw Error('Fast request/reply race stuck pending');
        await skeleton.advance('after-busy');console.log('DONE busy-recovered');return;
      }
      if('__ACTION__'.includes('route-')) {
        if('__ACTION__'.endsWith('push'))history.pushState({},'', '?state=1');
        if('__ACTION__'.endsWith('replace'))history.replaceState({},'', '?state=2');
        if('__ACTION__'.endsWith('hash'))location.hash='pose';
        if('__ACTION__'.endsWith('strip'))history.replaceState({},'', location.pathname);
        await skeleton.advance('__ACTION__');
        if(host.meshActive())throw Error('URL change retained exact-URL mesh');
        skeleton.close();console.log('DONE route-skeleton');return;
      }
      if('__ACTION__'==='reload') {if(!sessionStorage.getItem('did-reload')){sessionStorage.setItem('did-reload','yes');location.reload();}else console.log('DONE fresh-reload');return;}
      if('__ACTION__'==='replay') {let refused=false;try{host.meshRequest('/connect','{"epoch":"replayed"}',()=>console.log('FAILURE replayed response'));}catch{refused=true;}if(!refused)throw Error('replayed connect accepted');console.log('DONE replay-denied');return;}
      for(const src of ['/child/', '__FOREIGN_ORIGIN__'+'/child/']) {
        const child=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('child did not load '+src)),4000);addEventListener('message',e=>{if(e.data.child!==undefined){clearTimeout(timeout);resolve(e.data.child)}},{once:true});const f=document.createElement('iframe');f.src=src;document.body.append(f)});
        if(!child) throw Error('borrowed bridge accepted');
      }
      const popup=window.open('__FOREIGN_ORIGIN__'+'/other/'); if(popup){popup.close();throw Error('popup inherited browser');}
      history.pushState({},'', '/other/'); await wait(100);
      if(host.meshActive()) throw Error('navigation kept admission');
      await skeleton.advance('other-route');
      history.pushState({},'', '/apps/surface/'); await wait(100);
      if(host.meshActive()) throw Error('route return revived admission');
      await skeleton.advance('route-return');skeleton.close();
      console.log('DONE admitted-frame-and-revocation');
    })().catch(e=>console.log('DONE FAILURE '+e.message));
    } else { (async()=>{if(host?.meshRequest)throw Error('Foreign mesh bridge');const skeleton=watchHands();await skeleton.advance('refused-document');skeleton.close();console.log('DONE foreign-denied');})().catch(e=>console.log('DONE FAILURE '+e.message)); }
  `;
  const server = https.createServer({ key: await fs.readFile(key), cert: certificate }, (req, res) => {
    if (proofDir && appMode === 'late-connect' && req.method === 'POST' && req.url === '/mesh-proof.png') {
      if (!(Number(req.headers['content-length']) > 0) || Number(req.headers['content-length']) > 2 * 1024 * 1024) { res.writeHead(413).end(); return; }
      const png = path.join(proofDir, 'published-mesh.png');
      void pipeline(req, createWriteStream(png)).then(() => res.writeHead(204).end(), () => res.writeHead(500).end());
      return;
    }
    if (req.url === '/channel-fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(channelBundle.outputFiles[0].text); return; }
    if (action === 'canonical-redirect' && req.url === '/apps/surface/') { res.writeHead(302, { location: '/apps/surface/index.html' }); res.end(); return; }
    if (req.url === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(sdkScript.replaceAll('__APP_MODE__', appMode)); return; }
    if (action === 'unavailable') { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Content unavailable</title><script>console.log("DONE content-unavailable")</script>'); return; }
    if (nativeMode) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Published hand fixture</title><script>globalThis.__APP_HAND_POLICY__="webxr";globalThis.__APP_HAND_PROFILE__={version:1,offsetMm:{x:1000,y:0,z:0},sizeFactor:1};</script><script type="module" src="/fixture.js"></script>'); return; }
    if (req.url === '/redirect-foreign/') { res.writeHead(302, { location: foreignOrigin + '/other/' }); res.end(); return; }
    if (req.url === '/redirect/') { res.writeHead(302, { location: '/other/' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Published hand fixture</title>${action === 'early-replace' ? '<script>history.replaceState({}, "", "?boot=1")</script>' : ''}<script type="module">${script.replaceAll('__ACTION__', action).replaceAll('__FOREIGN_ORIGIN__', foreignOrigin)}</script>`);
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  onTeardown(t, async () => { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); });
  const foreign = https.createServer({ key: await fs.readFile(key), cert: certificate }, server.listeners('request')[0] as any);
  await new Promise<void>(r => foreign.listen(0, '127.0.0.1', r));
  onTeardown(t, async () => { foreign.closeAllConnections(); await new Promise<void>(r => foreign.close(() => r())); });
  origin = `https://localhost:${(server.address() as any).port}`;
  foreignOrigin = `https://localhost:${(foreign.address() as any).port}`;
  const policy = publishedMeshAdmission(origin + '/apps/surface/', { publisher: 'fixture', id: 'surface' });
  const policyFile = path.join(root, 'policy.json'); await fs.writeFile(policyFile, JSON.stringify(policy));
  await fs.writeFile(path.join(root, 'sample-hands.bin'), Buffer.from(handsMessage([{ id: 1 }], 0)));
  const fixtureFetch = ((address, init) => new Promise<Response>((resolve, reject) => {
    // Test-only trust of this fixture's CA, with normal hostname/TLS verification.
    https.get(String(address), { ca: certificate, signal: init?.signal ?? undefined }, response => {
      response.resume(); resolve(new Response(null, { status: response.statusCode, headers: Object.fromEntries(Object.entries(response.headers).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) }));
    }).on('error', reject);
  })) as typeof fetch;
  await checkPublishedAddress(policy.url, fixtureFetch);
  action = 'canonical-redirect';
  await assert.rejects(checkPublishedAddress(policy.url, fixtureFetch), /redirects to .*index.html.*publish again/);
  action = 'cadence';
  const cadence = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-cadence'), '', 'cadence'], { timeout: 35000, maxBuffer: 1024 * 1024 });
  t.diagnostic(cadence.stdout); assert.match(cadence.stdout, /DONE cadence/); assert.ok(!cadence.stdout.includes('FAILURE'), cadence.stdout);
  for (const [name, url, expected, exchanges] of [
    ['admitted', policy.url, 'admitted-frame-and-revocation', 1],
    ['canonical-redirect', policy.url, 'foreign-denied', 0],
    ['busy', policy.url, 'busy-recovered', 102],
    ['reopen', policy.url, 'channel-reopened', 1],
    ['early-replace', policy.url, 'early-route-skeleton', 0],
    ['route-strip', policy.url + '?campaign=selected', 'route-skeleton', 1],
    ...['route-push', 'route-replace', 'route-hash', 'legacy-route-push', 'legacy-route-replace', 'legacy-route-hash'].map(name => [name, policy.url, 'route-skeleton', 1] as const),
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
    action = name === 'navigate-redirect' ? 'navigate' : ['replay', 'reload', 'inflight', 'unavailable', 'canonical-redirect', 'busy', 'reopen', 'early-replace'].includes(name) || name.includes('route-') ? name : '';
    await fs.writeFile(policyFile, JSON.stringify(name === 'route-strip' ? publishedMeshAdmission(url, { publisher: 'fixture', id: 'surface' }) : policy));
    const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [url, policyFile, pin, path.join(root, `cache-${name}`)], { timeout: 35000, maxBuffer: 1024 * 1024 });
    t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
    assert.ok(!stdout.includes('FAILURE'), stdout); assert.ok(stdout.includes(`DONE ${expected}`), stdout);
    assert.ok(stdout.includes(`EXCHANGES ${exchanges}`), stdout);
  }
  await fs.writeFile(policyFile, JSON.stringify(policy));
  nativeMode = true; action = '';
  const { app, sourceRoot, generation, generationId, userRoot } = surfacePackageFixturePaths(root);
  for (const dir of [app, sourceRoot, generation]) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><title>Published hand fixture</title><script type="module" src="fixture.js"></script>');
  await fs.writeFile(path.join(app, 'fixture.js'), sdkScript.replaceAll('__APP_MODE__', 'normal'));
  await fs.writeFile(path.join(sourceRoot, 'xrb-mesh-payload.json'), JSON.stringify({ version: 2, notices: ['NOTICE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'NOTICE.txt'], redistributable: true }] }));
  await fs.copyFile(path.join(runtime!, 'mesh-fixture.exe'), path.join(generation, 'worker.exe')); await fs.writeFile(path.join(generation, 'NOTICE.txt'), 'Native test fixture. No model or device data.');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture surface', program: 'worker.exe', args: ['--worker'], runtime: { id: 'surface', generation: generationId }, packagePolicy: { version: 1 }, capabilities: [], settingsVersion: 1, preparationTimeoutMs: 10000 });
  const owner = { key: 'workspace:fixture', sourceRoot, dependencyRoot: root, meta: { handMesh: declaration } };
  await fs.writeFile(path.join(generation, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, generation)));
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const built = await packager.build({ app, runtimeDir: runtime!, plugins: [], selection, config: { ...selection, plugins: {} }, handProfile: handProfile(), handPolicy: 'native', embed: false, launchUrl: policy.url, publication: { publisher: 'fixture', id: 'surface' },
    mesh: { catalog: { selected: [owner] } as any, userRoot, choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
    projectName: 'Published hand fixture', identity: { id: 'published-surface', title: 'Published hand fixture', version: '1.0.0' }, out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: message => t.diagnostic(message) });
  const packageRoot = path.join(root, 'package'); await fs.mkdir(packageRoot);
  await inspectZip(built.file, async (name, bytes) => {
    assert.ok(!name.startsWith('app/'), 'Embed off must not carry app content');
    const file = path.join(packageRoot, name); await fs.mkdir(path.dirname(file), { recursive: true });
    await pipeline(bytes, createWriteStream(file, { flags: 'wx' }));
  });
  const installed = JSON.parse(await fs.readFile(path.join(packageRoot, 'app.json'), 'utf8'));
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

  // Published bridge reply arrives late: the package really handles the first connect before CEF holds the reply.
  const pose = readHandsRecording(fileURLToPath(new URL('rig-2026-10-08.hands', recordingDataRoot))).find(frame => frame.seq === 3634)?.hands[0];
  assert.ok(pose, 'recorded rig hand at sequence 3634');
  await fs.writeFile(path.join(packageRoot, 'sample-hands.bin'), Buffer.from(handsMessage([{ id: 1, handedness: pose.handedness, keypoints: pose.keypoints }], 0)));
  appMode = 'late-connect';
  const retry = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [policy.url, policyFile, pin, path.join(root, 'cache-retry'), packageRoot, 'late-connect'], { timeout: 50000, maxBuffer: 2 * 1024 * 1024 });
  t.diagnostic(retry.stdout);
  assert.match(retry.stdout, /MESH connect attempt=1 status=200/);
  assert.match(retry.stdout, /MESH skeleton before geometry frames=10/);
  assert.match(retry.stdout, /MESH connect attempt=2 status=200 elapsed-ms=\d+ same-epoch=1 new-sequence=1 same-run=1/);
  const drawn = retry.stdout.match(/MESH held connect replies released[\s\S]*DONE native-geometry vertices=3 skeletonFrames=(\d+)/);
  assert.ok(drawn, retry.stdout);
  assert.ok(Number(drawn[1]) > 10, 'skeleton delivery continues through mesh recovery');
  assert.doesNotMatch(retry.stdout, /FAILURE/);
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
