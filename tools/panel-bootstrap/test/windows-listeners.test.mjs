import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {windowsListenerQuery} from '../windows-listeners.mjs';
import {portHolder} from '../runtime.mjs';

const windows = {skip:process.platform !== 'win32'};
test('native listener query bounds input and avoids compiler and network-management cold startup',()=>{
  for(const port of [0,65536,-1,1.5,NaN,'123; Stop-Process']) assert.throws(()=>windowsListenerQuery(port),/Invalid panel port/);
  const script=windowsListenerQuery(12345);
  assert.match(script,/DefinePInvokeMethod\('GetExtendedTcpTable', 'iphlpapi\.dll'/);assert.match(script,/\$panelPort = 12345;/);
  assert.match(script,/\[UInt32\]\.MakeByRefType\(\)/,'native in/out table length is passed by reference');
  assert.match(script,/\$stride = if \(\$family -eq 2\) \{ 24 \} else \{ 56 \}/,'both IPv4 and IPv6 owner-row layouts');
  assert.doesNotMatch(script,/Add-Type|csc\.exe|Get-NetTCPConnection|Get-CimInstance|Stop-Process|Start-Process|Invoke-Expression/);
});
test('lookup timeout and malformed identities fail closed without relaxing the deadline',windows,async()=>{
  let calls=0;
  const query=(command,args,options,done)=>{
    calls++;assert.equal(command,'powershell.exe');assert.equal(options.timeout,10000);
    assert.match(args.at(-1),/GetExtendedTcpTable/);assert.doesNotMatch(args.at(-1),/Add-Type|Get-NetTCPConnection|Stop-Process/);
    const error=Object.assign(Error('simulated OS lookup timeout'),{killed:true,signal:'SIGTERM'});
    done(error,JSON.stringify({pid:process.pid,name:'node.exe',started:'2000-01-01T00:00:00Z'}));
  };
  await assert.rejects(portHolder(12345,query),/Cannot identify.*No process was stopped/);
  assert.equal(calls,1,'no retry or unverified identity is accepted');
  for(const stdout of ['', '{}', JSON.stringify({pid:-1,name:'node.exe',started:'stamp'}), JSON.stringify({pid:123,name:'node.exe',started:1})]) {
    assert.equal(await portHolder(12345,(_command,_args,_options,done)=>done(null,stdout)),null);
  }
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
