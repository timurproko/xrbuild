import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fixture, until } from './fixture.mjs';
import { coreInUse, portHolder, stopPortHolder } from '../runtime.mjs';

for (const mode of ['coordinator', 'shortcut']) test(`warm handoff ${mode} forced recovery stops the front and worker`, { skip: process.platform !== 'win32', timeout: 30000 }, async t => {
  const f = fixture(t), ready = path.join(f.root, 'worker-port');
  const worker = 'packages/control-panel/src/panel-worker.ts';
  f.put(worker, `import http from 'node:http';import fs from 'node:fs';const s=http.createServer((req,res)=>{res.end('worker');if(req.url==='/quit')s.close()});s.listen(0,'127.0.0.1',()=>fs.writeFileSync(${JSON.stringify(ready)},String(s.address().port)));`);
  f.put('front.mjs', `import http from 'node:http';import {spawn} from 'node:child_process';spawn(process.execPath,[${JSON.stringify(path.join(f.root, worker))}],{stdio:'ignore',windowsHide:true,detached:true}).unref();const s=http.createServer((_,r)=>r.end('front'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port));`);
  const front = spawn(process.execPath, [path.join(f.root, 'front.mjs'), '--shortcut-launch=repository'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, detached: true });
  let output = ''; front.stdout.on('data', value => { output += value; });
  const exited = new Promise(resolve => front.once('exit', resolve));
  let workerPort = 0;
  const get = (port, pathname = '/') => new Promise((resolve, reject) => { const request = http.get({host:'127.0.0.1',port,path:pathname,agent:false}, response => { response.resume(); response.once('end', () => resolve(response.statusCode)); }); request.once('error', reject); });
  f.cleanup(async () => {
    if (workerPort) {
      await get(workerPort, '/quit').catch(() => {});
      await until(() => get(workerPort).then(() => false, () => true), Boolean, 5000);
    }
    if (front.exitCode === null && front.signalCode === null) front.kill();
    await exited;
  });
  const port = await until(() => Number(output.trim()), value => value > 0, 10000);
  workerPort = await until(() => fs.readFile(ready, 'utf8').then(Number, () => 0), value => value > 0, 10000);
  assert.equal(await get(workerPort), 200);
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
  await assert.rejects(get(workerPort));
  assert.equal(await coreInUse(f.root), false);
});
