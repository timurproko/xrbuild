import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {EventEmitter} from 'node:events';
import {execFile} from 'node:child_process';
import {windowsListenerQuery} from '../windows-listeners.mjs';
import {portHolder} from '../runtime.mjs';

const windows = {skip:process.platform !== 'win32'};
test('native listener query bounds input and avoids compiler and network-management cold startup',()=>{
  for(const port of [0,65536,-1,1.5,NaN,'123; Stop-Process']) assert.throws(()=>windowsListenerQuery(port),/Invalid panel port/);
  const script=windowsListenerQuery(12345);
  assert.match(script,/DefinePInvokeMethod\('GetExtendedTcpTable', 'iphlpapi\.dll'/);assert.match(script,/\$panelPort = 12345;/);
  assert.match(script,/\[UInt32\]\.MakeByRefType\(\)/,'native in/out table length is passed by reference');
  assert.match(script,/\$stride = if \(\$family -eq 2\) \{ 24 \} else \{ 56 \}/,'both IPv4 and IPv6 owner-row layouts');
  assert.doesNotMatch(script,/Add-Type|csc\.exe|Get-NetTCPConnection|Get-CimInstance|New-Object|Stop-Process|Start-Process|Invoke-Expression/);
});
// Stands in for execFile: it answers later, and kill() reports the shell the way execFile reports a killed one.
function shell(done, stdout = '') {
  const child = Object.assign(new EventEmitter(), {stderr:new EventEmitter(), written:'', killed:false,
    kill() { child.killed = true; done(Object.assign(Error('killed'), {killed:true, signal:'SIGTERM'}), stdout, child.written); }});
  return child;
}
test('lookup gives PowerShell 30 s to start and its query 10 s, then fails closed without retrying',windows,async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const name='other télémetry.exe', started='2000-01-01T00:00:00.0000000Z';
  const encodedName=Buffer.from(name).toString('base64'), reply=`${process.pid}|${encodedName}|${started}`;
  const shells=[];
  const query=(command,args,options,done)=>{
    assert.equal(command,'powershell.exe');
    assert.match(args.at(-1),/GetExtendedTcpTable/);assert.doesNotMatch(args.at(-1),/Add-Type|Get-NetTCPConnection|New-Object|ConvertTo-Json|Stop-Process/);
    shells.push(shell(done,reply));return shells.at(-1);
  };
  const refusal=async probe=>{
    const error=await probe.then(()=>assert.fail('an unverified identity was accepted'),error=>error);
    assert.match(error.message,/Cannot identify.*No process was stopped/);return error.cause.message;
  };
  const cold=refusal(portHolder(12345,query));
  t.mock.timers.tick(29999);assert.equal(shells[0].killed,false);
  t.mock.timers.tick(1);assert.equal(shells[0].killed,true);
  assert.equal(await cold,'Windows ownership probe: deadline expired before script entry was reported');
  const stalled=refusal(portHolder(12345,query));
  t.mock.timers.tick(25000);
  shells[1].written='XRBuild ownership script entered\r\n';shells[1].stderr.emit('data',shells[1].written);
  t.mock.timers.tick(9999);assert.equal(shells[1].killed,false);
  t.mock.timers.tick(1);assert.equal(shells[1].killed,true);
  assert.equal(await stalled,'Windows ownership probe: deadline expired during the query');
  assert.equal(shells.length,2,'no retry or unverified identity is accepted');
  const fromOutput=stdout=>portHolder(12345,(_command,_args,_options,done)=>{setImmediate(done,null,stdout);return shell(done);});
  assert.deepEqual(await fromOutput(`${reply}\r\n`),{pid:process.pid,name,started});
  for(const stdout of ['', '{}', `-1|${encodedName}|${started}`, `123|${encodedName}|1`, `123|???|${started}`, `123|/w==|${started}`, `${reply}\n${reply}`]) {
    assert.equal(await fromOutput(stdout),null,stdout);
  }
});
test('a PowerShell that starts as slowly as a busy hosted runner still identifies the holder',windows,async()=>{
  const server=http.createServer((_req,res)=>res.end('fixture'));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try {
    // A hosted runner's first PowerShell has taken over 10 s to reach its script.
    const slowStart=(command,args,options,done)=>execFile(command,[...args.slice(0,-1),`[Threading.Thread]::Sleep(10500); ${args.at(-1)}`],options,done);
    assert.equal((await portHolder(server.address().port,slowStart))?.pid,process.pid);
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('native listener query does not adopt unrelated loopback bindings',windows,async()=>{
  for(const host of ['127.0.0.2','::1']) {
    const server=http.createServer((_req,res)=>res.end('fixture'));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,host,resolve);});
    try { assert.equal(await portHolder(server.address().port),null,host); }
    finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  }
});
test('native listener snapshots identify loopback and wildcard IPv4/IPv6 owners',windows,async()=>{
  for(const host of ['127.0.0.1','0.0.0.0','::']) {
    const server=http.createServer((_req,res)=>res.end('fixture'));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,host,resolve);});
    try {
      const owner=await portHolder(server.address().port);
      assert.equal(owner?.pid,process.pid,host);assert.match(owner.name,/node/i);assert.ok(Number.isFinite(Date.parse(owner.started)));
    } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  }
});
