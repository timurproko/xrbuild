import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { contentSource, launchQuery, startMode } from '../src/content-source.mjs';
import { serviceStubs } from './service-stubs.mjs';
const exec=promisify(execFile);
test('content and mode descriptors are independent and reject unsafe online routes',()=>{
 for(const mode of ['immersive','framed']) {
  assert.deepEqual(contentSource(true),{kind:'bundled'});
  assert.equal(contentSource(false,'https://example.test/apps/demo/').url,'https://example.test/apps/demo/');
  assert.equal(launchQuery(mode,true),`?app-xr=${mode==='immersive'?'enter':'framed'}&app-local=1`);
 }
 assert.equal(startMode(undefined),'immersive');assert.throws(()=>startMode('flat'),/start mode/);
 for(const url of [undefined,'http://example.test/','https://user:pass@example.test/','https://example.test/?x=1'])assert.throws(()=>contentSource(false,url));
});
test('generated Java server serves exact inventoried bytes and stops its socket',{skip:!process.env.XRB_TEST_JDK},async t=>{
 const root=await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT??path.resolve('.artifacts'),'content-jvm-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.copyFile(new URL('../templates/LocalContent.java',import.meta.url),path.join(root,'LocalContent.java'));
 await fs.copyFile(new URL('./LocalContentCheck.java',import.meta.url),path.join(root,'LocalContentCheck.java'));
 const bin=path.join(process.env.XRB_TEST_JDK,'bin'),suffix=process.platform==='win32'?'.exe':'';
 await exec(path.join(bin,'javac'+suffix),['-d',root,path.join(root,'LocalContent.java'),path.join(root,'LocalContentCheck.java')]);
 const result=await exec(path.join(bin,'java'+suffix),['-cp',root,'app.template.LocalContentCheck']);assert.match(result.stdout,/transport checks passed/);
 const sources=[path.join(root,'LocalContent.java')];
 for(const [name,source] of Object.entries(serviceStubs)) {const file=path.join(root,name);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,source);sources.push(file);}
 for(const name of ['LocalService.java','LocalServiceCheck.java']) {const file=path.join(root,name);await fs.copyFile(new URL((name==='LocalService.java'?'../templates/':'./')+name,import.meta.url),file);sources.push(file);}
 await exec(path.join(bin,'javac'+suffix),['-d',root,...sources]);
 const lifecycle=await exec(path.join(bin,'java'+suffix),['-cp',root,'app.template.LocalServiceCheck']);assert.match(lifecycle.stdout,/lifecycle checks passed/);
});
