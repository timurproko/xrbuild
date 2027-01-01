import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { once, EventEmitter } from 'node:events';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import childProcess, { type ChildProcess, type SpawnOptions } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { JobCancelled, JobRunner } from '../src/jobs.ts';
import type { UpdateFeaturePorts } from '../src/features/update/contracts.ts';
import { UpdateFeature } from '../src/features/update/service.ts';
import type { GitRunner } from '../src/update.ts';
import { Panel } from '../src/panel.ts';
import { discoverRemoteTip, remoteGit, RemoteUpdates, REMOTE_UPDATE_INTERVAL_MS, type RemoteGit } from '../src/remote-updates.ts';
import { fixture, git, snapshot } from './helpers/update-fixture.ts';
import { SUSPENDED_HOLDER } from './helpers/suspended-holder.ts';

test('passive checks discover either current default tip without fetching or touching local changes/index', async t => {
  const f=await fixture(t), signal=new AbortController().signal;
  assert.equal((await discoverRemoteTip(f.core.checkout,signal))?.available,false);
  const before=await snapshot(f.core.checkout), refs=git(f.core.checkout,'show-ref');
  await f.core.publish();
  await fs.writeFile(`${f.core.checkout}/settings.json`,'personal');
  const dirty=await snapshot(f.core.checkout);
  const result=await discoverRemoteTip(f.core.checkout,signal);
  assert.equal(result?.available,true);assert.equal(result.branch,'main');
  assert.deepEqual(await snapshot(f.core.checkout),dirty);assert.equal(git(f.core.checkout,'show-ref'),refs);assert.equal(f.core.head(),before.head);
  const service=new RemoteUpdates(f.core.checkout,f.workspace.checkout,()=>false,()=>{});
  await service.check();assert.equal(service.status.available,true);assert.equal(service.status.workspace?.available,false);
  await f.workspace.publish();await service.check(true);assert.equal(service.status.workspace?.available,true);
  // The remote changes its default branch independently of stale upstream configuration.
  git(f.workspace.publisher,'checkout','-qb','next');await f.workspace.publish('other.txt','next\n');
  git(f.workspace.publisher,'push','-q','origin','HEAD:next');git(f.workspace.remote,'symbolic-ref','HEAD','refs/heads/next');
  assert.equal((await discoverRemoteTip(f.workspace.checkout,signal))?.branch,'next');
  await service.close();
});

test('local-ahead, dirty and nested non-repositories do not invent remote updates', async t => {
  const f=await fixture(t),signal=new AbortController().signal;
  await fs.writeFile(`${f.core.checkout}/shared.txt`,'local\n');git(f.core.checkout,'add','.');git(f.core.checkout,'commit','-qm','local');
  assert.equal((await discoverRemoteTip(f.core.checkout,signal))?.available,false);
  await fs.mkdir(`${f.core.checkout}/nested`);assert.equal(await discoverRemoteTip(`${f.core.checkout}/nested`,signal),null);
});

test('five-minute caching, identical-root deduplication and silent offline checks retain honest timestamps', async t => {
  const f=await fixture(t);assert.equal(REMOTE_UPDATE_INTERVAL_MS,300000);
  let calls=0,busy=true;
  const service=new RemoteUpdates(f.core.checkout,f.core.checkout,()=>busy,()=>{});
  service.git=async(...args)=>{calls++;return remoteGit(...args);};
  await service.check();assert.equal(calls,0);
  busy=false;await service.check();const count=calls;
  assert.equal(service.status.core,service.status.workspace);assert.equal(count,3);
  await service.check();assert.equal(calls,count);
  const checked=service.status.core?.checkedMs;
  service.git=async()=>({code:1,output:'offline'});await service.check(true);
  assert.equal(service.status.core?.checkedMs,checked);
  await service.close();
});

test('job and idle notifications cannot activate discovery before server startup or after shutdown', async t => {
  const f=await fixture(t);
  const panel=new Panel(f.core.checkout,f.workspace.checkout,{send(){}} as ConstructorParameters<typeof Panel>[2]);
  let calls=0;
  panel.remoteUpdates.git=async()=>{calls++;return {code:1,output:''};};
  try {
    for(const kind of ['web-build','update'] as const) {
      const job=panel.jobs.start(kind,null,'fixture work',async()=>{});
      assert.equal(job.state,'running');await panel.jobs.wait(job);
    }
    panel.runner.emit('state',{phase:'idle'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,0,'bare Panel use must not acquire a background Git process or admission barrier');
    panel.remoteUpdates.start();await panel.remoteUpdates.check();
    assert.ok(calls>0,'server startup still checks immediately');
    const initial=calls;
    const update=panel.jobs.start('update',null,'fixture update',async()=>{});
    await panel.jobs.wait(update);await panel.remoteUpdates.check();
    assert.ok(calls>initial,'an active server still rechecks after Update');
    await panel.remoteUpdates.close();const stopped=calls;
    const later=panel.jobs.start('update',null,'after shutdown',async()=>{});
    await panel.jobs.wait(later);panel.runner.emit('state',{phase:'idle'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,stopped,'shutdown cannot be undone by completion/idle notifications');
  } finally {await panel.dispose();}
});

test('job reservation cancels and drains a passive query before any queued job body starts', async () => {
  const jobs=new JobRunner();let started!:()=>void,release!:()=>void,aborted=false,ran=false;
  const entered=new Promise<void>(resolve=>started=resolve);
  const service=new RemoteUpdates('core','workspace',()=>jobs.active().length>0,()=>{});
  service.git=async(_args,_cwd,signal)=>{started();await new Promise<void>(resolve=>{release=resolve;signal.addEventListener('abort',()=>{aborted=true;},{once:true});});return {code:1,output:''};};
  jobs.beforeStart=()=>service.pause();
  const check=service.check();await entered;
  const job=jobs.start('web-build',null,'build',async()=>{ran=true;});
  assert.equal(aborted,true);assert.equal(job.state,'queued');assert.equal(ran,false);
  // Even a forced timer check does not start while a job is reserved.
  await service.check(true);assert.equal(ran,false);
  release();await check;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ran,true);assert.equal(job.state,'done');await service.close();
});

// OpenSpec (control-panel): Passive remote updates share maintenance indicators, "Background job active". The list an
// offer waits for (the owner's ask: Update shows only once it is read) is a background query too.
test('job reservation stops the list read an offer waits for, and the job body starts after its Git has ended', async t => {
  const f=await fixture(t);
  await f.core.publish('shared.txt','two\n','feat: core change (#5)');
  const jobs=new JobRunner();let entered!:()=>void,fetchEnded=false;
  const reading=new Promise<void>(resolve=>entered=resolve);
  // The list's fetch hangs as a slow network does, and ends a moment after its stop, as a killed process does.
  const git:GitRunner=async(args,cwd,opts)=>{
    if(args[0]!=='fetch')return f.runner(args,cwd,opts);
    entered();
    await new Promise<void>(resolve=>opts?.signal?.addEventListener('abort',()=>resolve(),{once:true}));
    await new Promise(resolve=>setTimeout(resolve,50));
    fetchEnded=true;throw new JobCancelled();
  };
  const service=new RemoteUpdates(f.core.checkout,f.workspace.checkout,()=>jobs.active().length>0,()=>{});
  const feature=new UpdateFeature({repo:f.core.checkout,workspace:f.workspace.checkout,deps:()=>({git}),jobs,restartPending:()=>false,
    remoteStatus:()=>service.status} as unknown as UpdateFeaturePorts);
  service.prepare=(status,signal)=>feature.prepareOffer(status,signal);
  jobs.beforeStart=()=>service.pause();
  const check=service.check();await reading;
  let fetchEndedFirst=false;
  const job=jobs.start('web-build',null,'build',async()=>{fetchEndedFirst=fetchEnded;});
  assert.equal(job.state,'queued');
  await check;await jobs.wait(job);
  assert.equal(fetchEndedFirst,true,'the job body ran only after the stopped fetch had ended');
  assert.equal(service.status.available,false,'no offer is published without its list');
  await service.close();
});

// OpenSpec (control-panel): Passive remote updates share maintenance indicators, "Start immediately after successful Update".
// The owner's ask: Update shows only with its list read, so a click on it never shows the checking step. A checkout the
// Update did not prove kept a list read before the Update.
test('an Update that moved a checkout withholds the offer it did not prove until a check reads its list again; one that moved nothing keeps it', async t => {
  const f=await fixture(t);
  const coreTip=await f.core.publish('shared.txt','two\n','feat: core change (#5)');
  const workspaceTip=await f.workspace.publish('shared.txt','two\n','chore: workspace change (#139)');
  const listed:Array<string|undefined>=[];
  const service=new RemoteUpdates(f.core.checkout,f.workspace.checkout,()=>false,()=>{});
  service.prepare=async status=>{listed.push(status.workspace?.tip);return true;};
  await service.check();
  assert.deepEqual([service.status.core?.available,service.status.workspace?.available],[true,true]);
  // An Update that failed before it moved either checkout leaves the list it opened true: the offers stay.
  service.recordApplied({},false);
  assert.deepEqual([service.status.core?.available,service.status.workspace?.available],[true,true],'an Update that moved nothing keeps the offers');
  // The Update moved and proved Core and failed before it proved Workspace.
  service.recordApplied({core:{available:false,branch:'main',tip:coreTip,checkedMs:Date.now()}},true);
  assert.deepEqual([service.status.available,service.status.workspace?.tip,service.status.workspace?.available],[false,workspaceTip,false],
    'no offer whose list was read before the Update');
  await service.check(true);
  assert.deepEqual([service.status.workspace?.available,listed],[true,[workspaceTip,workspaceTip]],'offered again once its list is read anew');
  await service.close();
});

test('timeout and explicit cancellation stop the Git network-helper tree silently', async t => {
  const f=await fixture(t),server=http.createServer();
  server.on('request',()=>{});server.listen(0,'127.0.0.1');await once(server,'listening');
  const port=(server.address() as {port:number}).port;
  git(f.core.checkout,'remote','set-url','origin',`http://127.0.0.1:${port}/stall`);
  try {
    const result=await remoteGit(['ls-remote','origin','HEAD'],f.core.checkout,new AbortController().signal,150);
    assert.notEqual(result.code,0);
    const controller=new AbortController();
    const work=remoteGit(['ls-remote','origin','HEAD'],f.core.checkout,controller.signal);
    setTimeout(()=>controller.abort(),150);assert.notEqual((await work).code,0);
  } finally {server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

// The cancel's answer must not wait for the leftover sweep (a Windows process search), so the sweep stand-in answers
// only after the drain limit has been checked.
for(const mode of ['live','exited','error'] as const) test(`cancelled Git drains after exit even when inherited pipes never close (${mode})`, {timeout:10000}, async t=>{
  const alreadyExited=mode==='exited';
  // In error mode a kill does not confirm termination; only the exit the test sends does.
  const child=Object.assign(new EventEmitter(),{pid:2147483000,stdout:new PassThrough(),stderr:new PassThrough(),kill(){if(mode!=='error')child.emit('exit',1);return true;}});
  const killer=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()});let treeKills=0,settled=false;
  // What taskkill /T says as it ends Git and the helper Git started.
  const helper=2147483004;
  const taskkillEnds=async()=>{
    killer.stdout.write(`SUCCESS: The process with PID ${helper} (child process of PID ${child.pid}) has been terminated.\r\n`
      +`SUCCESS: The process with PID ${child.pid} (child process of PID ${process.pid}) has been terminated.\r\n`);
    await new Promise(resolve=>setImmediate(resolve));killer.emit('close',0);
  };
  const sweeps:string[]=[];let answerSweep=()=>{};
  t.mock.method(childProcess,'spawn',((command:string)=>{
    if(command==='git')return child;
    assert.equal(command,'taskkill');treeKills++;return killer;
  }) as typeof childProcess.spawn);
  t.mock.method(childProcess,'execFile',((command:string,args:string[],_options:unknown,callback:(error:Error|null,stdout:string)=>void)=>{
    assert.equal(command,'powershell.exe');sweeps.push(args.at(-1)!);answerSweep=()=>callback(null,'');return new EventEmitter();
  }) as unknown as typeof childProcess.execFile);
  if(process.platform!=='win32')t.mock.method(process,'kill',((pid:number)=>{assert.equal(pid,-child.pid);if(mode!=='error')child.kill();return true;}) as typeof process.kill);
  syncBuiltinESMExports();
  t.after(()=>{answerSweep();t.mock.restoreAll();syncBuiltinESMExports();child.stdout.destroy();child.stderr.destroy();});
  const controller=new AbortController(),work=remoteGit(['ls-remote','origin','HEAD'],'.',controller.signal);
  void work.then(()=>{settled=true;});
  if(alreadyExited)child.emit('exit',0);
  controller.abort();
  if(mode==='error'){
    child.emit('error',new Error('termination not yet confirmed'));
    if(process.platform==='win32')await taskkillEnds();
    // A drain takes one turn of its own before it settles, so one that settles too early has done so within two turns.
    for(let turn=0;turn<2;turn++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(settled,false,'an error is not proof that a started process has exited');
    child.emit('exit',1);
  }else if(!alreadyExited){
    child.emit('exit',1);
    if(process.platform==='win32'){
      await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false,'admission must wait for tree cleanup');
      await taskkillEnds();
    }
  }
  let timeout:ReturnType<typeof setTimeout>;
  const limit=new Promise<never>((_resolve,reject)=>{timeout=setTimeout(()=>reject(new Error('Git cancellation waited for inherited pipe EOF')),1000);});
  t.after(()=>clearTimeout(timeout));
  const result=await Promise.race([work,limit]);
  assert.notEqual(result.code,0);assert.equal(child.stdout.destroyed,true);assert.equal(child.stderr.destroyed,true);
  assert.equal(treeKills,process.platform==='win32'&&!alreadyExited?1:0,'never signal an exited/reusable PID');
  assert.equal(sweeps.length,process.platform==='win32'?1:0,'held pipes start one Windows sweep, which the answer did not wait for');
  if(sweeps.length){
    assert.ok(sweeps[0]!.includes(String(child.pid)),'the sweep is asked about Git itself');
    if(!alreadyExited)assert.ok(sweeps[0]!.includes(String(helper)),'the sweep is asked about each process taskkill ended');
  }
});

const alive=(pid:number)=>{try{process.kill(pid,0);return true;}catch{return false;}};

// Source: cancelled remote Update checks were left out of the leftover sweep, as their answer never waited for held pipes.
// The stand-in Git leaves a suspended process holding its output and exits, which Windows shows as a Git ended while
// starting a helper shows.
test('a cancelled remote check ends what its Git left suspended holding the output once the check has ended, and closing waits for it', {skip:process.platform!=='win32',timeout:60_000}, async t=>{
  const root=await temporaryDirectory(t,{prefix:'remote-suspended-holder'});
  const holder=path.join(root,'holder.ps1');await fs.writeFile(holder,SUSPENDED_HOLDER);
  const spawn=childProcess.spawn;let said='';
  let gitExited:Promise<unknown>|undefined;
  t.mock.method(childProcess,'spawn',((command:string,args:string[],options:SpawnOptions)=>{
    if(command!=='git')return spawn(command,args,options);
    const stand:ChildProcess=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',holder],options);
    stand.stdout!.on('data',chunk=>{said+=String(chunk);});
    gitExited=once(stand,'exit');
    return stand;
  }) as typeof childProcess.spawn);
  syncBuiltinESMExports();
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();});
  const warned=t.mock.method(console,'warn',()=>{});
  const ended=(held:number)=>warned.mock.calls.map(call=>String(call.arguments[0])).filter(line=>line.startsWith('Ended')&&line.includes(`cmd.exe ${held}`));
  const service=new RemoteUpdates(root,root,()=>false,()=>{});
  // The default 8 s limit could end the stand-in while it still compiles its helper on a loaded runner.
  service.git=(args,cwd,signal)=>remoteGit(args,cwd,signal,50_000);
  const checking=service.check();
  while(!gitExited)await new Promise(resolve=>setTimeout(resolve,25));
  await gitExited;
  // The pipe can still hold what the stand-in said before it exited.
  const saidBy=Date.now()+15_000;
  while(!/HOLDER \d+/.test(said)&&Date.now()<saidBy)await new Promise(resolve=>setTimeout(resolve,25));
  const held=Number(/HOLDER (\d+)/.exec(said)?.[1]);
  assert.ok(held,`the stand-in Git said: ${said}`);
  t.after(()=>{if(alive(held))process.kill(held);});
  const closing=service.close();
  await checking;
  assert.deepEqual(ended(held),[],'the check ended without waiting for the sweep');
  assert.ok(alive(held),'the held process runs until the sweep');
  await closing;
  assert.equal(ended(held).length,1,'closing waited for the sweep that ended the held process');
  const end=Date.now()+15_000;
  while(alive(held)&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(alive(held),false,'the held process has exited');
});
