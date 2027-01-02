// Real production host from reconciled artifacts. No host replacement or store-root override.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import net from 'node:net';
import { inflateSync } from 'node:zlib';
import https from 'node:https';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { assertPrerequisiteHost } from '../src/prerequisite-support.ts';
import { prerequisiteProducerFingerprint, REVIEWED_PREREQUISITE_PRODUCER } from '../src/prerequisite-producer.ts';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { surfacePackageFixturePaths } from './native-package-paths.fixture.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { handProfile } from '@app/runtime/core';
import { packager, desktopArtifact } from '@xr-build/desktop-package/testing';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { buildDelivery } from '../src/build-pipeline.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { archiveVerifiedFolder } from '../src/target-access.ts';
import type { DeliveryTarget, TargetBuildOptions } from '../src/packagers.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';
import { assertIsolatedWindowsDesktop } from './isolated-windows.ts';
import { resolveToken, themeBlocks } from './helpers/design-tokens.ts';
const exec = promisify(execFile), sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until<T>(get: () => Promise<T>, what: string, ms = 20000): Promise<T> {
  const end = Date.now() + ms; let last: unknown;
  while (Date.now() < end) { try { const result = await get(); if (result) return result; } catch (e) { last = e; } await sleep(50); }
  throw Error(`${what}: ${last ?? 'deadline'}`);
}
async function cdp(address: string) {
  const socket = new WebSocket(address); let id = 0;
  await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve(), { once: true }); socket.addEventListener('error', reject, { once: true }); });
  const jobs = new Map<number, { resolve(value: any): void; reject(error: unknown): void }>();
  socket.addEventListener('message', e => { const m = JSON.parse(String(e.data)), job = jobs.get(m.id); if (!job) return; jobs.delete(m.id); m.error ? job.reject(m.error) : job.resolve(m.result); });
  socket.addEventListener('close', () => { for (const job of jobs.values()) job.reject(Error('retired document')); jobs.clear(); });
  const send = (method: string, params = {}) => new Promise<any>((resolve, reject) => {
    const key = ++id, timer = setTimeout(() => { jobs.delete(key); reject(Error(`CDP deadline ${method}`)); }, 5000);
    jobs.set(key, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  return { send, close: () => socket.close(), evaluate: async (expression: string) => {
    const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert.ok(!value.exceptionDetails, JSON.stringify(value.exceptionDetails)); return value.result.value;
  } };
}
function pngPixels(bytes: Buffer) {
  assert.equal(bytes.subarray(1,4).toString(),'PNG');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),depth=bytes[24],type=bytes[25];
  assert.equal(depth,8);assert.ok(type===2||type===6);assert.equal(bytes[28],0);
  const channels=type===6?4:3,stride=width*channels,chunks:Buffer[]=[];
  for(let offset=8;offset<bytes.length;){const length=bytes.readUInt32BE(offset),kind=bytes.toString('ascii',offset+4,offset+8);if(kind==='IDAT')chunks.push(bytes.subarray(offset+8,offset+8+length));offset+=length+12;}
  const raw=inflateSync(Buffer.concat(chunks)),pixels=Buffer.alloc(height*stride);assert.equal(raw.length,height*(stride+1));
  const paeth=(a:number,b:number,c:number)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];assert.ok(filter<=4);for(let x=0;x<stride;x++){const left=x>=channels?pixels[y*stride+x-channels]:0,up=y?pixels[(y-1)*stride+x]:0,corner=y&&x>=channels?pixels[(y-1)*stride+x-channels]:0;pixels[y*stride+x]=(raw[y*(stride+1)+x+1]+(filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,corner)))&255;}}
  return {width,height,at:(x:number,y:number)=>[...pixels.subarray(y*stride+x*channels,y*stride+x*channels+channels)]};
}
async function freePort() {
  const server = net.createServer(); await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as net.AddressInfo).port; await new Promise<void>(r => server.close(() => r())); return port;
}
const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const worker = process.env.XRB_TEST_PACKAGE_PREREQUISITE_WORKER;
const converter = process.env.XRB_TEST_PREREQUISITE_WORKER;
const driver = process.env.XRB_TEST_PACKAGE_PREREQUISITE_DRIVER;

// A real format target, not a bypass of production resolution or final readback.
const station: DeliveryTarget = {
  name: 'station-fixture', needs: { built: true }, prerequisites: { version: 1 },
  artifact: {
    plan(input) { const desktop = desktopArtifact.plan(input) as any; return { version: 1,
      paths: Object.fromEntries(Object.entries(desktop.paths).map(([a, b]) => [a, `Station/App/${b}`])),
      generated: Object.fromEntries(Object.entries(desktop.generated).map(([a, b]) => [`Station/App/${a}`, b])) } as any; },
    inspect: inspectZip,
  },
  async build(input: TargetBuildOptions) {
    const plan = await station.artifact!.plan(input), stage = path.join(input.out, 'payload'); await fs.mkdir(stage);
    for (const [source, destination] of Object.entries(plan.paths)) {
      const target = path.join(stage, destination); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.copyFile(path.join(input.built.root, source), target);
    }
    for (const [name, bytes] of Object.entries(plan.generated ?? {})) { const file = path.join(stage, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes); }
    const file = path.join(input.out, 'station.zip'); await archiveVerifiedFolder(stage, file); return { file, sizeBytes: (await fs.stat(file)).size };
  },
};

test('real built Desktop and station packages provision once, activate and recover in both Embed modes', { skip: !workspace || !worker || !converter || !driver, timeout: 600000 }, async t => {
  await assertIsolatedWindowsDesktop();
  assert.ok(process.env.XRB_TEST_ROOT, 'explicit owned output required');
  assert.equal(await prerequisiteProducerFingerprint(REPO), REVIEWED_PREREQUISITE_PRODUCER, 'reviewed source and recipe pin');
  const hp = await resolvedHostPaths(REPO, path.resolve(workspace!)); assert.equal(hp.problem, null); assert.equal(hp.rebuilt, true);
  await assertPrerequisiteHost(hp.releaseDir, (await buildPrerequisiteResources()).hashes);
  const root = await temporaryDirectory(t, { prefix: 'built-prerequisite' });
  const childName = `SurfaceFixture${randomBytes(8).toString('hex')}`;
  const known = (await exec('powershell.exe', ['-NoProfile', '-Command', '[Environment]::GetFolderPath("LocalApplicationData")'])).stdout.trim();
  const low = (await exec('powershell.exe', ['-NoProfile', '-Command', '(New-Object -ComObject Shell.Application).NameSpace("shell:LocalAppDataLow").Self.Path'])).stdout.trim();
  assert.ok(path.isAbsolute(low), 'Windows LocalAppDataLow known folder is available');
  const store = path.join(known, childName), journal = path.join(known, `.prerequisite-${createHash('sha256').update(childName.toLowerCase()).digest('hex').slice(0,24)}`);
  const domainRoot = path.join(low, childName);
  assert.equal(await fs.stat(domainRoot).then(() => true, () => false), false, 'never adopt an existing Domain folder');
  assert.equal(await fs.stat(store).then(() => true, () => false), false, 'never adopt an existing personal store');
  assert.equal(await fs.stat(journal).then(() => true, () => false), false, 'never adopt an existing transaction');
  const owned = new Set<() => Promise<void>>();
  const fixtureRoots = new Map<string, { dev: bigint; ino: bigint }>();
  const storageRoots: Array<{ folder: string; group: string; id: string }> = [];
  onTeardown(t, async () => {
    for (const stop of owned) await stop().catch(error => t.diagnostic(`Cleanup: ${error}`));
    for (const { folder, group, id } of storageRoots) {
      const marker = await fs.readFile(path.join(folder, '.app-storage-owner'), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
      const created = fixtureRoots.get(folder);
      if (marker === `app-storage-v1\n${group}\n${id}\n`) await fs.rm(folder, { recursive: true });
      else if (marker === null && created) {
        const current = await fs.lstat(folder, { bigint: true });
        // Failed startup may leave partial backup contents and no marker, so use the identity recorded at creation.
        if (current.isDirectory() && current.dev === created.dev && current.ino === created.ino) await fs.rm(folder, { recursive: true });
        else throw Error(`Refusing to remove unowned test storage: ${folder}`);
      }
      else if (marker !== null || await fs.stat(folder).then(() => true, () => false)) throw Error(`Refusing to remove unowned test storage: ${folder}`);
    }
    await fs.rmdir(domainRoot).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    await fs.rm(store, { recursive: true, force: true }); await fs.rm(journal, { recursive: true, force: true });
  });
  const key = path.join(root, 'key.pem'), cert = path.join(root, 'cert.pem');
  const openssl = path.join(process.env.ProgramFiles!, 'Git/usr/bin/openssl.exe');
  await exec(openssl, ['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost']);
  const certificate = new X509Certificate(await fs.readFile(cert));
  // Child-process-only trust of this fixture's exact public key, never a global certificate/policy change.
  const spki = createHash('sha256').update(certificate.publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  // Data-only receiver: no renderer, scene, canvas, skeleton or mesh drawing.
  const bundled = await build({ stdin: { contents: `import {HostChannel} from './src/channel.ts';import {HandMeshClient,pageMeshRuntime,meshRuntime} from './src/hand-mesh-client.ts';
    globalThis.fixture={ticks:0,hands:0,vertices:0,error:''};try{const channel=new HostChannel(globalThis.__APP_HOST__),mesh=new HandMeshClient(pageMeshRuntime(globalThis.__APP_HOST__)??meshRuntime(globalThis.__APP_HOST__.handMeshRuntimeJson));let hands=[],sample=0;
    channel.onHands(m=>{if(m.hands.length)++fixture.hands;hands=m.hands.map(h=>({id:h.id,handedness:h.handedness===0?'left':h.handedness===1?'right':'unknown',keypoints:h.keypoints}));sample=channel.hostToPage(m.captureTimeMs)});
    setInterval(()=>{++fixture.ticks;const received=mesh.update(hands,sample);fixture.vertices=received[0]?.positions.length/3||0;fixture.status=mesh.status;fixture.state=mesh.state;},16);
    addEventListener('pagehide',()=>{channel.close();mesh.close()})}catch(e){fixture.error=e.message}`,
    resolveDir: path.join(REPO, 'packages/runtime'), sourcefile: 'prerequisite-data-fixture.ts' }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  // The fixture page sets no theme, so it paints the light page background; --bg reaches its hex only through the token tiers.
  const { light } = themeBlocks(), background = resolveToken('--bg', light, light);
  assert.match(background, /^#[0-9a-f]{6}$/i, `--bg resolves to a six-digit hex colour, not ${background}`);
  const pageCss = `:root{--bg:${background}}html,body{margin:0;width:100%;height:100%;background:var(--bg)}`;
  const html = '<!doctype html><title>Prerequisite fixture</title><link rel="stylesheet" href="fixture.css"><script type="module" src="fixture.js"></script>';
  const server = https.createServer({ key: await fs.readFile(key), cert: await fs.readFile(cert) }, (req, res) => {
    const script = req.url?.endsWith('fixture.js'), css = req.url?.endsWith('fixture.css');
    res.writeHead(200, { 'content-type': script ? 'text/javascript' : css ? 'text/css' : 'text/html' }); res.end(script ? bundled.outputFiles[0].text : css ? pageCss : html);
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  onTeardown(t, async () => { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); });
  const launchUrl = `https://localhost:${(server.address() as net.AddressInfo).port}/surface/`;
  const { app, sourceRoot, generation, generationId, userRoot } = surfacePackageFixturePaths(root);
  for (const dir of [app, sourceRoot, generation]) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(app, 'index.html'), html); await fs.writeFile(path.join(app,'fixture.css'),pageCss); await fs.writeFile(path.join(app, 'fixture.js'), bundled.outputFiles[0].text);
  await fs.copyFile(converter!, path.join(generation, 'tool.exe')); await fs.copyFile(worker!, path.join(generation, 'processor.exe')); await fs.writeFile(path.join(generation, 'NOTICE.txt'), 'Synthetic fixture components. No user data ships.');
  await fs.writeFile(path.join(sourceRoot, 'xrb-mesh-payload.json'), JSON.stringify({ version: 2, notices: ['NOTICE.txt'], files: [{ from: 'runtime', include: ['tool.exe','processor.exe','NOTICE.txt'], redistributable: true }] }));
  const prerequisite = { ...surfacePrerequisite(), store: { ...surfacePrerequisite().store, child: childName },
    helpLink: { text: 'Download here', url: 'https://example.org/models' },
    check: { version: 1, program: 'tool.exe', cwd: '.', args: ['--check', { capability: 'user-store' }] },
    install: { version: 1, program: 'tool.exe', cwd: '.', args: ['--convert-package', { capability: 'input-file' }, { capability: 'user-store' }, { capability: 'scratch' }] } };
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface fixture', program: 'processor.exe', args: ['--processor',childName], runtime: { id: 'surface', generation: generationId }, packagePolicy: { version: 1, prerequisite }, capabilities: [], settingsVersion: 1 });
  const owner = { key: 'workspace:surface', sourceRoot, dependencyRoot: root, meta: { handMesh: declaration } };
  await fs.writeFile(path.join(generation, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, generation)));
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const input = path.join(root, 'input.zip'); await fs.writeFile(input, 'neutral');
  const slowInput = path.join(root, 'delayed.zip'); await fs.writeFile(slowInput, 'delayed');
  const localClosures: string[] = [];
  let previousPackage = false;
  for (const format of ['desktop','station'] as const) for (const embed of [true,false]) {
    const id = `${childName}-${format}-${embed?'embedded':'online'}`;
    const domain = embed ? childName : null;
    const group = domain ?? 'Apps', folder = path.join(domain ? low : known, group, id);
    assert.equal(await fs.stat(folder).then(() => true, () => false), false, 'never adopt an existing package storage root');
    storageRoots.push({ folder, group, id });
    const options = { app, runtimeDir: hp.releaseDir, plugins: [], selection, config: { ...selection, plugins: {}, packageStorage: { version: 1, domain, packageId: id } }, handPolicy: 'native' as const, handProfile: handProfile(), embed, launchUrl, publication: { publisher: 'fixture', id: 'surface' },
      mesh: { catalog: { selected: [owner] } as any, userRoot, choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
      projectName: 'Prerequisite fixture', identity: { id, title: 'Prerequisite fixture', version: '1.0.0' }, out: path.join(root, id, 'out'), workDir: path.join(root, id, 'work'), log(message: string) { t.diagnostic(`${id}: ${message}`); } };
    const result = format === 'desktop' ? await packager.build(options) : await buildDelivery(station, options, path.join(root, id, 'inputs'));
    const extracted = path.join(root, id, 'extracted'); await fs.mkdir(extracted, { recursive: true });
    await inspectZip(result.file, async (name, bytes) => { const file = path.join(extracted, name); await fs.mkdir(path.dirname(file), { recursive: true }); await pipeline(bytes, createWriteStream(file, { flags: 'wx' })); });
    const installedRoot = format === 'desktop' ? extracted : path.join(extracted, 'Station/App');
    const config = JSON.parse(await fs.readFile(path.join(installedRoot, 'app.json'), 'utf8'));
    assert.ok(config.handMesh.prerequisite); assert.equal(await fs.stat(path.join(installedRoot,'app')).then(()=>true,()=>false), embed);
    assert.deepEqual(config.packageStorage, { version: 1, domain, packageId: id });
    assert.equal('dataFolder' in config, false);
    const hostEnvironment = { ...process.env };
    for (const key of Object.keys(hostEnvironment)) if (['APP_HOST_DATA_DIR', 'APP_HOST_LOG_DIR'].includes(key.toUpperCase())) delete hostEnvironment[key];
    const wrongExe = path.join(installedRoot, `wrong-${id}.exe`);
    await fs.copyFile(path.join(installedRoot, `${id}.exe`), wrongExe);
    await assert.rejects(exec(wrongExe, ['--status=stdout'], { cwd: installedRoot, env: hostEnvironment, timeout: 30000, windowsHide: true }), (error: any) => error.code === 4);
    assert.equal(await fs.stat(folder).then(() => true, () => false), false, 'identity mismatch did not create storage');
    const closure = await Promise.all(['hand-mesh/tool.exe','hand-mesh/processor.exe','hand-mesh/mesh.json','mesh-supervisor.exe', ...Object.keys((await buildPrerequisiteResources()).hashes).map(n=>`prerequisites/${n}`)].map(async name => [name,createHash('sha256').update(await fs.readFile(path.join(installedRoot,name))).digest('hex')]));
    localClosures.push(JSON.stringify(closure));
    async function launch(override?: { data: string; logs: string }) {
      const port = await freePort(), connections: Awaited<ReturnType<typeof cdp>>[] = [];
      const env = override ? { ...hostEnvironment, APP_HOST_DATA_DIR: override.data, APP_HOST_LOG_DIR: override.logs } : hostEnvironment;
      const proc = spawn(path.join(installedRoot,`${id}.exe`), [`--remote-debugging-port=${port}`,`--ignore-certificate-errors-spki-list=${spki}`,'--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--status=stdout','--gpu=0'], { cwd: installedRoot, env, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
      let output = ''; proc.stdout.on('data',b=>output+=b);proc.stderr.on('data',b=>output+=b);proc.on('error',e=>output+=String(e));
      const ended = new Promise<void>(r=>proc.once('close',()=>r()));
      const targets = async () => { assert.equal(proc.exitCode,null,output); return await (await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(1000)})).json() as {url:string;webSocketDebuggerUrl:string}[]; };
      async function stop(crash=false) {
        for(const connection of connections)connection.close();
        if(proc.exitCode===null){if(crash)proc.kill();else await exec(driver!,[String(proc.pid),'close'],{windowsHide:true}).catch(()=>proc.kill());}
        let timer: ReturnType<typeof setTimeout> | undefined;
        try{await Promise.race([ended,new Promise<void>(resolve=>{timer=setTimeout(resolve,10000);})]);}finally{clearTimeout(timer);}
        if(proc.exitCode===null){await exec('taskkill.exe',['/PID',String(proc.pid),'/T','/F'],{windowsHide:true}).catch(()=>proc.kill());await ended;}
        owned.delete(cleanup); assert.equal(proc.exitCode,crash?proc.exitCode:0,output);
      }
      const cleanup=()=>stop(); owned.add(cleanup);
      try {
      const appTarget = await until(async()=> (await targets()).find(x=>embed?x.url.startsWith('https://app.local/'):x.url===launchUrl),'app target');
      const page = await cdp(appTarget.webSocketDebuggerUrl); connections.push(page);
      await until(async()=>{const state=await page.evaluate('globalThis.fixture');if(state?.hands>5)return true;throw Error(JSON.stringify(state));},'nonblocking input data');
      assert.deepEqual(await page.evaluate('({canvas:document.querySelectorAll("canvas,svg,video,iframe").length,text:document.body.innerText.trim(),bg:getComputedStyle(document.body).backgroundColor})'),{canvas:0,text:'',bg:`rgb(${background.slice(1).match(/../g)!.map(x=>parseInt(x,16)).join(', ')})`},'fixture contains only the standard plain page background');
      async function dialog() { const target = await until(async()=> (await targets()).find(x=>x.url==='https://prerequisite.local/index.html'),'real first-run dialog');const view=await cdp(target.webSocketDebuggerUrl);connections.push(view);await until(async()=>view.evaluate('!!document.querySelector("dialog[open]")'),'shared view');return view; }
      return {page,dialog,targets,stop,pid:proc.pid!,ended,trace:()=>output.replace(/@channel[^\r\n]*/g,'@channel [redacted]')};
      } catch (error) {
        for (const connection of connections) connection.close();
        if (proc.exitCode === null) { await exec(driver!,[String(proc.pid),'close']).catch(()=>proc.kill()); await Promise.race([ended,sleep(3000)]); if(proc.exitCode===null)proc.kill(); }
        await ended;
        throw new Error(`${error}\nOwned host output: ${output}`);
      }
    }
    const override = { data: path.join(root, id, 'panel-data'), logs: path.join(root, id, 'panel-logs') };
    const panelRun = await launch(override);
    try {
      assert.equal(await fs.stat(folder).then(() => true, () => false), false, 'panel override does not create package storage');
    } finally { await panelRun.stop(); }
    const panelLog = await fs.readFile(path.join(override.logs, 'host.log'), 'utf8');
    assert.ok(panelLog.includes(override.data), 'panel data override takes precedence over frozen package storage');
    const earlierLog = 'Initialize engine version: 2022.3.62f1\n';
    const earlierSave = '{"level":3}\n';
    const datedBackups = async () => (await fs.readdir(folder, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && /^backup-\d{8}-\d{6}$/.test(entry.name)).map(entry => entry.name);
    if (embed) {
      await fs.mkdir(path.dirname(folder), { recursive: true });
      await fs.mkdir(folder);
      const created = await fs.lstat(folder, { bigint: true });
      fixtureRoots.set(folder, { dev: created.dev, ino: created.ino });
      await fs.mkdir(path.join(folder, 'Saves'));
      await fs.writeFile(path.join(folder, 'Player.log'), earlierLog, { flag: 'wx' });
      await fs.writeFile(path.join(folder, 'Saves', 'profile.json'), earlierSave, { flag: 'wx' });
    }
    if (previousPackage) { const reuse=await launch();try{await until(()=>reuse.page.evaluate('fixture.vertices===3'),'second app silent reuse');assert.equal((await reuse.targets()).some(x=>x.url.includes('prerequisite.local')),false);}finally{await reuse.stop();} }
    await fs.rm(store,{recursive:true,force:true});
    let appBackup: string[] = [];
    const first = await launch();let firstFailure=false;try {
      assert.equal(await fs.readFile(path.join(folder, '.app-storage-owner'), 'utf8'), `app-storage-v1\n${group}\n${id}\n`);
      if (embed) {
        appBackup = await datedBackups();
        assert.equal(appBackup.length, 1, 'same-root backup request: one dated backup on real package startup');
        const backup = path.join(folder, appBackup[0]);
        assert.equal(await fs.readFile(path.join(backup, 'Player.log'), 'utf8'), earlierLog);
        assert.equal(await fs.readFile(path.join(backup, 'Saves', 'profile.json'), 'utf8'), earlierSave);
        for (const oldEntry of ['Player.log', 'Saves', '.backup-in-progress']) {
          await assert.rejects(fs.stat(path.join(folder, oldEntry)), { code: 'ENOENT' });
        }
      }
      const view=await first.dialog();assert.equal(await view.evaluate('document.body.innerText.includes("XR Build")'),false);
      // Native child bounds plus actual raster pixels: no app can show around or through the host surface.
      for(const [size,args] of [['normal',['resize','1100','800']],['wide',['resize','1450','900']],['maximised',['maximise']]] as const){
        const native=JSON.parse((await exec(driver!,[String(first.pid),...args])).stdout);
        assert.deepEqual(native.surface,native.client,`${id} ${size}: surface fills the client edge to edge`);
        for(const theme of ['light','dark']){
          await view.evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);
          const metrics=await until(async()=>{const m=await view.evaluate(`(()=>{const d=document.querySelector('dialog'),r=d.getBoundingClientRect();return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,x:r.x,y:r.y,w:r.width,h:r.height,bg:getComputedStyle(document.body).backgroundColor,backdrop:getComputedStyle(d,'::backdrop').backgroundColor,canvas:document.querySelectorAll('canvas').length}})()`);return Math.abs(m.width*m.dpr-native.client[2])<2&&Math.abs(m.height*m.dpr-native.client[3])<2?m:false;},'surface resize follows owner');
          assert.equal(metrics.canvas,0,'dialog bootstrap never creates an app/hand scene');assert.equal(metrics.backdrop,metrics.bg,'opaque existing standard page token');
          assert.ok(Math.abs(metrics.x+metrics.w/2-metrics.width/2)<2&&Math.abs(metrics.y+metrics.h/2-metrics.height/2)<2,'unchanged card remains centred');
          const shot=Buffer.from((await view.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'),image=pngPixels(shot);
          const colour=metrics.bg.match(/\d+/g).slice(0,3).map(Number);
          for(const [x,y] of [[4,4],[image.width-5,4],[4,image.height-5],[image.width-5,image.height-5]])assert.deepEqual(image.at(x,y).slice(0,3),colour,`${id} ${size} ${theme}: outside-card pixels are the plain backdrop`);
          await fs.writeFile(path.join(process.env.XRB_TEST_ROOT!,`backdrop-${id}-${size}-${theme}.png`),shot);
        }
      }
      await exec(driver!,[String(first.pid),'resize','1280','800']);
      const before=await first.page.evaluate('fixture.hands');await sleep(200);assert.ok(await first.page.evaluate('fixture.hands')>before);
      await view.evaluate('document.querySelector("[data-setup-choose]").click()');const chosen=await exec(driver!,[String(first.pid),'choose',input]);assert.match(chosen.stdout,/PASS/);
      await until(()=>view.evaluate('!document.querySelector("[data-setup-install]").disabled'),'chosen file');
      await view.evaluate('document.querySelector("[data-setup-install]").click()');
      await until(()=>view.evaluate('document.querySelector("[data-setup-file]").hidden'),'host-confirmed Done hides row');
      assert.equal(await fs.readFile(path.join(store,'surface.dat'),'utf8'),'surface-v1');
      await view.evaluate('document.querySelector("[data-setup-x]").click()');
      await until(async()=>!(await first.targets()).some(x=>x.url.includes('prerequisite.local')),'Done view closes');
      assert.match((await exec(driver!,[String(first.pid),'revealed'])).stdout,/PASS running app revealed/);
      await until(async()=>{const state=await first.page.evaluate('fixture');if(state.vertices===3)return true;throw Error(JSON.stringify({state,trace:first.trace()}));},'freshly acknowledged same-launch mesh data after Done closes');
      await sleep(500);
      assert.equal(await first.page.evaluate('fixture.vertices'),3,'closing Done preserves freshly acknowledged mesh data without requiring restart');
      assert.deepEqual(await first.page.evaluate('[document.querySelectorAll("canvas,svg,video,iframe").length,document.body.innerText.trim()]'),[0,''],'the app remains plain after feature activation');
      const plain=Buffer.from((await first.page.send('Page.captureScreenshot',{format:'png'})).data,'base64'),pixels=pngPixels(plain),colour=background.slice(1).match(/../g)!.map(x=>parseInt(x,16));
      for(const [x,y] of [[2,2],[Math.floor(pixels.width/2),Math.floor(pixels.height/2)],[pixels.width-3,pixels.height-3]])assert.deepEqual(pixels.at(x,y).slice(0,3),colour,'no hand or mesh is drawn by the data-only fixture');
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT!,`plain-app-${id}.png`),plain);
    } catch(error) { firstFailure=true; throw error; } finally {try{await first.stop();}catch(error){if(!firstFailure)throw error;t.diagnostic(`Additional owner teardown failure: ${error}`);}}
    assert.ok((await fs.readFile(path.join(folder, 'logs', 'host.log'), 'utf8')).includes(folder), 'real host uses its frozen known-folder root');
    t.diagnostic(`${id}: first install and acknowledged geometry passed`);
    const restarted=await launch();try{await until(()=>restarted.page.evaluate('fixture.vertices===3'),'restart silent reuse');assert.equal((await restarted.targets()).some(x=>x.url.includes('prerequisite.local')),false);}finally{await restarted.stop();}
    assert.deepEqual(await datedBackups(), appBackup, 'restart keeps the existing backup without creating another');
    t.diagnostic(`${id}: silent restart passed`);
    await fs.writeFile(path.join(store,'surface.dat'),'tampered');
    const interrupted=await launch();try{
      const view=await interrupted.dialog();await view.evaluate('document.querySelector("[data-setup-choose]").click()');await exec(driver!,[String(interrupted.pid),'choose',slowInput]);
      await until(()=>view.evaluate('!document.querySelector("[data-setup-install]").disabled'),'slow selection');await view.evaluate('document.querySelector("[data-setup-install]").click()');
      // The title counts stages, not converter percentages. Reaching conversion proves more than clicking Install.
      const converting = await until(async () => {
        const state = await view.evaluate(`(() => {
          const install = document.querySelector('[data-setup-install]');
          return {
            stage: document.querySelector('#hands-mesh-setup-title .ds-title-progress')?.textContent ?? null,
            message: document.querySelector('[data-setup-message]').textContent,
            installDisabled: install.disabled,
            installHidden: install.hidden,
            cancelHidden: document.querySelector('[data-setup-cancel]').hidden,
          };
        })()`);
        if (state.stage === '(2/3)') return state;
        throw Error(JSON.stringify(state));
      }, `${id}: blocked converter reached stage 2/3`);
      assert.deepEqual([converting.installDisabled, converting.installHidden, converting.cancelHidden], [true, false, true],
        `${id}: conversion keeps Install visible and disabled, with no Cancel`);
      t.diagnostic(`${id}: ${converting.stage} ${converting.message}; Install visible and disabled, Cancel hidden`);
      const before=await interrupted.page.evaluate('fixture.hands');await sleep(300);assert.ok(await interrupted.page.evaluate('fixture.hands')>before);
      if(format==='desktop'&&embed)await view.evaluate('document.querySelector("[data-setup-x]").click()');
      else if(format==='desktop')await view.evaluate('document.querySelector("dialog").dispatchEvent(new Event("cancel",{cancelable:true}))');
      // Station cases exercise app quit and abrupt owner death respectively.
      if(format==='desktop'){
        await until(async()=>!(await interrupted.targets()).some(x=>x.url.includes('prerequisite.local')),'closed setup surface');
        assert.match((await exec(driver!,[String(interrupted.pid),'revealed'])).stdout,/PASS running app revealed/);
        assert.equal(await interrupted.page.evaluate('fixture.vertices'),0);
        const resumed=await interrupted.page.evaluate('fixture.hands');await sleep(200);assert.ok(await interrupted.page.evaluate('fixture.hands')>resumed,'closing setup reveals the same continuously running app/provider');
      }
    }finally{await interrupted.stop(format==='station'&&!embed);}
    t.diagnostic(`${id}: interrupted owned conversion exited`);
    const repair=await launch();try{
      const view=await repair.dialog();await view.evaluate('document.querySelector("[data-setup-choose]").click()');await exec(driver!,[String(repair.pid),'choose',input]);await until(()=>view.evaluate('!document.querySelector("[data-setup-install]").disabled'),'repair selection');await view.evaluate('document.querySelector("[data-setup-install]").click()');await until(()=>repair.page.evaluate('fixture.vertices===3'),'tamper/interruption repair');
    }finally{await repair.stop();}
    previousPackage=true;
    t.diagnostic(`PASS ${id}: real emitted artifact, optional dialog, received input data, acknowledged no-restart mesh data, restart/reuse, tamper, interruption and repair`);
  }
  assert.ok(localClosures.every(value=>value===localClosures[0]),'all local hand/tool/view bytes identical in both formats and Embed modes');
});
