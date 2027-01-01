import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {ANDROID_SDK,GRADLE,JDK,LIBRARY,PLATFORM_TOOLS,installAndroidSdk,installGradle,installJdk,installLibrary,installPlatformTools,installedAndroidSdk,installedGradle,installedJdk,installedPlatformTools,pruneLibraries} from '../src/install.mjs';
import {loadToolchain,toolchainDescriptor} from '../src/toolchain.mjs';
import {createPackager} from '../src/packager.mjs';
import {META_HELPER} from '../src/meta-helper.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory,onTeardown}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

async function fixture(t){
 const root=await temporaryDirectory(t,{prefix:'headset-install'});
 const core=path.join(root,'core'),workspace=path.join(root,'user'),sourceRoot=path.join(core,'embedded/plugins/platform-headset'),config=path.join(workspace,'config/plugins/platform-headset');
 await fs.mkdir(sourceRoot,{recursive:true});await fs.mkdir(config,{recursive:true});
 const context={core,workspace,plugin:{id:'platform-headset',origin:'bundled',sourceRoot},config:{file:path.join(config,'config.json'),values:{toolchainConfigured:false,toolchainFile:'toolchain.json'}}};
 return{context,config};
}
// A response whose bytes hash to the pinned value is impossible to fake, so the hash check is exercised by refusal,
// and the success path swaps in a pin for synthetic bytes through the same download function.
const body=bytes=>({ok:true,status:200,body:(async function*(){yield bytes;})()});
const fakeExtract=async(archive,into)=>{const jdk=path.join(into,'jdk-17-test','bin');await fs.mkdir(jdk,{recursive:true});await fs.writeFile(path.join(jdk,'java.exe'),'');await fs.writeFile(path.join(jdk,'java'),'');};

test('a download that does not match the pinned SHA-256 installs nothing',async t=>{
 const f=await fixture(t),lines=[];
 await assert.rejects(installJdk(f.context,{log:l=>lines.push(l),fetchImpl:async()=>body(Buffer.from('not the jdk')),extract:fakeExtract}),/does not match the pinned SHA-256/);
 assert.equal(await installedJdk(f.context),null);
 assert.deepEqual((await fs.readdir(path.join(f.config,'tools'))),[],'no partial download or unpacked folder is left behind');
});

test('the checklist offers the JDK with its license and reports it ready once installed',async t=>{
 const f=await fixture(t),p=await createPackager(f.context);
 const before=(await p.setupStatus()).steps.find(s=>s.id==='jdk');
 assert.equal(before.state,'missing');assert.equal(before.termsUrl,JDK.license);assert.match(before.detail,/Temurin/);
 await assert.rejects(p.setup({log(){},acceptTerms:false,step:'jdk'}),/Accept the JDK license/);
 const target=path.join(f.config,'tools',`jdk-${JDK.version.replace('+','_')}`);
 await fs.mkdir(path.join(target,'bin'),{recursive:true});await fs.writeFile(path.join(target,'bin','java.exe'),'');await fs.writeFile(path.join(target,'bin','java'),'');
 await installJdk(f.context,{log(){},fetchImpl:async()=>{throw Error('an installed JDK is not downloaded again');},extract:fakeExtract});
 assert.equal((await installedJdk(f.context)).path,target);
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='jdk').state,'ready');
});

test('the Android SDK row waits for the JDK, then installs the pinned packages through sdkmanager',async t=>{
 const f=await fixture(t),p=await createPackager(f.context);
 const waiting=(await p.setupStatus()).steps.find(s=>s.id==='android-sdk');
 assert.equal(waiting.installable,process.platform==='win32'?false:false);assert.equal(waiting.detail,'Install Java JDK first');assert.equal(waiting.termsUrl,undefined);
 await assert.rejects(installAndroidSdk(f.context,{log(){},extract:fakeExtract,run:async()=>{}}),/Install Java JDK first/);
 const jdk=path.join(f.config,'tools',`jdk-${JDK.version.replace('+','_')}`);
 await fs.mkdir(path.join(jdk,'bin'),{recursive:true});await fs.writeFile(path.join(jdk,'bin','java.exe'),'');await fs.writeFile(path.join(jdk,'bin','java'),'');
 await installJdk(f.context,{log(){},extract:fakeExtract});
 const offered=(await p.setupStatus()).steps.find(s=>s.id==='android-sdk');
 assert.equal(offered.state,'missing');assert.match(offered.detail,/build tools 36\.1\.0 and Android 16/);
 if(process.platform==='win32'){assert.equal(offered.installable,true);assert.equal(offered.termsUrl,ANDROID_SDK.license);}
 await assert.rejects(p.setup({log(){},acceptTerms:false,step:'android-sdk'}),/Accept the Android SDK license/);
 // Pre-placed command-line tools skip the download; the fake sdkmanager writes what the real one installs.
 const sdk=path.join(f.config,'tools','android-sdk'),tools=path.join(sdk,'cmdline-tools','latest');
 await fs.mkdir(path.join(tools,'lib'),{recursive:true});await fs.writeFile(path.join(tools,'lib','sdkmanager-classpath.jar'),'');
 let ran=null;
 await installAndroidSdk(f.context,{log(){},fetchImpl:async()=>{throw Error('tools already present');},extract:fakeExtract,run:async o=>{ran=o;
  for(const file of ['platform-tools/adb.exe','platform-tools/adb','platforms/android-36/android.jar'])await fs.mkdir(path.dirname(path.join(o.sdk,file)),{recursive:true}).then(()=>fs.writeFile(path.join(o.sdk,file),''));
  await fs.mkdir(path.join(o.sdk,'build-tools','36.1.0'),{recursive:true});}});
 assert.deepEqual(ran.packages,[...ANDROID_SDK.packages]);assert.equal(ran.sdk,sdk);assert.ok(ran.userHome.startsWith(path.join(f.config,'tools')),'Android user state stays in the tools folder');
 assert.equal((await installedAndroidSdk(f.context)).path,sdk);
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='android-sdk').state,'ready');
});

test('the Gradle row waits for the JDK, verifies the pinned download and keeps Gradle home in the toolchain folder',async t=>{
 const f=await fixture(t),p=await createPackager(f.context);
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='gradle').detail,'Install Java JDK first');
 await assert.rejects(installGradle(f.context,{log(){},extract:fakeExtract}),/Install Java JDK first/);
 const jdk=path.join(f.config,'tools',`jdk-${JDK.version.replace('+','_')}`);
 await fs.mkdir(path.join(jdk,'bin'),{recursive:true});await fs.writeFile(path.join(jdk,'bin','java.exe'),'');await fs.writeFile(path.join(jdk,'bin','java'),'');
 await installJdk(f.context,{log(){},extract:fakeExtract});
 const offered=(await p.setupStatus()).steps.find(s=>s.id==='gradle');
 assert.equal(offered.state,'missing');assert.match(offered.detail,new RegExp(`Gradle ${GRADLE.version.replace(/\./g,'\.')}`));
 await assert.rejects(p.setup({log(){},acceptTerms:false,step:'gradle'}),/Accept the Gradle license/);
 await assert.rejects(installGradle(f.context,{log(){},fetchImpl:async()=>body(Buffer.from('not gradle')),extract:fakeExtract}),/does not match the pinned SHA-256/);
 const target=path.join(f.config,'tools',`gradle-${GRADLE.version}`);
 await fs.mkdir(path.join(target,'bin'),{recursive:true});await fs.writeFile(path.join(target,'bin','gradle.bat'),'');await fs.writeFile(path.join(target,'bin','gradle'),'');
 await installGradle(f.context,{log(){},fetchImpl:async()=>{throw Error('an installed Gradle is not downloaded again');},extract:fakeExtract});
 const installed=await installedGradle(f.context);
 assert.equal(installed.path,target);assert.ok(installed.userHome.startsWith(path.join(f.config,'tools')),'Gradle home stays in the tools folder');
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='gradle').state,'ready');
});

test('the library row installs from the lockfile, moves tools out of toolchain/ and leaves a reviewed, ready toolchain',async t=>{
 const f=await fixture(t);
 const helper={file:path.join(f.config,'tools','meta-helper','androidbrowserhelper-2.5.0.aar'),sha256:'1'.repeat(64)};
 // Setup's real check digests the recorded file; the stub bytes here cannot match the pin, so the check is replaced by a stand-in that accepts the stub's file.
 const fetchHelper=async dir=>{assert.equal(dir,path.join(f.config,'tools','meta-helper'));await fs.mkdir(dir,{recursive:true});await fs.writeFile(helper.file,'stub');return helper;};
 const p=await createPackager(f.context,{metaHelper:fetchHelper,verifyMetaHelper:async dir=>(await fs.access(helper.file).then(()=>true,()=>false))?helper:null});
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='library').detail,'Install Java JDK, Android SDK and Gradle first');
 // Tools from an earlier checklist that still live in toolchain/.
 const legacy=path.join(f.config,'toolchain'),jdk=path.join(legacy,`jdk-${JDK.version.replace('+','_')}`),sdk=path.join(legacy,'android-sdk'),gradle=path.join(legacy,`gradle-${GRADLE.version}`);
 for(const file of [path.join(jdk,'bin','java.exe'),path.join(jdk,'bin','java'),path.join(sdk,'platform-tools','adb.exe'),path.join(sdk,'platform-tools','adb'),path.join(sdk,'platforms','android-36','android.jar'),path.join(gradle,'bin','gradle.bat'),path.join(gradle,'bin','gradle'),path.join(sdk,'bin','sdkmanager.bat'),path.join(sdk,'lib','sdkmanager-classpath.jar'),path.join(sdk,'source.properties'),path.join(sdk,'platforms','android-36-2','package.xml')]){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'');}
 await fs.mkdir(path.join(sdk,'build-tools','36.1.0'),{recursive:true});
 await fs.writeFile(path.join(f.config,'installed.json'),JSON.stringify({jdk:{path:jdk},androidSdk:{path:sdk},gradle:{path:gradle,command:path.join(gradle,'bin','gradle.bat'),userHome:path.join(legacy,'gradle-user')}}));
 await fs.mkdir(path.join(legacy,'gradle-user'),{recursive:true});
 const pending=(await p.setupStatus()).steps.find(s=>s.id==='library');
 assert.equal(pending.state,'missing');assert.equal(pending.installable,false);assert.match(pending.detail,/Install Meta's Android Browser Helper first/);
 const helperStep=(await p.setupStatus()).steps.find(s=>s.id==='meta-helper');
 assert.equal(helperStep.state,'missing');assert.equal(helperStep.termsUrl,META_HELPER.license);
 await assert.rejects(p.setup({log(){},acceptTerms:false,step:'meta-helper'}),/Accept the Meta Platform Technologies SDK License/);
 await p.setup({log(){},acceptTerms:true,step:'meta-helper'});
 assert.equal(JSON.parse(await fs.readFile(path.join(f.config,'installed.json'),'utf8')).metaHelper.path,path.join(f.config,'tools','meta-helper'),'Setup recorded the helper');
 assert.equal((await p.setupStatus()).steps.find(s=>s.id==='meta-helper').state,'ready');
 let listened=0;
 await assert.rejects(installLibrary(f.context,{log(){},verifyMetaHelper:async()=>null,serveIcon:async()=>{listened++;return {url:'',close(){}};}}),/Install Meta's Android Browser Helper first/);
 assert.equal(listened,0);assert.ok(await fs.stat(jdk),'installed tools stay where they were');
 const offered=(await p.setupStatus()).steps.find(s=>s.id==='library');
 assert.equal(offered.state,'missing');assert.equal(offered.installable,process.platform==='win32');assert.ok(offered.detail.startsWith(`Bubblewrap core ${LIBRARY.version} `));
 await assert.rejects(p.setup({log(){},acceptTerms:false,step:'library'}),/Accept the packaging library license/);
 const lines=[],saved=[],modes=[];
  await installLibrary(f.context,{log:l=>lines.push(l),verifyMetaHelper:async dir=>{assert.equal(dir,path.join(f.config,'tools','meta-helper'));return helper;},serveIcon:async()=>({url:'http://127.0.0.1/icon.png',close:async()=>{}}),saveConfig:async v=>{saved.push(v);Object.assign(f.context.config.values,v);},
  npm:async(args,{cwd,env})=>{assert.deepEqual(args.slice(1),['ci','--ignore-scripts','--no-audit','--no-fund','--loglevel=warn']);assert.ok(env.npm_config_cache.startsWith(path.join(f.config,'tools')),'npm cache stays in tools/');
   const core=path.join(cwd,'node_modules','@bubblewrap','core');await fs.mkdir(path.join(core,'dist'),{recursive:true});await fs.writeFile(path.join(core,'dist','index.js'),'module.exports={};');await fs.writeFile(path.join(core,'LICENSE'),'Apache License 2.0');},
  gradle:async(command,dir,env)=>{const jar=path.join(env.GRADLE_USER_HOME,'caches','modules-2','files-2.1','agp.jar');await fs.mkdir(path.dirname(jar),{recursive:true});await fs.writeFile(jar,'jar');await fs.writeFile(path.join(env.GRADLE_USER_HOME,'caches','modules-2','modules-2.lock'),'');},
  buildApk:async(o,toolchain,run)=>{assert.equal(o.metaHelper,helper,'the warm-up build receives the verified helper handle');modes.push(path.basename(o.projectDir));assert.equal(Object.hasOwn(o,'embed'),false);assert.equal(toolchain.gradleCommand,path.join(f.config,'tools',`gradle-${GRADLE.version}`,'bin','gradle.bat'));await run(toolchain.gradleCommand,o.projectDir,{GRADLE_USER_HOME:o.cacheDir},()=>{});}});
 // The panel's install window counts these, (2/3), in its title.
 assert.deepEqual(lines.filter(line=>line.startsWith('Step ')),['Step 1 of 3: library','Step 2 of 3: gradle-cache','Step 3 of 3: toolchain']);
 const descriptor=JSON.parse(await fs.readFile(path.join(f.config,'toolchain.json'),'utf8')),root=path.join(f.config,descriptor.root);
 // The notice is the reviewed Apache-2.0 text, not the stub npm wrote into the package.
 assert.equal(await fs.readFile(path.join(root,'node_modules','@bubblewrap','core','LICENSE'),'utf8'),await fs.readFile(new URL('../toolchain/LICENSE.bubblewrap',import.meta.url),'utf8'));
 // Tools moved out of toolchain/; the library has a folder of its own.
 assert.ok(await fs.stat(path.join(f.config,'tools',path.basename(jdk))));await assert.rejects(fs.stat(jdk));
 // An earlier root layout moves back to cmdline-tools/latest (no package file at the SDK root, which hid its platforms
 // from the Android Gradle plugin); the stray platform copy goes; an empty bin/ remains for the library's folder check.
 const sdkNow=path.join(f.config,'tools','android-sdk');
 assert.ok(await fs.stat(path.join(sdkNow,'cmdline-tools','latest','lib','sdkmanager-classpath.jar')));await assert.rejects(fs.stat(path.join(sdkNow,'source.properties')));
 await assert.rejects(fs.stat(path.join(sdkNow,'platforms','android-36-2')));assert.deepEqual(await fs.readdir(path.join(sdkNow,'bin')),[]);
 assert.deepEqual(await fs.readdir(legacy),[]);assert.deepEqual((await fs.readdir(root)).sort(),['node_modules','package-lock.json','package.json']);
 assert.equal(descriptor.source.sha256,LIBRARY.sha256);assert.deepEqual(descriptor.manifestOptions,{minSdkVersion:24},'builds target the browser helper minimum Android version');assert.ok(descriptor.files.some(file=>file.path===LIBRARY.module));
 assert.ok(await fs.stat(path.join(descriptor.gradleReadOnlyCache,'modules-2','files-2.1','agp.jar')));await assert.rejects(fs.stat(path.join(descriptor.gradleReadOnlyCache,'modules-2','modules-2.lock')),'no lock files in the read-only cache');
 assert.deepEqual(modes,['mobile'],'setup warms only the published-app template before claiming offline readiness');
 assert.equal(Object.hasOwn(descriptor,'embeddedWebViewVersion'),false);
 assert.deepEqual(saved,[{toolchainConfigured:true,toolchainFile:'toolchain.json'}]);
 const status=await p.setupStatus();
 // The panel runs the Android SDK's adb when no separate platform-tools are recorded, so the row agrees with it.
 assert.deepEqual(status.steps.map(s=>s.state),['ready','ready','ready','ready','ready','ready'],'the Android SDK\'s adb makes platform-tools ready');
 await installPlatformTools(f.context,{log(){},fetchImpl:async()=>body(Buffer.from('not platform-tools')),extract:async(archive,into)=>{await fs.mkdir(path.join(into,'platform-tools'),{recursive:true});await fs.writeFile(path.join(into,'platform-tools','adb.exe'),'');await fs.writeFile(path.join(into,'platform-tools','adb'),'');}}).catch(error=>assert.match(error.message,/does not match the pinned SHA-256/));
 assert.equal(await installedPlatformTools(f.context),null,'a download that fails its checksum installs nothing');
 for(const name of ['adb.exe','adb']){await fs.mkdir(path.join(f.config,'tools',`platform-tools-${PLATFORM_TOOLS.version}`),{recursive:true});await fs.writeFile(path.join(f.config,'tools',`platform-tools-${PLATFORM_TOOLS.version}`,name),'');}
 await installPlatformTools(f.context,{log(){},fetchImpl:async()=>{throw Error('installed platform-tools are not downloaded again');}});
 const done=await p.setupStatus();
 assert.equal(done.state,'ready');assert.deepEqual(done.steps.map(s=>s.state),['ready','ready','ready','ready','ready','ready']);
 assert.equal(done.steps.at(-1).id,'platform-tools');assert.equal(done.steps.at(-1).termsUrl,PLATFORM_TOOLS.license);
 // A tool recorded at another version than the one pinned counts as missing, and its row offers an update.
 const installed=JSON.parse(await fs.readFile(path.join(f.config,'installed.json'),'utf8'));
 await fs.writeFile(path.join(f.config,'installed.json'),JSON.stringify({...installed,platformTools:{...installed.platformTools,version:'35.0.2'}}));
 const older=(await p.setupStatus()).steps.at(-1);
 assert.deepEqual([older.state,older.update,older.detail],['missing',true,`Needs update to ${PLATFORM_TOOLS.version}`]);
 assert.ok(lines.some(l=>/Offline Gradle cache ready/.test(l)));
});

test('installing the SDK after tools moved out of toolchain/ starts Java from its new folder',async t=>{
 const f=await fixture(t),legacy=path.join(f.config,'toolchain'),jdk=path.join(legacy,`jdk-${JDK.version.replace('+','_')}`);
 for(const file of [path.join(jdk,'bin','java.exe'),path.join(jdk,'bin','java')]){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'');}
 await fs.writeFile(path.join(f.config,'installed.json'),JSON.stringify({jdk:{path:jdk}}));
 const tools=path.join(f.config,'tools','android-sdk','cmdline-tools','latest');await fs.mkdir(path.join(tools,'lib'),{recursive:true});await fs.writeFile(path.join(tools,'lib','sdkmanager-classpath.jar'),'');
 let java=null;
 await installAndroidSdk(f.context,{log(){},extract:fakeExtract,run:async o=>{java=o.java;
  for(const file of ['platform-tools/adb.exe','platform-tools/adb','platforms/android-36/android.jar'])await fs.mkdir(path.dirname(path.join(o.sdk,file)),{recursive:true}).then(()=>fs.writeFile(path.join(o.sdk,file),''));
  await fs.mkdir(path.join(o.sdk,'build-tools','36.1.0'),{recursive:true});}});
 assert.ok(java.startsWith(path.join(f.config,'tools')),`java runs from tools/, got ${java}`);
});

// Tools the library row needs, recorded as the earlier rows leave them.
async function readyTools(f){
 const tools=path.join(f.config,'tools'),jdk=path.join(tools,'jdk'),sdk=path.join(tools,'android-sdk'),gradle=path.join(tools,'gradle'),helperDir=path.join(tools,'meta-helper');
 const command=path.join(gradle,'bin',process.platform==='win32'?'gradle.bat':'gradle');
 for(const file of [path.join(jdk,'bin','java.exe'),path.join(jdk,'bin','java'),path.join(sdk,'platform-tools','adb.exe'),path.join(sdk,'platform-tools','adb'),path.join(sdk,'platforms','android-36','android.jar'),command,path.join(helperDir,`androidbrowserhelper-${META_HELPER.version}.aar`)]){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'');}
 await fs.mkdir(path.join(sdk,'build-tools','36.1.0'),{recursive:true});
 const record={jdk:{path:jdk},androidSdk:{path:sdk},gradle:{path:gradle,command,userHome:path.join(tools,'gradle-user')},metaHelper:{version:META_HELPER.version,path:helperDir}};
 await fs.writeFile(path.join(f.config,'installed.json'),JSON.stringify(record));
 return record;
}
// The library row's install with npm and Gradle stubbed; the library exports the build API and names its copy.
const libraryModule=label=>`for(const k of ['JdkHelper','AndroidSdkTools','TwaManifest','TwaGenerator','KeyTool'])exports[k]=class{};exports.label=${JSON.stringify(label)};`;
const writeLibrary=async(cwd,label)=>{const core=path.join(cwd,'node_modules','@bubblewrap','core');await fs.mkdir(path.join(core,'dist'),{recursive:true});await fs.writeFile(path.join(core,'dist','index.js'),libraryModule(label));await fs.writeFile(path.join(core,'LICENSE'),'stub');};
const libraryOptions=(f,{label='new',log=()=>{},signal,npm=async(_args,{cwd})=>writeLibrary(cwd,label)}={})=>({log,signal,npm,
 verifyMetaHelper:async dir=>({file:path.join(dir,`androidbrowserhelper-${META_HELPER.version}.aar`),sha256:'1'.repeat(64)}),
 serveIcon:async()=>({url:'http://127.0.0.1/icon.png',close:async()=>{}}),saveConfig:async values=>{Object.assign(f.context.config.values,values);},
 gradle:async(_command,_dir,env)=>{const jar=path.join(env.GRADLE_USER_HOME,'caches','modules-2','files-2.1','agp.jar');await fs.mkdir(path.dirname(jar),{recursive:true});await fs.writeFile(jar,'jar');},
 buildApk:async(o,toolchain,run)=>run(toolchain.gradleCommand,o.projectDir,{GRADLE_USER_HOME:o.cacheDir})});
// An install made before per-install folders: the library in toolchain/, described by toolchain.json and Setup's record.
const NATIVE='node_modules/@resvg/resvg-js-win32-x64-msvc/resvgjs.win32-x64-msvc.exe';
async function olderInstall(f,record,files){
 const legacy=path.join(f.config,'toolchain'),inventory=[];
 for(const [file,bytes] of files){if(bytes!==null){await fs.mkdir(path.dirname(path.join(legacy,file)),{recursive:true});await fs.writeFile(path.join(legacy,file),bytes);}inventory.push({path:file,sha256:createHash('sha256').update(bytes??await fs.readFile(path.join(legacy,file))).digest('hex')});}
 await fs.writeFile(path.join(f.config,'installed.json'),JSON.stringify({...record,library:{version:'1.27.0',path:legacy,files:inventory.length,metaHelper:META_HELPER.version}}));
 await fs.writeFile(path.join(f.config,'toolchain.json'),JSON.stringify({version:1,reviewed:true,source:{url:LIBRARY.url,version:'1.27.0',sha256:'a'.repeat(64),license:'Apache-2.0',notice:LIBRARY.notice},
  module:LIBRARY.module,files:inventory,jdkPath:record.jdk.path,sdkPath:record.androidSdk.path,gradleCommand:record.gradle.command,manifestOptions:{}}));
 f.context.config.values.toolchainConfigured=true;
 return legacy;
}
// Keeps a file from being deleted, as a process that loaded a native module from it does on Windows: there a running
// copy of a small system program holds it, the same image lock; elsewhere its folder turns read-only.
async function holdFile(t,file){
 await fs.mkdir(path.dirname(file),{recursive:true});
 if(process.platform!=='win32'){await fs.writeFile(file,'');await fs.chmod(path.dirname(file),0o555);const release=()=>fs.chmod(path.dirname(file),0o755);onTeardown(t,release);return {release};}
 await fs.copyFile(path.join(process.env.SystemRoot??'C:/Windows','System32','waitfor.exe'),file);
 const child=spawn(file,['/T','120',`xrbheadset${process.pid}`],{stdio:'ignore',windowsHide:true});
 await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
 const exited=new Promise(resolve=>child.once('exit',resolve)),release=async()=>{child.kill();await exited;};
 onTeardown(t,release);
 return {pid:child.pid,release};
}

test('a failed install leaves an older copy that cannot be deleted whole, and the next install succeeds beside it',async t=>{
 if(process.platform!=='win32'&&process.getuid?.()===0)return t.skip('root deletes files from read-only folders');
 const f=await fixture(t),record=await readyTools(f),lines=[];
 const held=await holdFile(t,path.join(f.config,'toolchain',...NATIVE.split('/')));
 const legacy=await olderInstall(f,record,[[LIBRARY.module,libraryModule('old')],[LIBRARY.notice,'Apache License 2.0'],['package.json','{}'],[NATIVE,null]]);
 const before=await fs.readFile(path.join(f.config,'toolchain.json'));
 await assert.rejects(installLibrary(f.context,libraryOptions(f,{npm:async()=>{throw Error('npm exited with code 1');}})),/npm exited with code 1/);
 assert.deepEqual(await fs.readFile(path.join(f.config,'toolchain.json')),before);
 assert.equal((await toolchainDescriptor(f.context)).root,legacy,'builds still read the older copy, every file in place');
 assert.deepEqual(await fs.readdir(path.join(f.config,'toolchains')),[],'the failed install leaves no folder of its own');
 const root=await installLibrary(f.context,libraryOptions(f,{log:line=>lines.push(line)}));
 const descriptor=JSON.parse(await fs.readFile(path.join(f.config,'toolchain.json'),'utf8'));
 assert.match(descriptor.root,/^toolchains\/1\.28\.1-[0-9a-f]{8}\/library$/);assert.equal(path.join(f.config,descriptor.root),root);
 assert.equal((await toolchainDescriptor(f.context)).root,root,'builds read the new copy, every file checked');
 const kept=lines.find(line=>line.startsWith('Kept the older packaging library copy toolchain '));
 assert.ok(kept,lines.join('\n'));
 if(held.pid)assert.match(kept,new RegExp(`PID ${held.pid}\\b`),'Windows names the program holding the file');
 await held.release();
 await pruneLibraries(f.context);
 await assert.rejects(fs.stat(legacy),{code:'ENOENT'});
 assert.equal(JSON.parse(await fs.readFile(path.join(f.config,'installed.json'),'utf8')).retired,undefined);
});

test('the next install recovers a toolchain folder an in-place replace left half deleted',async t=>{
 const f=await fixture(t),record=await readyTools(f);
 // What the failed in-place replace left: only the native module a process held, so every toolchain check failed.
 const legacy=await olderInstall(f,record,[[LIBRARY.module,libraryModule('old')],[LIBRARY.notice,'Apache License 2.0'],[NATIVE,'native module']]);
 for(const file of [LIBRARY.module,LIBRARY.notice])await fs.rm(path.join(legacy,file));
 await assert.rejects(toolchainDescriptor(f.context),/inventory is incomplete/);
 const root=await installLibrary(f.context,libraryOptions(f));
 assert.equal((await toolchainDescriptor(f.context)).root,root);
 await assert.rejects(fs.stat(legacy),{code:'ENOENT'},'the half-deleted folder goes with the install, with nothing deleted by hand');
});

test('builds keep the verified copy through a cancelled install and use a new install without a restart',async t=>{
 const f=await fixture(t);await readyTools(f);
 const first=await installLibrary(f.context,libraryOptions(f,{label:'first'}));
 assert.equal((await loadToolchain(f.context)).library.label,'first');
 const descriptor=await fs.readFile(path.join(f.config,'toolchain.json')),stop=new AbortController();
 await assert.rejects(installLibrary(f.context,libraryOptions(f,{signal:stop.signal,npm:async(_args,{cwd})=>{await writeLibrary(cwd,'cancelled');stop.abort();}})),/Cancelled/);
 assert.deepEqual(await fs.readFile(path.join(f.config,'toolchain.json')),descriptor,'a cancelled install leaves the description builds read');
 assert.equal((await loadToolchain(f.context)).library.label,'first');
 assert.deepEqual(await fs.readdir(path.join(f.config,'toolchains')),[path.basename(path.dirname(first))],'and no folder of its own');
 await installLibrary(f.context,libraryOptions(f,{label:'second'}));
 assert.equal((await loadToolchain(f.context)).library.label,'second','the next build uses the new copy in the same process');
 assert.ok(await fs.stat(first),'the copy this process loaded stays for a later process to remove');
});

test('a warm-up folder that stays in use is left for later instead of holding the install',{timeout:60000},async t=>{
 if(process.platform!=='win32'&&process.getuid?.()===0)return t.skip('root deletes files from read-only folders');
 const f=await fixture(t);await readyTools(f);const lines=[];
 // A folder an earlier warm-up left, with a file still held a few folders down, as a Gradle process can hold one.
 const held=await holdFile(t,path.join(f.config,'tools','.warmup-earlier','mobile','app','build','holder.exe'));
 const root=await installLibrary(f.context,libraryOptions(f,{log:line=>lines.push(line)}));
 assert.equal((await toolchainDescriptor(f.context)).root,root);
 const left=lines.find(line=>line.startsWith('Left the temporary folder .warmup-earlier '));
 assert.ok(left,lines.join('\n'));
 if(held.pid)assert.match(left,new RegExp(`PID ${held.pid}\\b`),'Windows names the program holding the file');
});

test('the icon server closes even while a client keeps its connection busy',async()=>{
 const {serveIcon}=await import('../src/packager.mjs');
 const net=await import('node:net');
 const icon=await serveIcon(Buffer.from('89504e470d0a1a0a0000000000000000','hex'));
 // Like the packaging library's HTTP client: the connection stays open and is never read to its end.
 const {port}=new URL(icon.url);const socket=net.connect(Number(port),'127.0.0.1');
 await new Promise(resolve=>socket.once('connect',resolve));socket.write(['GET /icon.png HTTP/1.1','Host: 127.0.0.1','Connection: keep-alive','','GET /icon.png HTTP/1.1','Host: 127.0.0.1',''].join(String.fromCharCode(13,10)));
 socket.pause();await new Promise(r=>setTimeout(r,100));
 const closed=await Promise.race([icon.close().then(()=>true),new Promise(r=>setTimeout(()=>r(false),2000))]);
 socket.destroy();
 assert.equal(closed,true,'close() must not wait for a busy kept-alive connection');
});

