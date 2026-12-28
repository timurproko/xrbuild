import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {verifyApkAssets} from '../src/apk-assets.mjs';
import {writeGeneratedProject,writeHelper} from './generated-project.mjs';
import {buildApk,embedAssets,configureAssetPackaging,ASSET_IGNORE_PATTERN} from '../src/mobile-build.mjs';
import {assetEntries,zipFixture,unzipFixture} from './zip-fixture.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

async function fixture(t){
 const root=await temporaryDirectory(t,{prefix:'apk-assets'});
 const tree=async(name,files)=>{const dir=path.join(root,name),inventory={};for(const[relative,value]of Object.entries(files)){const file=path.join(dir,relative);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,value);inventory[relative]=createHash('sha256').update(value).digest('hex');}return{root:dir,files:inventory};};
 const built=await tree('built',{'app/index.html':'<html>test</html>'});
 const source=await tree('source',{'package.json':JSON.stringify({imports:{'#hidden':'./.hidden/required.js'}}),'.hidden/required.js':'export const hidden=true;','_parts/helper.js':'export const part=1;','vendor/runtime/.compiled/index.js':'export const compiled=1;'});
 return{root,built,assets:{source}};
}

test('final APK verifier requires exact stored or deflated inventory bytes, including hidden/underscore assets',async t=>{
 const f=await fixture(t),entries=await assetEntries(f.assets);
 for(const deflate of[false,true])assert.equal(verifyApkAssets(zipFixture([['AndroidManifest.xml','native manifest'],...entries],{deflate}),f.assets),true);
 const zip=zipFixture(entries,{deflate:true}),offset=zip.readUInt32LE(zip.length-22+16),block=Buffer.from('test-only APK signing block');
 const signed=Buffer.concat([zip.subarray(0,offset),block,zip.subarray(offset)]);signed.writeUInt32LE(offset+block.length,signed.length-22+16);
 assert.equal(verifyApkAssets(signed,f.assets),true,'a signing block before the central directory does not change entry hashes');
 for(const name of['assets/source/.hidden/required.js','assets/source/_parts/helper.js','assets/source/vendor/runtime/.compiled/index.js']){
  assert.throws(()=>verifyApkAssets(zipFixture(entries.filter(([entry])=>entry!==name)),f.assets),new RegExp('missing verified asset '+name.replaceAll('.','\\.')));
  assert.throws(()=>verifyApkAssets(zipFixture(entries.map(([entry,bytes])=>[entry,entry===name?Buffer.from('changed'):bytes])),f.assets),/hash mismatch/);
 }
 assert.throws(()=>verifyApkAssets(zipFixture([...entries,['assets/source/extra.js','unexpected']]),f.assets),/unexpected verified-tree asset/);
 for(const name of['assets/app/index.html','assets/app/_chunks/data.js'])assert.throws(()=>verifyApkAssets(zipFixture([...entries,[name,'<html>local</html>']]),f.assets),/unexpected verified-tree asset/);
 const embedded={built:f.built,source:f.assets.source},embeddedEntries=await assetEntries(embedded);
 assert.equal(verifyApkAssets(zipFixture(embeddedEntries),embedded),true);
 const association=Buffer.from('[{"relation":["delegate_permission/common.handle_all_urls"]}]');
 assert.equal(verifyApkAssets(zipFixture([...embeddedEntries,['assets/assetlinks.json',association]]),{...embedded,association}),true);
 assert.throws(()=>verifyApkAssets(zipFixture([...embeddedEntries,['assets/assetlinks.json','changed']]),{...embedded,association}),/hash mismatch/);
 assert.throws(()=>verifyApkAssets(zipFixture(entries),embedded),/missing verified asset assets\/app\/index.html/);
 assert.throws(()=>verifyApkAssets(zipFixture(embeddedEntries.map(([name,bytes])=>[name,name==='assets/app/index.html'?'changed':bytes])),embedded),/hash mismatch/);
 const written=path.join(f.root,'written');await embedAssets(written,embedded);
 assert.equal(await fs.readFile(path.join(written,'app/src/main/assets/app/index.html'),'utf8'),'<html>test</html>');
 assert.throws(()=>verifyApkAssets(zipFixture([...entries,entries[0]]),f.assets),/ambiguous ZIP member/);
});

test('artifact validation rejects malformed ZIPs, directory bounds, encryption, CRC and local-name ambiguity',async t=>{
 const f=await fixture(t),entries=await assetEntries(f.assets),valid=zipFixture(entries);
 assert.throws(()=>verifyApkAssets(Buffer.from('not an apk'),f.assets),/invalid|missing ZIP/);
 const central=valid.readUInt32LE(valid.length-22+16);
 for(const mutate of[
  b=>b.writeUInt32LE(0xffffffff,b.length-22+16),
  b=>b.writeUInt16LE(0xffff,b.length-22+10),
  b=>{b.writeUInt16LE(0x801,central+8);b.writeUInt16LE(0x801,6);},
  b=>{b.writeUInt32LE(0,central+16);b.writeUInt32LE(0,14);},
  b=>b.writeUInt8(120,30),
 ]){const bytes=Buffer.from(valid);mutate(bytes);assert.throws(()=>verifyApkAssets(bytes,f.assets),/Headset APK:/);}
});

test('generated Groovy/Kotlin projects override default asset filtering with a nonempty no-op pattern',async t=>{
 const f=await fixture(t);
 for(const name of['build.gradle','build.gradle.kts']){
  const project=path.join(f.root,name),file=path.join(project,'app',name);await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,'// generated project\n');await configureAssetPackaging(project);
  assert.match(await fs.readFile(file,'utf8'),/android \{\s+aaptOptions \{\s+ignoreAssetsPattern = "!\."/);
 }
 await assert.rejects(configureAssetPackaging(path.join(f.root,'missing')),/exactly one/);
 const project=path.join(f.root,'ambiguous');await fs.mkdir(path.join(project,'app'),{recursive:true});for(const name of['build.gradle','build.gradle.kts'])await fs.writeFile(path.join(project,'app',name),'');
 await assert.rejects(configureAssetPackaging(project),/exactly one/);
});

const aapt2=process.env.XRB_TEST_AAPT2;
test('real AAPT2 asset filtering is caught by final signed-APK verification',{skip:!aapt2},async t=>{
 const f=await fixture(t),manifest=path.join(f.root,'AndroidManifest.xml');
 await fs.writeFile(manifest,'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.example.fixture"><application/></manifest>');
 const run=async(dir,file,env)=>{
  await new Promise((resolve,reject)=>execFile(aapt2,['link','--manifest',manifest,'-A',path.join(dir,'app/src/main/assets'),'-o',file],{env,windowsHide:true},(error,stdout,stderr)=>error?reject(Error(stderr||error.message)):resolve(stdout)));
  // AGP's ZIP layer writes '/' names. Standalone Windows AAPT2 -A instead emits '\\'.
  // Model only that separator layer; all names/content below still come from actual AAPT2 output.
  const entries=unzipFixture(await fs.readFile(file));
  await fs.writeFile(file,zipFixture(entries.map(([name,bytes])=>[name.replaceAll('\\','/'),bytes]),{deflate:true}));
 };
 const baseline=path.join(f.root,'baseline');await embedAssets(baseline,f.assets);
 const missing=path.join(f.root,'default.apk');await run(baseline,missing,{...process.env,ANDROID_AAPT_IGNORE:''});
 const defaultBytes=await fs.readFile(missing);
 assert.equal(unzipFixture(defaultBytes).some(([name])=>name==='assets/source/.hidden/required.js'),false);
 assert.throws(()=>verifyApkAssets(defaultBytes,f.assets),/missing verified asset/);
 let signed=false;
 const library={JdkHelper:class{},AndroidSdkTools:{async create(){return{checkBuildTools:async()=>true,zipalign:async(from,to)=>fs.copyFile(from.slice(1,-1),to.slice(1,-1)),apksigner:async(_key,_password,_alias,_again,aligned,out)=>{signed=true;await fs.copyFile(aligned,out);}};}},TwaManifest:class{constructor(data){this.data=data;}toJson(){return this.data;}},TwaGenerator:class{async createTwaProject(dir){await writeGeneratedProject(dir,'com.example.fixture');}}};
 await assert.rejects(buildApk({projectDir:path.join(f.root,'configured'),assets:f.assets,packageId:'com.example.fixture',title:'Fixture',host:'example.test',scopePath:'/',iconUrl:'http://127.0.0.1:1/icon.png',version:'1.0.0',versionCode:10000,keystore:'test-only',alias:'test',password:'test-only',metaHelper:await writeHelper(f.root),log(){}},{library,jdkPath:f.root,sdkPath:f.root,gradleCommand:aapt2,manifestOptions:{}},async(_command,dir,env)=>{
  assert.equal(env.ANDROID_AAPT_IGNORE,ASSET_IGNORE_PATTERN);assert.match(await fs.readFile(path.join(dir,'app/build.gradle'),'utf8'),/ignoreAssetsPattern = "!\."/);
  const unsigned=path.join(dir,'app/build/outputs/apk/release/app-release-unsigned.apk');await fs.mkdir(path.dirname(unsigned),{recursive:true});await run(dir,unsigned,env);
 },async o=>(await library.AndroidSdkTools.create()).apksigner(o.keystore,o.password,o.alias,o.password,o.aligned,o.signed)),/missing verified asset/);
 assert.equal(signed,true);
 t.diagnostic('Actual AAPT2 -A output loses hidden entries and is rejected after pass-through signing. Its CLI hardcoded filter differs from the configured Gradle asset-merger path; no full Gradle compilation, real key or device was used.');
});
