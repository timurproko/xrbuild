import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {META_HELPER} from './meta-helper.mjs';
import {contextPaths,inside,plain,read,relative} from './ownership.mjs';
import {ANDROID_SDK,GRADLE,JDK,LIBRARY,PLATFORM_TOOLS,installedAndroidSdk,installedGradle,installedJdk,installedMetaHelper,installedPlatformTools,installedSdkAdb,installedTools,libraryLoaded,libraryRoot} from './install.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex'),loaded=new Map();
/**
 * Every library file's identity (size, change time, file id): cheap to read, and any edit, replacement or addition
 * changes it. A full hash check that passed records it, so status checks can confirm 'unchanged' in well under a
 * second; builds always hash every file.
 */
async function inventorySignature(root,files){const h=createHash('sha256');for(const f of files){const st=await fs.lstat(path.join(root,f.path));if(!st.isFile()||st.nlink!==1)throw Error('Headset toolchain file changed');h.update(`${f.path}\0${st.size}\0${st.mtimeMs}\0${st.ino}\n`);}return h.digest('hex');}
const VERIFIED='toolchain.verified.json';
export async function toolchainDescriptor(context,{quick=false}={}){
 const paths=await contextPaths(context);
 if(context.config.values.toolchainConfigured!==true)throw Error('Headset toolchain is not configured: run Headset setup from the Build tab, or add your own toolchain.json to config/plugins/platform-headset and set toolchainConfigured to true in its config.json');
 // Up to 30000 inventoried files: the description is megabytes, not the 64 KB default for small config files.
 const bytes=await read(path.join(paths.config,relative(context.config.values.toolchainFile)),8*1024*1024),d=JSON.parse(bytes);
 let url;try{url=new URL(d.source?.url);}catch{throw Error('Headset toolchain requires public source provenance');}
 if(d.version!==1||d.reviewed!==true||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||typeof d.source.version!=='string'||!d.source.version||!d.source.license||!d.source.license.trim()||!/^([a-f0-9]{64})$/.test(d.source.sha256))throw Error('Headset toolchain requires reviewed version/hash/license provenance');
 const root=libraryRoot(paths.config,d),module=relative(d.module),notice=relative(d.source.notice);
 if(!Array.isArray(d.files)||!d.files.length||d.files.length>30000)throw Error('Headset toolchain needs a bounded complete file inventory');
 const expected=new Map();for(const f of d.files){const file=relative(f.path);if(expected.has(file)||!/^([a-f0-9]{64})$/.test(f.sha256)||file.split('/').some(p=>['.git','.env'].includes(p)))throw Error('Invalid headset toolchain inventory');expected.set(file,f.sha256);}
 if(!expected.has(module)||!expected.has(notice))throw Error('Toolchain entry and retained license notice must be inventoried');
 const verified=path.join(paths.config,VERIFIED),fingerprint=digest(bytes);
 if(quick){try{const v=JSON.parse(await fs.readFile(verified,'utf8'));if(v.fingerprint===fingerprint&&v.signature===await inventorySignature(root,d.files))return{...d,root,module:path.join(root,module),fingerprint,paths};}catch{}}
 const actual=[];async function walk(dir,prefix=''){await plain(dir);for(const e of await fs.readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,full=path.join(dir,e.name);await plain(full);if(e.isDirectory())await walk(full,rel+'/');else{if(!expected.has(rel))throw Error('Uninventoried headset toolchain file');actual.push(rel);if(actual.length>30000||digest(await read(full,64*1024*1024))!==expected.get(rel))throw Error('Headset toolchain file digest changed');}}}
 await walk(root);if(actual.length!==expected.size)throw Error('Headset toolchain inventory is incomplete');
 try{await fs.writeFile(verified,JSON.stringify({fingerprint,signature:await inventorySignature(root,d.files)}));}catch{}
 if(!(await read(path.join(root,notice),1024*1024)).length)throw Error('Headset toolchain license notice is empty');
 for(const key of ['jdkPath','sdkPath','gradleCommand'])if(typeof d[key]!=='string'||!path.isAbsolute(d[key])||!inside(path.parse(d[key]).root,d[key]))throw Error('Headset native tools must have explicit absolute paths');
 await plain(d.jdkPath);await plain(d.sdkPath);await plain(d.gradleCommand);
 // Optional read-only Gradle dependency cache (filled by the checklist) that lets --offline builds resolve plugins.
 if(d.gradleReadOnlyCache!==undefined){if(typeof d.gradleReadOnlyCache!=='string'||!path.isAbsolute(d.gradleReadOnlyCache))throw Error('Headset Gradle cache must be an explicit absolute path');await plain(d.gradleReadOnlyCache);}
 if(/[&|<>^%!"\r\n]/.test(d.gradleCommand))throw Error('Headset build command contains shell metacharacters');
 if(!d.manifestOptions||Array.isArray(d.manifestOptions)||typeof d.manifestOptions!=='object')throw Error('Explicit headset runtime manifest options are required');
 const reserved=new Set(['__proto__','prototype','constructor','packageId','host','name','launcherName','startUrl','fullScopeUrl','iconUrl','signingKey','appVersion','appVersionCode','generatorApp','features','shortcuts','fingerprints']);
 if(Object.keys(d.manifestOptions).length>32||Object.entries(d.manifestOptions).some(([k,v])=>reserved.has(k)||!/^\w{1,80}$/.test(k)||!['boolean','string','number'].includes(typeof v)||typeof v==='string'&&v.length>256||typeof v==='number'&&!Number.isFinite(v)))throw Error('Unsafe headset manifest option');
 return{...d,root,module:path.join(root,module),fingerprint:digest(bytes),paths};
}
/**
 * What XR Build Dev's signature check runs on: the JDK's java and the SDK's apksigner, taken from the user's toolchain file
 * or the checklist's own install. It never reads the Packaging library, so a half-installed library cannot switch off
 * automatic entry. The check itself is unchanged.
 */
export async function signatureTools(context){
 let d=null;
 try{if(context.config.values.toolchainConfigured===true){const paths=await contextPaths(context);d=JSON.parse(await read(path.join(paths.config,relative(context.config.values.toolchainFile)),8*1024*1024));}}catch{}
 const explicit=async p=>{if(typeof p!=='string'||!path.isAbsolute(p)||!inside(path.parse(p).root,p))return null;try{await plain(p);return p;}catch{return null;}};
 const jdkPath=await explicit(d?.jdkPath)??(await installedJdk(context))?.path,sdkPath=await explicit(d?.sdkPath)??(await installedAndroidSdk(context))?.path;
 if(!jdkPath||!sdkPath)throw Error(`${!jdkPath?'Java JDK':'Android SDK'} is not installed (Headset setup)`);
 return{jdkPath,sdkPath};
}
export async function loadToolchain(context){
 const d=await toolchainDescriptor(context),previous=loaded.get(d.module);if(previous&&previous!==d.fingerprint)throw Error('Headset toolchain changed after execution; restart the panel');
 const module=await import(pathToFileURL(d.module).href),library=module.default??module;
 if(!['JdkHelper','AndroidSdkTools','TwaManifest','TwaGenerator','KeyTool'].every(k=>typeof library[k]==='function'||typeof library[k]==='object'))throw Error('Configured headset library has an incompatible build API');
 loaded.set(d.module,d.fingerprint);libraryLoaded(d.root);return{...d,library};
}
/** Read-only per-tool status for the setup checklist: each configured path is checked on its own, the library through the full descriptor review. */
export async function toolchainSteps(context,{verify}={}){
 let d=null;
 try{if(context.config.values.toolchainConfigured===true){const paths=await contextPaths(context);d=JSON.parse(await read(path.join(paths.config,relative(context.config.values.toolchainFile))));}}catch{}
 const present=async p=>typeof p==='string'&&path.isAbsolute(p)&&await plain(p).then(()=>true,()=>false);
 let library=null;try{library=await toolchainDescriptor(context,{quick:true});}catch{}
 const recorded=await installedTools(context),receipt=recorded.library;
 // A tool this checklist recorded at another version than it pins is older: it counts as missing and its row offers
 // Update. A record without a version, or a tool a hand-made descriptor names instead, is kept as it is.
 const older=(item,version,used)=>typeof item?.version==='string'&&item.version!==version&&(used===undefined||used===item.path||used===item.command);
 // A hand-made descriptor can coexist with an old Setup receipt. Only the matching managed install needs this refresh.
 const managed=!!library&&context.config.values.toolchainFile==='toolchain.json'&&receipt?.path===library.root
  &&library.module===path.join(library.root,LIBRARY.module)&&library.gradleReadOnlyCache===(receipt.readOnlyCache??path.join(library.paths.config,'tools','gradle-ro-cache'));
 const sameTools=managed&&library.jdkPath===recorded.jdk?.path&&library.sdkPath===recorded.androidSdk?.path&&library.gradleCommand===recorded.gradle?.command;
 const staleCache=sameTools&&receipt.version===library.source.version&&receipt.metaHelper!==META_HELPER.version;
 const update={jdk:older(recorded.jdk,JDK.version,d?.jdkPath),'android-sdk':older(recorded.androidSdk,ANDROID_SDK.version,d?.sdkPath),gradle:older(recorded.gradle,GRADLE.version,d?.gradleCommand),
  'meta-helper':older(recorded.metaHelper,META_HELPER.version),library:managed&&(staleCache||older(receipt,LIBRARY.version))};
 const ready={jdk:!update.jdk&&(await present(d?.jdkPath)||!!await installedJdk(context)),'android-sdk':!update['android-sdk']&&(await present(d?.sdkPath)||!!await installedAndroidSdk(context)),
  gradle:!update.gradle&&(await present(d?.gradleCommand)||!!await installedGradle(context)),library:!!library&&!update.library};
 const updated=(step,version)=>update[step.id]?{...step,update:true,detail:`Needs update to ${version}`}:step;
 // Installable rows carry their upstream license; the checklist asks before downloading.
 const jdk=updated({id:'jdk',label:'Java JDK',installable:process.platform==='win32',termsUrl:JDK.license,detail:`Eclipse Temurin ${JDK.version}, about ${Math.round(JDK.size/1048576)} MB`},JDK.version);
 // The SDK's package manager runs on the JDK, so it installs only once the JDK is ready.
 const jdkReady=!!await installedJdk(context),sdkInstallable=process.platform==='win32'&&jdkReady;
 const sdk=updated({id:'android-sdk',label:'Android SDK',installable:sdkInstallable,...(sdkInstallable?{termsUrl:ANDROID_SDK.license}:{}),detail:jdkReady?`CLI tools ${ANDROID_SDK.version}, platform tools, build tools ${ANDROID_SDK.buildTools} and Android 16, about ${Math.round(ANDROID_SDK.installedSize/1048576)} MB`:'Install Java JDK first'},ANDROID_SDK.version);
 const gradle=updated({id:'gradle',label:'Gradle',installable:sdkInstallable,...(sdkInstallable?{termsUrl:GRADLE.license}:{}),detail:jdkReady?`Gradle ${GRADLE.version}, about ${Math.round(GRADLE.size/1048576)} MB`:'Install Java JDK first'},GRADLE.version);
 const helperInstalled=!!await installedMetaHelper(context,{verify});
 ready['meta-helper']=helperInstalled;
 const toolsReady=ready.jdk&&ready['android-sdk']&&ready.gradle,libraryInstallable=process.platform==='win32'&&toolsReady&&helperInstalled;
 const helperStep=updated({id:'meta-helper',label:"Meta's Android Browser Helper",installable:process.platform==='win32',termsUrl:META_HELPER.license,detail:`Version ${META_HELPER.version}, about ${Math.round(META_HELPER.size/1024)} KB; packaged apps carry it so Meta's browser opens them immersive. Meta Platform Technologies SDK License`},META_HELPER.version);
 const libraryDetail=!toolsReady?'Install Java JDK, Android SDK and Gradle first':!helperInstalled?"Install Meta's Android Browser Helper first":staleCache?"Refresh the offline build cache for Meta's Android Browser Helper":update.library?`Needs update to ${LIBRARY.version}`:`Bubblewrap core ${LIBRARY.version} and offline caches for published apps, about ${Math.round(LIBRARY.installedSize/1048576)} MB plus build dependencies`;
 const libraryStep={id:'library',label:'Packaging library',installable:libraryInstallable,...(libraryInstallable?{termsUrl:LIBRARY.license}:{}),...(update.library?{update:true}:{}),detail:libraryDetail};
 // The panel runs this step's adb, else the Android SDK's (headset-adb.ts pinnedAdb); either one makes the step ready.
 const platformToolsRecord=await installedPlatformTools(context);
 update['platform-tools']=!!platformToolsRecord&&older(platformToolsRecord,PLATFORM_TOOLS.version);
 const platformTools=updated({id:'platform-tools',label:'Android platform-tools (adb)',installable:process.platform==='win32',termsUrl:PLATFORM_TOOLS.license,detail:`Platform-Tools ${PLATFORM_TOOLS.version}, about ${Math.round(PLATFORM_TOOLS.size/1048576)} MB; runs apps on a Quest over USB or Wi-Fi without publishing`},PLATFORM_TOOLS.version);
 ready['platform-tools']=platformToolsRecord?!update['platform-tools']:await installedSdkAdb(context);
 return[jdk,sdk,gradle,helperStep,libraryStep,platformTools].map(step=>({...step,state:ready[step.id]?'ready':'missing'}));
}
