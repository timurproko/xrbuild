import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {test} from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {embeddedPort} from '../src/mobile-build.mjs';

const exec = promisify(execFile);
const javaHome = process.env.XRB_TEST_JAVA_HOME || process.env.JAVA_HOME;
const executable = name => javaHome ? path.join(javaHome,'bin',process.platform==='win32'?name+'.exe':name) : name;
// javac starts a cold JVM. The whole test takes 3 to 11 s on hosted runners, but on a loaded one, while this package's
// other test files start their own JVMs alongside it, javac alone ran past 20 s. The allowance only bounds a hung compile.
const COMPILE_MS = 60000;

test('captain request: embedded server serves the app and rejects other hosts and traversal', {timeout:COMPILE_MS+30000}, async t => {
 const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
 const root=await temporaryDirectory(t,{prefix:'headset-server'}),pkg='com.xrbuild.embeddedcheck',port=embeddedPort(pkg);
 const java=path.join(root,...pkg.split('.'));await fs.mkdir(java,{recursive:true});
 const assets=path.join(root,'assets');await fs.mkdir(path.join(assets,'app'),{recursive:true});
 const kit=fileURLToPath(new URL('../../../../projects/core/ui-kit/index.html',import.meta.url));
 const index=await fs.readFile(kit);await fs.writeFile(path.join(assets,'app/index.html'),index);
 const association='[{"relation":["delegate_permission/common.handle_all_urls"]}]';await fs.writeFile(path.join(assets,'assetlinks.json'),association);
 const source=(await fs.readFile(new URL('../src/embedded/EmbeddedServer.java',import.meta.url),'utf8')).replaceAll('__PACKAGE__',pkg).replaceAll('__PORT__',String(port));
 const server=path.join(java,'EmbeddedServer.java'),main=path.join(java,'ServerCheck.java');
 await fs.writeFile(server,source);
 await fs.writeFile(main,`package ${pkg};\nimport java.nio.file.*;\nclass ServerCheck { public static void main(String[] args) throws Exception { Path root=Path.of(args[0]); EmbeddedServer.Assets assets=name -> Files.newInputStream(root.resolve(name)); EmbeddedServer.start(assets); System.out.println("ready"); System.out.flush(); while (System.in.read() == 'r') { EmbeddedServer.stop(); EmbeddedServer.start(assets); System.out.println("ready"); System.out.flush(); } EmbeddedServer.stop(); } }\n`);
 await exec(executable('javac'),['-d',root,server,main],{timeout:COMPILE_MS});
 const child=spawn(executable('java'),['-cp',root,pkg+'.ServerCheck',assets],{stdio:['pipe','pipe','pipe'],windowsHide:true});
 t.after(()=>{child.stdin.end();child.kill();});
 const lines=createInterface({input:child.stdout});
 const ready=await Promise.race([new Promise(resolve=>lines.once('line',resolve)),new Promise((_,reject)=>{child.once('error',reject);child.once('exit',code=>reject(Error(`server exited ${code}`)));})]);
 assert.equal(ready,'ready');
 const request=(requestPath,method='GET',host=`localhost:${port}`,range=undefined)=>new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,path:requestPath,method,headers:{Host:host,...(range?{Range:range}:{})}},res=>{const chunks=[];res.on('data',bytes=>chunks.push(bytes));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});req.on('error',reject);req.end();
 });
 const idle=net.createConnection({host:'127.0.0.1',port});
 await new Promise((resolve,reject)=>{idle.once('connect',resolve);idle.once('error',reject);});
 idle.write(`GET / HTTP/1.1\r\nHost: localhost:${port}\r\n`);
 const page=await Promise.race([request('/'),new Promise((_,reject)=>{const timeout=setTimeout(()=>reject(Error('idle client blocked the page')),1500);timeout.unref();})]);
 idle.destroy();assert.equal(page.status,200);assert.deepEqual(page.body,index);assert.match(page.headers['content-type'],/^text\/html/);
 const head=await request('/','HEAD');assert.equal(head.status,200);assert.equal(Number(head.headers['content-length']),index.length);assert.equal(head.body.length,0);
 const part=await request('/','GET',`localhost:${port}`,'bytes=0-7');assert.equal(part.status,206);assert.deepEqual(part.body,index.subarray(0,8));
 assert.equal((await request('/.well-known/assetlinks.json')).body.toString(),association);
 assert.equal((await request('/','GET','other.example')).status,403);
 for(const unsafe of ['/%2e%2e/assetlinks.json','/%252e%252e/assetlinks.json','/../assetlinks.json'])assert.notEqual((await request(unsafe)).status,200);
 assert.equal((await request('/','POST')).status,405);
 const restarted=new Promise(resolve=>lines.once('line',resolve));child.stdin.write('r');assert.equal(await restarted,'ready');
 assert.equal((await request('/')).status,200,'the server rebinds immediately after a served request');
});
