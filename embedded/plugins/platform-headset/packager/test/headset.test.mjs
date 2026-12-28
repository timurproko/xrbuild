import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createPackager,launcherRoute,serveIcon} from '../src/packager.mjs';
import {metaHelper,verifiedMetaHelper} from '../src/meta-helper.mjs';
import {contextPaths,read} from '../src/ownership.mjs';
import {signingStep} from '../src/signing.mjs';
import {identityErrors,versionCode} from '../src/identity.mjs';
import {buildApk,twaManifestData,embedAssets} from '../src/mobile-build.mjs';
import {toolchainDescriptor} from '../src/toolchain.mjs';
import {verifyApkAssets} from '../src/apk-assets.mjs';
import {apkFixture,unzipFixture} from './zip-fixture.mjs';
import {META_HELPER} from '../src/meta-helper.mjs';
import {writeGeneratedProject,writeHelper} from './generated-project.mjs';
const STUB_HELPER={file:path.resolve('meta-helper-stub.aar'),sha256:'0'.repeat(64)};
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const hash=b=>createHash('sha256').update(b).digest('hex');
async function fixture(t){
 const root=await temporaryDirectory(t,{prefix:'headset'});
 const core=path.join(root,'core'),workspace=path.join(root,'user'),sourceRoot=path.join(core,'embedded/plugins/platform-headset'),config=path.join(workspace,'config/plugins/platform-headset');
 await fs.mkdir(sourceRoot,{recursive:true});await fs.mkdir(config,{recursive:true});
 const context={core,workspace,plugin:{id:'platform-headset',origin:'bundled',sourceRoot},config:{file:path.join(config,'config.json'),values:{toolchainConfigured:false,toolchainFile:'toolchain.json'}}};
 await fs.writeFile(context.config.file,JSON.stringify({unknown:'preserve',...context.config.values}));
 const write=async(file,bytes)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);return file;};
 await write(path.join(config,'installed.json'),JSON.stringify({metaHelper:{version:META_HELPER.version,path:path.join(config,'tools/meta-helper')}}));await write(path.join(config,'tools/meta-helper',`androidbrowserhelper-${META_HELPER.version}.aar`),'fixture');
 const keyDir=path.join(config,'signing/com.example.app'),secret=Buffer.from(JSON.stringify({alias:'mobile',password:'private-test-password'})),key=Buffer.from('synthetic-key-not-real');
 await write(path.join(keyDir,'secret.json'),secret);await write(path.join(keyDir,'android.keystore'),key);
 const app=path.join(workspace,'input'),out=path.join(workspace,'packages'),icon=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(icon);await write(path.join(app,'index.html'),'<title>test</title>');const iconFile=await write(path.join(workspace,'icon.png'),icon);
 const source=path.join(workspace,'source');await write(path.join(source,'src/main.js'),'export const value=42;');
 const tree=async root=>{const files={};for(const name of await fs.readdir(root,{recursive:true})){if((await fs.stat(path.join(root,name))).isFile())files[name.split(path.sep).join('/')]=hash(await fs.readFile(path.join(root,name)));}return{root,files,fingerprint:'fixture'};};
 const built=path.join(workspace,'built');await write(path.join(built,'app/index.html'),'<title>test</title>');await write(path.join(built,'app-icon.png'),icon);
 const options={built:await tree(built),source:await tree(source),out,project:{identity:{id:'com.example.app',title:'Test',version:'0.1.0'},launchUrl:'https://example.test/apps/test/'},log(){}};
 const fake=async o=>{await fs.mkdir(o.projectDir);const file=path.join(o.projectDir,'signed.apk');await fs.writeFile(file,await apkFixture(o.assets));return file;};
 return{root,core,workspace,context,config,keyDir,key,secret,write,options,iconFile,fake};
}
// Unit tests invoke the prepared operation directly; core integration tests exercise its access broker.
async function build(p,o){const definitions=await p.prepare(o);return p.build({...o,tools:Object.fromEntries(Object.entries(definitions).map(([key,value])=>[key,()=>value.run()]))});}

test('every package opens the canonical published route with source but no executable app assets',async t=>{
 const f=await fixture(t);const seen=[];
 const p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:async o=>{
  seen.push(o);
  assert.equal(o.host,'example.test');assert.equal(o.scopePath,'/apps/test/');assert.equal(Object.hasOwn(o.assets,'built'),false);
  assert.ok(o.assets.source.files['src/main.js'],'the verified source archive stays in the APK');
  assert.equal(Object.hasOwn(o,'embed'),false,'the generator receives no Embedded choice');
  return f.fake(o);
 }});
 assert.equal(p.content,'published','Headset declares its fixed published-only content policy');
 await build(p,f.options);
 // An old target input still carrying an Embedded choice, enabled or not, changes nothing: the published route is used.
 await build(p,{...f.options,project:{...f.options.project,embed:true,identity:{...f.options.project.identity,version:'0.1.1'}}});
 await build(p,{...f.options,project:{...f.options.project,embed:false,identity:{...f.options.project.identity,version:'0.1.2'}}});
 assert.equal(seen.length,3);
 for(const launchUrl of [undefined,'http://example.test/apps/test/','https://example.test/apps/test/?x=1'])
  await assert.rejects(build(p,{...f.options,project:{...f.options.project,launchUrl,identity:{...f.options.project.identity,version:'0.2.0'}}}),/Publish|clean HTTPS route/);
 assert.equal(seen.length,3,'no build without a clean published HTTPS route');
});

// A reviewed synthetic inventory makes all tool rows ready without loading or running native tools.
async function configuredTools(f){
 const module=Buffer.from('export default {};'),notice=Buffer.from('Synthetic test notice');
 await f.write(path.join(f.config,'toolchain/index.mjs'),module);await f.write(path.join(f.config,'toolchain/LICENSE'),notice);
 const gradle=await f.write(path.join(f.root,'gradle'),'synthetic-tool-not-executable');
 await f.write(path.join(f.config,'toolchain.json'),JSON.stringify({version:1,reviewed:true,source:{url:'https://example.test/source.tgz',version:'1.0.0',sha256:'a'.repeat(64),license:'Test-only',notice:'LICENSE'},module:'index.mjs',files:[{path:'index.mjs',sha256:hash(module)},{path:'LICENSE',sha256:hash(notice)}],jdkPath:f.root,sdkPath:f.root,gradleCommand:gradle,manifestOptions:{}}));
 f.context.config.values.toolchainConfigured=true;
 for(const name of ['adb.exe','adb'])await f.write(path.join(f.config,'tools/platform-tools-test',name),'');await f.write(path.join(f.config,'installed.json'),JSON.stringify({platformTools:{version:'test',path:path.join(f.config,'tools/platform-tools-test')},metaHelper:{version:META_HELPER.version,path:path.join(f.config,'tools/meta-helper')}}));await f.write(path.join(f.config,'tools/meta-helper',`androidbrowserhelper-${META_HELPER.version}.aar`),'fixture');
}
for(const missing of ['signing folder','package folder','android.keystore','secret.json'])test(`app signing preflight classifies missing ${missing} without mutation or replacing identity`,async t=>{
 const f=await fixture(t);await configuredTools(f);
 const p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:async()=>assert.fail('preflight must not build')});
 const identity=f.options.project.identity;
 assert.equal((await p.setupStatus({identity})).state,'ready');
 if(missing==='signing folder')await fs.rm(path.dirname(f.keyDir),{recursive:true});
 else if(missing==='package folder')await fs.rm(f.keyDir,{recursive:true});
 else await fs.unlink(path.join(f.keyDir,missing));
 const status=await p.setupStatus({identity}),step=status.steps.find(s=>s.id==='signing');
 const absent=missing==='signing folder'||missing==='package folder';
 assert.equal(status.state,absent?'ready':'setup-required');assert.equal(step.state,absent?'ready':'blocked');assert.equal(step.installable,false);
 assert.ok(status.steps.filter(s=>s.id!=='signing').every(s=>s.state==='ready'));
 if(!absent){assert.match(status.reason,/signing is not set up/);assert.ok(status.reason.includes('config/plugins/platform-headset/signing/'+identity.id+'/'));
 assert.match(status.reason,/android\.keystore and secret\.json/);assert.ok(status.reason.length<=500);assert.ok(step.detail.length<=300);}
 else{assert.equal(step.detail,undefined);assert.equal(status.reason,undefined);}
 assert.doesNotMatch(JSON.stringify(status),/ENOENT|lstat|private-test-password|synthetic-key-not-real/);
 await assert.rejects(build(p,f.options),error=>{assert.match(error.message,/signing is not set up/);assert.doesNotMatch(error.message,/ENOENT|lstat/);return true;});
 await assert.rejects(fs.access(f.options.out));
 if(missing==='signing folder'||missing==='package folder')await assert.rejects(fs.access(f.keyDir));
 else{await assert.rejects(fs.access(path.join(f.keyDir,missing)));const remaining=missing==='secret.json'?'android.keystore':'secret.json';assert.deepEqual(await fs.readFile(path.join(f.keyDir,remaining)),remaining==='secret.json'?f.secret:f.key);}
});
test('blocked signing row retains the full directory for the longest accepted package ID',async t=>{
 const f=await fixture(t),id='a.'+'b'.repeat(198),dir=path.join(f.config,'signing',id);await fs.mkdir(dir);
 const step=await signingStep({config:f.config},id);
 assert.equal(step.state,'blocked');assert.ok(step.detail.includes('config/plugins/platform-headset/signing/'+id+'/'));
 assert.ok(step.detail.length<=300,'the row must pass the core setup-status validator without truncation');
});
test('interrupted signing is explicitly reported without adopting a stale lock',async t=>{
 const f=await fixture(t);await configuredTools(f);await f.write(path.join(f.config,'signing/.control/com.example.app.lock'),'foreign operation');
 const p=await createPackager(f.context,{verifyMetaHelper:async()=>STUB_HELPER}),status=await p.setupStatus({identity:f.options.project.identity});
 assert.equal(status.state,'setup-required');assert.match(status.reason,/active or was interrupted/);assert.match(status.steps.at(-1).detail,/interrupted/);
 assert.equal(await fs.readFile(path.join(f.config,'signing/.control/com.example.app.lock'),'utf8'),'foreign operation');
});
test('complete synthetic signing status is app-specific and leaves identity bytes unchanged',async t=>{
 const f=await fixture(t);await configuredTools(f);const p=await createPackager(f.context,{verifyMetaHelper:async()=>STUB_HELPER});
 const identity=f.options.project.identity,status=await p.setupStatus({identity});
 assert.equal(status.state,'ready');assert.equal(status.steps.length,7);assert.ok(status.steps.every(s=>s.state==='ready'));
 assert.equal((await p.setupStatus({identity:{...identity,id:'com.example.other'}})).state,'ready');
 assert.equal((await p.setupStatus({identity:{...identity,id:'../escape'}})).state,'unavailable');
 assert.equal((await p.setupStatus({identity})).state,'ready');
 assert.deepEqual(await fs.readFile(path.join(f.keyDir,'android.keystore')),f.key);assert.deepEqual(await fs.readFile(path.join(f.keyDir,'secret.json')),f.secret);
 assert.deepEqual((await fs.readdir(f.keyDir)).sort(),['android.keystore','secret.json']);
});
test('signing status refuses unsafe or malformed identities without exposing their contents',async t=>{
 const f=await fixture(t);await configuredTools(f);const p=await createPackager(f.context,{verifyMetaHelper:async()=>STUB_HELPER}),identity=f.options.project.identity;
 const secret=path.join(f.keyDir,'secret.json');await fs.writeFile(secret,'{"password":"private-test-password"');
 assert.equal((await p.setupStatus({identity})).state,'setup-required');assert.doesNotMatch(JSON.stringify(await p.setupStatus({identity})),/private-test-password/);
 await fs.writeFile(secret,f.secret);await fs.rename(secret,secret+'.original');await fs.link(secret+'.original',secret);
 assert.equal((await p.setupStatus({identity})).state,'setup-required');
 const key=path.join(f.keyDir,'android.keystore');await fs.rename(key,key+'.original');await fs.link(key+'.original',key);
 const prepared=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER});await assert.rejects(build(prepared,f.options),/ownership|plain and unlinked/);
 assert.equal((await p.setupStatus({identity})).state,'setup-required');
});

test('Build hook provisions only during an explicit job, then the existing target keeps the identity',async t=>{
 const f=await fixture(t);await configuredTools(f);await fs.rm(f.keyDir,{recursive:true});let invoked=0;const logs=[];
 const p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:f.fake,ensureIdentity:async(paths,id,_toolchain,{log,signal})=>{
  assert.equal(id,f.options.project.identity.id);assert.equal(paths.config,f.config);assert.ok(signal);invoked++;
  if(await fs.access(f.keyDir).then(()=>true,()=>false))return;
  await f.write(path.join(f.keyDir,'android.keystore'),f.key);await f.write(path.join(f.keyDir,'secret.json'),f.secret);
  log(`Local signing identity created for ${id}.`);log(`Signing identity: ${f.keyDir}. Keep a private backup.`);
 }});
 const status=await p.setupStatus({identity:f.options.project.identity});assert.equal(status.state,'ready');assert.equal(status.steps.at(-1).state,'ready');assert.equal(status.steps.at(-1).detail,undefined);
 await assert.rejects(fs.access(f.keyDir));assert.equal(invoked,0);
 const signal=new AbortController().signal;
 await p.prepareBuild({identity:Object.freeze(f.options.project.identity),log:s=>logs.push(s),signal});
 const result=await build(p,f.options);assert.ok(result.sizeBytes);assert.equal(logs.length,2);
 await p.prepareBuild({identity:f.options.project.identity,log:s=>logs.push(s),signal});assert.equal(logs.length,2);assert.equal(invoked,2);
 assert.deepEqual(await fs.readFile(path.join(f.keyDir,'android.keystore')),f.key);assert.deepEqual(await fs.readFile(path.join(f.keyDir,'secret.json')),f.secret);
});

test('canonical routes require clean HTTPS and do not adopt another site',()=>{
 assert.deepEqual(launcherRoute('https://example.test/apps/test'),{url:'https://example.test/apps/test/',host:'example.test',scopePath:'/apps/test/'});
 for(const url of [undefined,'http://example.test/','https://name:secret@example.test/','https://example.test/?x=1','https://example.test/#x','https://example.test/%2e/'])assert.throws(()=>launcherRoute(url));
});
test('stable identity rejects traversal and ambiguous or overflowing versions',()=>{
 assert.deepEqual(identityErrors({id:'com.example.app',title:'Test',version:'0.1.0'}),[]);assert.equal(versionCode('1.2.3'),10203);
 for(const id of ['../app','App','app','com.example/other'])assert.ok(identityErrors({id,title:'Test'}).some(e=>e.field==='id'));
 for(const version of ['1.2.3.4','1.100.0','999999999.0.0','0.0.0','1.2'])assert.throws(()=>versionCode(version));
});
test('discovery/setup is safe and unconfigured, preserving global environment and user bytes',async t=>{
 const f=await fixture(t),before=JSON.stringify(process.env),config=await fs.readFile(f.context.config.file),p=await createPackager(f.context,{verifyMetaHelper:async()=>STUB_HELPER});
 assert.equal(p.name,'headset');assert.equal(p.target,'webxr');assert.equal(p.label,'Headset');assert.equal((await p.setupStatus()).state,'setup-required');await assert.rejects(p.setup({acceptTerms:true,log(){}}),/not configured/);await assert.rejects(build(p,f.options),/not configured/);
 assert.equal(JSON.stringify(process.env),before);assert.deepEqual(await fs.readFile(f.context.config.file),config);assert.deepEqual(await fs.readFile(path.join(f.keyDir,'android.keystore')),f.key);
});
test('discovery accepts a missing plain user root without initializing it',async t=>{
 const f=await fixture(t),workspace=path.join(f.root,'missing','user');
 const context={...f.context,workspace,config:{...f.context.config,file:path.join(workspace,'config/plugins/platform-headset/config.json')}};
 const p=await createPackager(context);assert.equal((await p.setupStatus()).state,'setup-required');
 await assert.rejects(fs.access(path.join(f.root,'missing')));
 const outside=path.join(f.root,'outside');await fs.mkdir(outside);const linked=path.join(f.root,'linked');await fs.symlink(outside,linked,'junction');
 const badWorkspace=path.join(linked,'missing');await assert.rejects(createPackager({...context,workspace:badWorkspace,config:{...context.config,file:path.join(badWorkspace,'config/plugins/platform-headset/config.json')}}),/plain and unlinked/);
 assert.deepEqual(await fs.readdir(outside),[]);
});

test('context/config/source aliases fail closed',async t=>{
 const f=await fixture(t);await assert.rejects(createPackager({...f.context,config:{...f.context.config,file:path.join(f.root,'foreign.json')}}),/context/);
 await assert.rejects(createPackager({...f.context,workspace:f.core}),/context/);
 const p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:f.fake});await assert.rejects(build(p,{...f.options,out:f.context.plugin.sourceRoot}),/source/);
});
test('synthetic explicit packaging preserves keys, version output and the canonical URL',async t=>{
 const f=await fixture(t),p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:f.fake}),result=await build(p,f.options);
 assert.ok(result.sizeBytes>0);const apk=await fs.readFile(result.file);assert.equal(verifyApkAssets(apk,{source:f.options.source}),true);assert.equal(unzipFixture(apk).some(([name])=>name.startsWith('assets/app/')),false,'the APK carries no executable app assets');await assert.rejects(build(p,f.options),/exist/);
 assert.deepEqual(await fs.readFile(path.join(f.keyDir,'android.keystore')),f.key);assert.deepEqual(await fs.readFile(path.join(f.keyDir,'secret.json')),f.secret);
 const generations=await fs.readdir(path.join(f.options.out,'.headset-work/com.example.app'));assert.equal(generations.length,2);const states=await Promise.all(generations.map(async g=>JSON.parse(await fs.readFile(path.join(f.options.out,'.headset-work/com.example.app',g,'receipt.json'))).state));assert.deepEqual(states.sort(),['complete','failed']);
});
test('missing, malformed, shared or busy signing state is preserved without replacement',async t=>{
 const f=await fixture(t),p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:f.fake});
 const file=path.join(f.keyDir,'secret.json');await fs.writeFile(file,'{invalid');await assert.rejects(build(p,f.options),/secret/);assert.equal(await fs.readFile(file,'utf8'),'{invalid');
 await fs.writeFile(file,f.secret);await fs.rename(file,file+'.original');await fs.link(file+'.original',file);await assert.rejects(build(p,f.options),/secret/);await fs.unlink(file);await fs.rename(file+'.original',file);
 await fs.writeFile(path.join(f.keyDir,'operation.lock'),'foreign');await assert.rejects(build(p,f.options),/exist/);assert.equal(await fs.readFile(path.join(f.keyDir,'operation.lock'),'utf8'),'foreign');
});
test('toolchain output escape and secret-bearing failures are refused/redacted',async t=>{
 const f=await fixture(t);let p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:async()=>f.iconFile});await assert.rejects(build(p,f.options),/escaped/);
 p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>STUB_HELPER,buildApk:async()=>{throw Error('failure private-test-password');}});await assert.rejects(build(p,f.options),e=>e.message.includes('***')&&!e.message.includes('private-test-password'));
});
test('temporary loopback serves the icon only, not source or user files',async()=>{
 const server=await serveIcon(Buffer.from('icon'));try{assert.equal(await fetch(server.url).then(r=>r.text()),'icon');for(const route of ['../config.json','/%2e%2e/secret.json','/','/icon.png?x=1'])assert.equal((await fetch(new URL(route,server.url))).status,404);}finally{await server.close();}
});
test('reviewed complete toolchain inventories reject changed/additional files and identity overrides',async t=>{
 const f=await fixture(t),runtime=path.join(f.config,'toolchain'),module=Buffer.from('export default {};'),notice=Buffer.from('Synthetic test notice');await f.write(path.join(runtime,'index.mjs'),module);await f.write(path.join(runtime,'LICENSE'),notice);
 const native=await f.write(path.join(f.root,'gradle'),'fake');const d={version:1,reviewed:true,source:{url:'https://example.test/source.tgz',version:'1.0.0',sha256:'a'.repeat(64),license:'Test-only',notice:'LICENSE'},module:'index.mjs',files:[{path:'index.mjs',sha256:hash(module)},{path:'LICENSE',sha256:hash(notice)}],jdkPath:f.root,sdkPath:f.root,gradleCommand:native,manifestOptions:{immersive:true}};
 const file=path.join(f.config,'toolchain.json');await fs.writeFile(file,JSON.stringify(d));f.context.config.values.toolchainConfigured=true;assert.equal((await toolchainDescriptor(f.context)).source.version,'1.0.0');
 await fs.writeFile(path.join(runtime,'index.mjs'),'changed');await assert.rejects(toolchainDescriptor(f.context),/digest/);await fs.writeFile(path.join(runtime,'index.mjs'),module);
 await fs.writeFile(path.join(runtime,'extra'),'unknown');await assert.rejects(toolchainDescriptor(f.context),/Uninventoried/);await fs.unlink(path.join(runtime,'extra'));
 d.manifestOptions.host='foreign.example';await fs.writeFile(file,JSON.stringify(d));await assert.rejects(toolchainDescriptor(f.context),/Unsafe/);assert.equal(JSON.parse(await fs.readFile(file)).manifestOptions.host,'foreign.example');
});
test('asset embedding refuses changed source bytes and escaping destinations',async t=>{
 const f=await fixture(t),project=path.join(f.workspace,'mobile');
 await fs.writeFile(path.join(f.options.source.root,'src/main.js'),'changed');
 await assert.rejects(embedAssets(project,{source:f.options.source}),/changed/);
 await assert.rejects(embedAssets(path.join(f.workspace,'other'),{source:{root:f.options.source.root,files:{'../escape':'a'.repeat(64)}}}),/Invalid/);
 await assert.rejects(embedAssets(path.join(f.workspace,'built'),{built:f.options.built,source:f.options.source}),/no local app files/);
});

test('the library build uses offline child configuration, no global PATH changes or implicit installation',async t=>{
 const f=await fixture(t),before=process.env.PATH,calls=[];const library={JdkHelper:class{constructor(proc){assert.notEqual(proc.env,process.env);assert.ok(proc.env.PATH.includes('bin'));}},AndroidSdkTools:{async create(){return{checkBuildTools:async()=>true,zipalign:async()=>{},apksigner:async(a,b,c,d,e,out)=>{await fs.writeFile(out,await apkFixture({source:f.options.source}));calls.push('signed');}};}},TwaManifest:class{constructor(data){this.data=data;}toJson(){return this.data;}},TwaGenerator:class{async createTwaProject(dir){await writeGeneratedProject(dir,'com.example.app');await f.write(path.join(dir,'app/build/outputs/apk/release/app-release-unsigned.apk'),'unsigned');}}};
 const work=path.join(f.workspace,'mobile');const result=await buildApk({projectDir:work,metaHelper:await writeHelper(f.root),packageId:'com.example.app',title:'Test',host:'example.test',scopePath:'/apps/test/',iconUrl:'http://127.0.0.1:1/icon.png',version:'0.1.0',versionCode:100,assets:{source:f.options.source},keystore:'existing',alias:'mobile',password:'secret',log(){}},{library,jdkPath:f.root,sdkPath:f.root,paths:{workspace:f.workspace},gradleCommand:'configured',manifestOptions:{}},async(command,dir,env)=>{assert.equal(command,'configured');assert.equal(dir,work);assert.equal(env.GRADLE_USER_HOME,path.join(f.workspace,'gradle'));assert.equal(env.TEMP,path.join(f.workspace,'temp'));assert.equal(env.TMP,env.TEMP);assert.equal(env.ANDROID_AAPT_IGNORE,'!.');assert.match(await fs.readFile(path.join(dir,'app/build.gradle'),'utf8'),/ignoreAssetsPattern = "!\."/);assert.equal(await fs.readFile(path.join(dir,'app/src/main/assets/source/src/main.js'),'utf8'),'export const value=42;');await assert.rejects(fs.access(path.join(dir,'app/src/main/assets/app')),'no local app copy');calls.push('offline');},async o=>(await library.AndroidSdkTools.create()).apksigner(o.keystore,o.password,o.alias,o.password,o.aligned,o.signed));
 assert.equal(verifyApkAssets(await fs.readFile(result),{source:f.options.source}),true);assert.deepEqual(calls,['offline','signed']);assert.equal(process.env.PATH,before);
 const m=twaManifestData({packageId:'com.example.app',host:'example.test',scopePath:'/apps/test/',title:'Test',version:'0.1.0',versionCode:100,keystore:'existing',alias:'mobile',iconUrl:'http://127.0.0.1:1/icon.png'},{immersive:true});assert.equal(m.fullScopeUrl,'https://example.test/apps/test/');assert.equal(m.immersive,true);assert.equal(m.startUrl,'/apps/test/?app-xr=enter');
});
test('the headset context accepts only a development store outside its sandbox',async t=>{
 const {contextPaths}=await import('../src/ownership.mjs');
 const scratch=process.env.XRB_TEST_ROOT;assert.ok(scratch);
 const root=await temporaryDirectory(t,{prefix:'dev-context'});
 const workspace=path.join(root,'workspace'),core=path.join(root,'core'),source=path.join(root,'source');for(const d of[workspace,core,source])await fs.mkdir(d,{recursive:true});
 const base={workspace,core,plugin:{id:'platform-headset',sourceRoot:source},config:{file:path.join(workspace,'config','plugins','platform-headset','config.json')}};
 const store=entries=>({kind:'xr-build-development-identity-store',version:1,available:true,root:path.dirname(entries),entries,entryName:()=>null,allocate:async()=>'a1b2c3d4',protect:async()=>{}});
 assert.equal((await contextPaths(base)).devStore,undefined,'normal launches keep real-workspace signing');
 assert.ok((await contextPaths({...base,developmentIdentityStore:store(path.join(root,'home','keys','dev','v1','entries'))})).devStore.entries);
 await assert.rejects(contextPaths({...base,developmentIdentityStore:store(path.join(workspace,'keys','dev','v1','entries'))}),/outside the development sandbox/);
 await assert.rejects(contextPaths({...base,developmentIdentityStore:{kind:'dev'}}),/unsupported development signing store/);
 assert.match((await contextPaths({...base,developmentIdentityStore:{kind:'xr-build-development-identity-store',version:1,available:false,problem:'unavailable here'}})).devStore.problem,/unavailable here/);
});

// Source: the captain's answer allowing Meta's helper in packaged apps, downloaded from its pinned address by Setup.
test("Meta's helper is used only when it matches its pinned digest, whether downloaded or already cached",async t=>{
 const f=await fixture(t),dir=path.join(f.root,'meta-helper'),logs=[];
 const wrong=async()=>new Response(Buffer.alloc(META_HELPER.size,1));
 await assert.rejects(metaHelper(dir,{log:m=>logs.push(m),fetchImpl:wrong}),/checksum|digest|match/i);
 await assert.rejects(fs.access(path.join(dir,`androidbrowserhelper-${META_HELPER.version}.aar`)),'a mismatching download is never kept');
 await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,`androidbrowserhelper-${META_HELPER.version}.aar`),'tampered');
 assert.equal(await verifiedMetaHelper(dir),null,'a cache-only check never accepts or repairs a corrupt copy');
 await assert.rejects(metaHelper(dir,{log(){},fetchImpl:()=>assert.fail('a present copy is never replaced')}),/does not match its pin/);
 assert.equal(await fs.readFile(path.join(dir,`androidbrowserhelper-${META_HELPER.version}.aar`),'utf8'),'tampered','Setup leaves the corrupt file with its original bytes');
});

// Source: review finding that the normal panel Build refused every package: a tool read grant may not overlap the output
// folder, which the helper cache lives in and the build may already read.
test('the build capability grants no read inside the output folder that holds the helper cache',async t=>{
 const f=await fixture(t),p=await createPackager(f.context,{loadToolchain:async()=>({}),verifyMetaHelper:async()=>({file:path.join(f.options.out,'.headset-cache','meta-helper','androidbrowserhelper-2.5.0.aar'),sha256:'0'.repeat(64)}),buildApk:f.fake});
 const {inside}=await import('../src/ownership.mjs'),prepared=await p.prepare(f.options);
 for(const grant of prepared.packageHeadset.reads)assert.equal(inside(f.options.out,grant),false,grant);
});

// Source: review finding that Build could download Meta's helper without the license acknowledgment Setup collects.
test('Build never reaches a download when Setup has not recorded the helper or the recorded copy is corrupt',async t=>{
 const real=globalThis.fetch;let fetches=0,downloads=0;
 globalThis.fetch=async()=>{fetches++;throw Error('no network in this test');};t.after(()=>{globalThis.fetch=real;});
 const unrecorded=await fixture(t);await fs.rm(path.join(unrecorded.config,'installed.json'));
 const corrupt=await fixture(t);
 for(const f of [unrecorded,corrupt]){
  const p=await createPackager(f.context,{loadToolchain:async()=>({}),metaHelper:async()=>{downloads++;return STUB_HELPER;}});
  await assert.rejects(p.prepare(f.options),/Meta's Android Browser Helper is missing or fails its pin; install it in Setup first, after removing any copy that fails its pin by hand/);
 }
 assert.equal(downloads,0);assert.equal(fetches,0);
});

// Source: review finding that a hand-made toolchain showed Setup ready without a recorded helper, so a replacement could remove the old APK before Build refused.
test('a hand-made toolchain is not ready, and the build preflight refuses, until Meta\'s helper is recorded',async t=>{
 const f=await fixture(t);await configuredTools(f);await fs.rm(path.join(f.config,'installed.json'));
 await f.write(path.join(f.config,'installed.json'),JSON.stringify({}));
 const p=await createPackager(f.context),status=await p.setupStatus({identity:f.options.project.identity});
 assert.equal(status.steps.find(s=>s.id==='meta-helper').state,'missing');assert.notEqual(status.state,'ready');
 await assert.rejects(p.prepareBuild({identity:f.options.project.identity,log(){}}),/Meta's Android Browser Helper is missing or fails its pin; install it in Setup first, after removing any copy that fails its pin by hand/);
});

// Source: review finding that a present but invalid helper let a confirmed rebuild remove the earlier APK before the digest check failed.
test('the build preflight verifies the recorded helper\'s digest, so an invalid copy refuses before any replacement, and Setup shows it missing',async t=>{
 const f=await fixture(t);
 const p=await createPackager(f.context,{loadToolchain:async()=>({}),ensureIdentity:async()=>{throw Error('preflight went past the helper check');}});
 await assert.rejects(p.prepareBuild({identity:f.options.project.identity,log(){}}),/Meta's Android Browser Helper is missing or fails its pin; install it in Setup first, after removing any copy that fails its pin by hand/);
 assert.equal((await p.setupStatus({identity:f.options.project.identity})).steps.find(s=>s.id==='meta-helper').state,'missing');
});

// Source: review finding that the installer must refuse a linked parent before it creates or writes anything (the project's ownership rule).
test('Setup\'s helper installer refuses a linked parent folder before creating anything',async t=>{
 const f=await fixture(t),real=path.join(f.root,'real'),link=path.join(f.root,'link');
 await fs.mkdir(real);await fs.symlink(real,link,'junction');
 await assert.rejects(metaHelper(path.join(link,'meta-helper'),{log(){},fetchImpl:()=>assert.fail('nothing is downloaded through a link')}),/plain and unlinked/);
 assert.deepEqual(await fs.readdir(real),[]);
});
