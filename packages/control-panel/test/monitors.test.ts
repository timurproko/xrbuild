import assert from 'node:assert/strict';
import {test} from 'node:test';
import {monitorNames,monitorTargetKey,listMonitors} from '../src/monitors.ts';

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
  assert.equal(monitorTargetKey('\\\\?\\DISPLAY#XRB0001#1&2&3&UID4#{00000000}'),'ffc972c43331ccf5a801783d24ed85aacc56639a2a937fb36edfc3e3884e97a3');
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
