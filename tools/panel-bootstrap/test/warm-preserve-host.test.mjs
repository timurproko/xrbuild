import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fixture, until } from './fixture.mjs';
import { coreInUse, portHolder, stopPortHolder } from '../runtime.mjs';

for (const mode of ['coordinator', 'shortcut']) test(`warm handoff ${mode} forced recovery preserves the running app host`, { skip: process.platform !== 'win32', timeout: 30000 }, async t => {
  const f = fixture(t), ready = path.join(f.root, 'host-port'), release = path.join(f.root, 'release');
  f.put('host.mjs', `import http from 'node:http';import fs from 'node:fs';const s=http.createServer((_,r)=>r.end('app'));s.listen(0,'127.0.0.1',()=>fs.writeFileSync(${JSON.stringify(ready)},JSON.stringify({port:s.address().port,pid:process.pid,ppid:process.ppid})));setInterval(()=>{if(fs.existsSync(${JSON.stringify(release)}))process.exit(0)},20);`);
  const worker = 'packages/control-panel/src/panel-worker.ts';
  f.put('index.html', '<!doctype html><title>Fixture</title>');
  const hostRunner = new URL('../../../packages/control-panel/src/host-runner.ts', import.meta.url).href;
  f.put(worker, `import {HostRunner} from ${JSON.stringify(hostRunner)};const runner=new HostRunner(async()=>[],async()=>{});await runner.start({projectId:'fixture',mode:'built',hostExe:process.execPath,projectDir:${JSON.stringify(f.root)},entryDir:${JSON.stringify(f.root)},hostArgs:[${JSON.stringify(path.join(f.root, 'host.mjs'))}]});setInterval(()=>{},1000);`);
  f.put('front.mjs', `import http from 'node:http';import {spawn} from 'node:child_process';spawn(process.execPath,[${JSON.stringify(path.join(f.root, worker))}],{stdio:'ignore',windowsHide:true});const s=http.createServer((_,r)=>r.end('front'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port));`);
  const front = spawn(process.execPath, [path.join(f.root, 'front.mjs'), '--shortcut-launch=repository'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, detached: true, env: { ...process.env, LOCALAPPDATA: f.root } });
  let output = ''; front.stdout.on('data', value => { output += value; });
  const exited = new Promise(resolve => front.once('exit', resolve));
  let hostPort = 0;
  const get = port => new Promise((resolve, reject) => { const request = http.get({host:'127.0.0.1',port,agent:false}, response => { response.resume(); response.once('end', () => resolve(response.statusCode)); }); request.once('error', reject); });
  f.cleanup(async () => {
    await fs.writeFile(release, 'release');
    if (front.exitCode === null && front.signalCode === null) front.kill();
    await exited;
    if (hostPort) await until(() => get(hostPort).then(() => false, () => true), Boolean, 5000);
  });
  const port = await until(() => Number(output.trim()), value => value > 0, 10000);
  const host = await until(() => fs.readFile(ready, 'utf8').then(JSON.parse, () => null), value => value?.port > 0, 10000);
  hostPort = host.port;
  assert.equal(await get(hostPort), 200);
  assert.equal(await coreInUse(f.root), true);
  if (mode === 'coordinator') {
    const owner = await portHolder(port);
    await stopPortHolder(port, owner);
  } else {
    const { recoverStaleShortcutPanel } = await import('../../../packages/control-panel/src/server.ts');
    const recovered = await recoverStaleShortcutPanel(port, { marker: 'repository', serverPath: path.join(f.root, 'front.mjs'), find: async () => front.pid, probe: async () => ({ state: await get(port).then(() => 'panel', () => 'free') }) });
    assert.equal(recovered, true);
  }
  await exited;
  await assert.rejects(get(port));
  assert.equal(await coreInUse(f.root), false);
  assert.equal(await get(hostPort), 200);
});
