import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createEmbeddedProject} from '../src/embedded-webview.mjs';
import {buildApk} from '../src/mobile-build.mjs';
import {apkFixture} from './zip-fixture.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('offline embedded template precedes synthetic compilation/signing and serves only local app assets',async t=>{
 const scratch=process.env.XRB_TEST_ROOT??path.join(process.cwd(),'.artifacts');await fs.mkdir(scratch,{recursive:true});
 const root=await fs.mkdtemp(path.join(scratch,'webview-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const built={root:path.join(root,'built'),files:{'app/index.html':hash('offline app')}},source={root:path.join(root,'source'),files:{'main.js':hash('source')}};
 for(const [tree,name,bytes] of [[built,'app/index.html','offline app'],[source,'main.js','source']]){await fs.mkdir(path.dirname(path.join(tree.root,name)),{recursive:true});await fs.writeFile(path.join(tree.root,name),bytes);}
 let compiled=false,signed=false;
 const library={JdkHelper:class{},AndroidSdkTools:{async create(){return{checkBuildTools:async()=>true,zipalign:async(from,to)=>fs.copyFile(from.slice(1,-1),to.slice(1,-1)),apksigner:async(key,password,alias,_again,aligned,file)=>{
  assert.equal(compiled,true);assert.equal(key,'existing.keystore');assert.equal(password,'secret');assert.equal(alias,'existing');signed=true;await fs.copyFile(aligned,file);
 }};}},TwaGenerator:class{async createTwaProject(){assert.fail('embedded path must not use a TWA');}}};
 const o={embed:true,projectDir:path.join(root,'mobile'),packageId:'com.example.offline',title:'Offline & <test>',version:'1.2.3',versionCode:10203,assets:{built,source},keystore:'existing.keystore',password:'secret',alias:'existing',log(){}};
 const result=await buildApk(o,{library,jdkPath:root,sdkPath:root,gradleCommand:'reviewed'},async(command,dir,env)=>{
  assert.equal(command,'reviewed');assert.equal(env.ANDROID_AAPT_IGNORE,'!.');
  const java=await fs.readFile(path.join(dir,'app/src/main/java/com/example/offline/MainActivity.java'),'utf8');
  assert.match(java,/WebViewAssetLoader/);assert.match(java,/https:\/\/appassets.androidplatform.net\/app\/index.html\?app-xr=enter/);
  assert.match(java,/setAllowFileAccess\(false\)/);assert.match(java,/MIXED_CONTENT_NEVER_ALLOW/);assert.doesNotMatch(java,/addJavascriptInterface|SslError|proceed\(/);
  assert.match(await fs.readFile(path.join(dir,'app/build.gradle'),'utf8'),/androidx.webkit:webkit:1.14.0/);
  assert.match(await fs.readFile(path.join(dir,'app/src/main/res/values/strings.xml'),'utf8'),/Offline &amp; &lt;test&gt;/);
  assert.equal(await fs.readFile(path.join(dir,'app/src/main/assets/app/index.html'),'utf8'),'offline app');
  await assert.rejects(fs.access(path.join(dir,'twa-manifest.json')));
  const unsigned=path.join(dir,'app/build/outputs/apk/release/app-release-unsigned.apk');await fs.mkdir(path.dirname(unsigned),{recursive:true});await fs.writeFile(unsigned,await apkFixture(o.assets));compiled=true;
 },async o=>(await library.AndroidSdkTools.create()).apksigner(o.keystore,o.password,o.alias,o.password,o.aligned,o.signed));
 assert.equal(signed,true);assert.ok((await fs.stat(result)).size>0);
 await assert.rejects(createEmbeddedProject(path.join(root,'bad'),{...o,packageId:"x.y'; escape"}),/Invalid/);
});
