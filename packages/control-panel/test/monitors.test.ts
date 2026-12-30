import assert from 'node:assert/strict';
import {watch} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';
import {monitorNames,monitorTargetKey,listMonitors,readMonitorScript} from '../src/monitors.ts';

const screen={index:0,device:'\\\\.\\DISPLAY5',name:'',primary:true,width:1920,height:1080};
test('monitor labels preserve routing identities and indices while naming confirmed internal panels',()=>{
  const [monitor]=monitorNames({...screen,internal:true,name:'Hardware panel code'});
  assert.deepEqual(monitor,{...screen,internal:true,name:'Built-in display',targetKey:null});
});
test('external friendly names are kept even on a primary screen, without guessing laptop topology',()=>{
  const monitors=monitorNames([{...screen,name:'Example panel',internal:false},{...screen,index:1,device:'\\\\.\\DISPLAY2',name:'Second panel',primary:false}]);
  assert.deepEqual(monitors.map(({name,device,index})=>({name,device,index})),[{name:'Example panel',device:screen.device,index:0},{name:'Second panel',device:'\\\\.\\DISPLAY2',index:1}]);
});
test('missing, generic or technical monitor names use readable fallbacks without exposing GDI paths',()=>{
  for(const name of ['',screen.device,'\\\\.\\DISPLAY8','Generic PnP Monitor','Generic Non-PnP Monitor','Generic Monitor','Default Monitor','Monitor']){
    assert.equal(monitorNames({...screen,name})[0].name,'Primary display');
    assert.equal(monitorNames({...screen,name,index:2,primary:false})[0].name,'Display 3');
  }
  assert.equal(monitorNames({...screen,name:'  Example panel\u0000  '})[0].name,'Example panel');
});
test('a cloned GDI source is not mislabeled as one physical internal panel',()=>{
  assert.equal(monitorNames({...screen,internal:true,mirrored:true,name:'Panel'})[0].name,'Mirrored displays');
});
test('a screen is identified by its one active device path only, and the path itself is dropped',()=>{
  const path='\\\\?\\DISPLAY#ABC1234#5&1a2b3c&0&UID4352#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}';
  const [monitor]=monitorNames({...screen,name:'Panel',devicePath:path} as never);
  assert.match(monitor.targetKey!,/^[0-9a-f]{64}$/);assert.equal(monitor.targetKey,monitorTargetKey(path.toUpperCase()));
  assert.equal(JSON.stringify(monitor).includes('UID4352'),false);
  assert.notEqual(monitorTargetKey(path),monitorTargetKey(path.replace('4352','4353')));
  assert.equal(monitorNames({...screen,mirrored:true,devicePath:path} as never)[0].targetKey,null);
  // The native host computes the same value (host_tests.cpp holds the same pair).
  assert.equal(monitorTargetKey('\\\\?\\DISPLAY#XRB0001#1&2&3&UID4#{00000000}'),'f8486f64e2438a3eaf16df0f1dad802093949fb4c9fa7f066b8f125c6c5fa171');
  for(const bad of ['',undefined,null,7,'short','with space in it','x'.repeat(128)])assert.equal(monitorTargetKey(bad),null);
});
test('invalid probe rows are discarded and singleton Windows JSON remains supported',()=>{
  assert.deepEqual(monitorNames(null),[]);assert.deepEqual(monitorNames([null,{},'bad',{...screen,index:-1},{...screen,width:'1920'}]),[]);
  assert.equal(monitorNames(screen).length,1);
});
test('Windows display enumeration returns human-readable labels without changing monitor configuration', {skip:process.platform!=='win32',timeout:15000},async()=>{
  const monitors=await listMonitors();
  for(const monitor of monitors){assert.ok(monitor.name);assert.notEqual(monitor.name,monitor.device);assert.ok(Number.isInteger(monitor.index));}
});
test('a screen read past its limit ends the processes PowerShell started, so none keeps a TEMP file open', {skip:process.platform!=='win32',timeout:60000},async t=>{
  // Intent (bug fix): a slow read used to end PowerShell alone. The C# compiler Add-Type had started kept its output
  // files in TEMP open, and the CI test runner could not remove its run folder (EBUSY) after every test passed.
  // ping.exe stands in for that compiler: PowerShell starts it with its output redirected to a file in TEMP.
  const dir=await temporaryDirectory(t,{prefix:'monitors'});
  const held=path.join(dir,'held.out'),started=path.join(dir,'child.pid'),script=path.join(dir,'slow-read.ps1');
  await fs.writeFile(script,[
    `$child = Start-Process -FilePath ping.exe -ArgumentList '-n','120','127.0.0.1' -RedirectStandardOutput '${held}' -NoNewWindow -PassThru`,
    // Renamed into place, so child.pid never appears without the whole id in it.
    `Set-Content -LiteralPath '${started}.tmp' -Value $child.Id`,
    `Move-Item -LiteralPath '${started}.tmp' -Destination '${started}'`,
    'Start-Sleep -Seconds 120',
  ].join('\n'));
  let pid=0;
  onTeardown(t,()=>{ if(pid) try{process.kill(pid);}catch{/* the read has already ended it */} });
  // A cold PowerShell on a busy hosted runner has taken over 10 s to reach its script, so the read's limit is reached
  // once PowerShell has started its child, not at a fixed time; 30 s bounds that wait.
  const limit=new AbortController();
  const childStarted=new Promise<number>(resolve=>{
    const watcher=watch(dir,()=>void fs.readFile(started,'utf8').then(id=>stop(Number(id)),()=>{/* not renamed into place yet */}));
    const deadline=setTimeout(()=>stop(0),30000);
    const stop=(id:number)=>{watcher.close();clearTimeout(deadline);resolve(id);};
  });
  const read=readMonitorScript(script,limit.signal);
  pid=await childStarted;limit.abort();
  assert.deepEqual(await read,[]);
  assert.ok(pid,'PowerShell had not started its child within 30 s');
  await fs.rm(held);
  assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});
