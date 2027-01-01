import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {redacting} from './signing.mjs';
import {plain,read} from './ownership.mjs';
import {createHash} from 'node:crypto';
import {assetInventory,verifyApkAssets} from './apk-assets.mjs';
import {certificateFingerprint,signApk} from './apk-signing.mjs';
import {stopChild} from './private-process.mjs';
import {META_HELPER_DEPENDENCIES,metaHelperDigest} from './meta-helper.mjs';

// Nonempty so the Gradle asset merger does not restore its default dot/underscore filters.
// This pattern matches only '.', which cannot be an inventoried filename.
export const ASSET_IGNORE_PATTERN='!.';
export async function configureAssetPackaging(projectDir){
 const candidates=[];
 for(const name of ['build.gradle','build.gradle.kts']){
  const file=path.join(projectDir,'app',name);
  try{await read(file,1024*1024);candidates.push(file);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 if(candidates.length!==1)throw Error('Headset generated project needs exactly one app Gradle build file');
 await fs.appendFile(candidates[0],`\n// Preserve the complete verified source inventory, including dot and underscore paths.\nandroid {\n    aaptOptions {\n        ignoreAssetsPattern = "${ASSET_IGNORE_PATTERN}"\n    }\n}\n`);
}

export async function embedAssets(projectDir,assets){
 const root=path.join(projectDir,'app/src/main');
 for(const [name,{tree,relative,hash}] of assetInventory(assets)){
  const bytes=await read(path.join(tree.root,relative),256*1024*1024);
  if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Verified headset asset changed');
  const target=path.join(root,...name.split('/'));await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes,{flag:'wx'});
 }
}

const META_HELPER_FILE='androidbrowserhelper-meta.aar';
async function patchOnce(file,pattern,replacement){
 const text=await fs.readFile(file,'utf8'),matches=text.match(new RegExp(pattern.source,pattern.flags.replace('g','')+'g'))??[];
 if(matches.length!==1)throw Error(`Headset generated project changed shape: ${path.basename(file)} needs exactly one ${pattern}`);
 await fs.writeFile(file,text.replace(pattern,match=>typeof replacement==='function'?replacement(match):replacement));
}
/**
 * Meta's browser opens a packaged app in its immersive WebXR tab only for apps built on Meta's fork of the Android
 * Browser Helper, marked horizonos.pwa.APP_MODE=immersive and listed under the VR launcher category. The generator
 * writes Google's helper, so the generated project is switched to Meta's before Gradle runs. Each edit must match
 * exactly once so a generator update fails the build instead of silently producing a flat app.
 */
export async function useMetaLauncher(projectDir,helper,packageId){
 if(!helper?.file||!helper.sha256)throw Error('Headset packages need Meta\'s browser helper');
 const app=path.join(projectDir,'app'),main=path.join(app,'src/main'),manifest=path.join(main,'AndroidManifest.xml');
 await fs.mkdir(path.join(app,'libs'),{recursive:true});
 // helper.sha256 is the digest metaHelper() verified against the pin. The bytes checked here are the bytes Gradle compiles:
 // read once, compared, then written, never a second read of the cached file.
 const bytes=await read(helper.file,64*1024*1024);
 if(metaHelperDigest(bytes)!==helper.sha256)throw Error("Meta's Android Browser Helper changed since it was verified");
 await fs.writeFile(path.join(app,'libs',META_HELPER_FILE),bytes,{flag:'wx'});
 await patchOnce(path.join(app,'build.gradle'),/^[ \t]*implementation 'com\.google\.androidbrowserhelper:androidbrowserhelper:[^']+'[ \t]*$/m,
  [`implementation files('libs/${META_HELPER_FILE}')`,...META_HELPER_DEPENDENCIES.map(d=>`implementation '${d}'`)].join('\n    '));
 await patchOnce(manifest,/<meta-data android:name="android\.support\.customtabs\.trusted\.DEFAULT_URL"/,
  '<meta-data android:name="horizonos.pwa.APP_MODE" android:value="immersive" />\n            <meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL"');
 await patchOnce(manifest,/<category android:name="android\.intent\.category\.LAUNCHER" \/>/,
  '<category android:name="android.intent.category.LAUNCHER" />\n                <category android:name="com.oculus.intent.category.VR" />');
 for(const file of [manifest,...['LauncherActivity','DelegationService'].map(name=>path.join(main,'java',...packageId.split('.'),name+'.java'))]){
  const text=await fs.readFile(file,'utf8');
  if(!text.includes('com.google.androidbrowserhelper.'))throw Error(`Headset generated project changed shape: ${path.basename(file)} names no browser helper class`);
  await fs.writeFile(file,text.replaceAll('com.google.androidbrowserhelper.','com.meta.androidbrowserhelper.'));
 }
}
export function embeddedPort(packageId){
 return 20000+Number(BigInt('0x'+createHash('sha256').update(packageId).digest('hex'))%20000n);
}
// INTERNET: Android refuses every socket, loopback included, to an app without it, so the localhost server cannot start.
// Hand tracking is optional, as in XR Build Dev, so an app that uses hands can get them.
const EMBEDDED_DECLARATIONS=['<uses-permission android:name="android.permission.INTERNET"/>','<uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>','<uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE"/>','<uses-permission android:name="com.oculus.permission.HAND_TRACKING"/>','<uses-feature android:name="android.hardware.vr.headtracking" android:version="1" android:required="false"/>','<uses-feature android:name="oculus.software.handtracking" android:required="false"/>'].join('');
export async function useEmbeddedLauncher(projectDir,packageId,port,fingerprint){
 const main=path.join(projectDir,'app/src/main'),manifest=path.join(main,'AndroidManifest.xml');
 const java=path.join(main,'java',...packageId.split('.'));
 for(const name of ['EmbeddedServer','EmbeddedService','EmbeddedLauncher']){
  const source=await fs.readFile(fileURLToPath(new URL(`./embedded/${name}.java`,import.meta.url)),'utf8');
  await fs.writeFile(path.join(java,`${name}.java`),source.replaceAll('__PACKAGE__',packageId).replaceAll('__PORT__',String(port)),{flag:'wx'});
 }
 await fs.mkdir(path.join(main,'res/xml'),{recursive:true});
 await fs.writeFile(path.join(main,'res/xml/embedded_network_security.xml'),'<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain>localhost</domain></domain-config></network-security-config>',{flag:'wx'});
 await fs.mkdir(path.join(main,'assets'),{recursive:true});
 const association=Buffer.from(JSON.stringify([{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:packageId,sha256_cert_fingerprints:[fingerprint]}}]));
 await fs.writeFile(path.join(main,'assets/assetlinks.json'),association,{flag:'wx'});
 await patchOnce(manifest,/<manifest\b[^>]*>/,match=>`${match}${EMBEDDED_DECLARATIONS}`);
 await patchOnce(manifest,/<application\b/, '<application android:networkSecurityConfig="@xml/embedded_network_security"');
 await patchOnce(manifest,/android:name="(?:\.\s*)?LauncherActivity"/, 'android:name=".EmbeddedLauncher"');
 await patchOnce(manifest,/<\/application>/, '<service android:name=".EmbeddedService" android:exported="false" android:stopWithTask="true" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Serve the embedded app while its browser task is open"/></service></application>');
 await patchOnce(manifest,/<meta-data android:name="android\.support\.customtabs\.trusted\.DEFAULT_URL"\s+android:value="[^"]+"\s*\/>/, `<meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL" android:value="http://localhost:${port}/?app-xr=enter" />`);
 return association;
}
export function jobLog(log,secret){const scrub=m=>String(m).split(secret).join('***');return{verbose:false,debug(){},info:m=>log(scrub(m)),warn:m=>log('warning: '+scrub(m)),error:m=>log('error: '+scrub(m)),setVerbose(){}};}
export function twaManifestData(o,options={}){return{
 ...options,packageId:o.packageId,host:o.host,name:o.title,launcherName:o.title.slice(0,12).trim(),display:'standalone',themeColor:'#000000',navigationColor:'#000000',backgroundColor:'#000000',enableNotifications:false,
 startUrl:o.scopePath+'?app-xr=enter',iconUrl:o.iconUrl,splashScreenFadeOutDuration:300,signingKey:{path:o.keystore,alias:o.alias},appVersion:o.version,appVersionCode:o.versionCode,shortcuts:[],generatorApp:'xr-build',fallbackType:'customtabs',features:{},fullScopeUrl:'https://'+o.host+o.scopePath,orientation:'landscape',fingerprints:[],
};}
async function gradle(command,dir,env,log,signal){
 signal?.throwIfAborted();
 const args=['assembleRelease','--offline','--no-daemon','--stacktrace'];
 return new Promise((resolve,reject)=>{
  const bat=/\.(bat|cmd)$/i.test(command),p=spawn(bat?'cmd.exe':command,bat?['/d','/s','/c',`"${command}" ${args.join(' ')}`]:args,{cwd:dir,env,windowsHide:true,...(bat?{windowsVerbatimArguments:true}:{})});
  const tail=[];for(const stream of[p.stdout,p.stderr])stream.on('data',bytes=>{const text=String(bytes).slice(-8192);tail.push(text);if(tail.length>10)tail.shift();log(text);});
  const stop=()=>stopChild(p);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
  p.once('error',reject);p.once('close',code=>{signal?.removeEventListener('abort',stop);code===0&&!signal?.aborted?resolve():reject(Error(signal?.aborted?'Headset build cancelled':'Headset offline build failed ('+code+'):\n'+tail.join('')));});
 });
}
export async function buildApk(o,toolchain,runGradle=gradle,runSigner=signApk){
 const c=toolchain.library,env={};for(const key of ['SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','ComSpec'])if(process.env[key])env[key]=process.env[key];
 env.PATH=[path.join(toolchain.jdkPath,'bin'),path.join(env.SystemRoot??env.SYSTEMROOT??env.WINDIR??'C:/Windows','System32')].join(path.delimiter);
 env.JAVA_HOME=toolchain.jdkPath;env.ANDROID_HOME=toolchain.sdkPath;env.GRADLE_USER_HOME=o.cacheDir??path.join(path.dirname(o.projectDir),'gradle');
 env.ANDROID_AAPT_IGNORE=ASSET_IGNORE_PATTERN;
 if(toolchain.gradleReadOnlyCache)env.GRADLE_RO_DEP_CACHE=toolchain.gradleReadOnlyCache;
 const temp=path.join(path.dirname(o.projectDir),'temp');await plain(temp,true);await fs.mkdir(temp,{recursive:true});env.TEMP=temp;env.TMP=temp;
 await plain(env.GRADLE_USER_HOME,true);await fs.mkdir(env.GRADLE_USER_HOME,{recursive:true});
 const proc=Object.create(process);Object.defineProperty(proc,'env',{value:env});
 const config={jdkPath:toolchain.jdkPath,androidSdkPath:toolchain.sdkPath},log=jobLog(o.log,o.password);
 return redacting(o.password,async()=>{
  const jdk=new c.JdkHelper(proc,config),sdk=await c.AndroidSdkTools.create(proc,config,jdk,log);
  if(!await sdk.checkBuildTools())throw Error('Required mobile build tools are missing; provision them explicitly (no automatic downloads)');
  await plain(o.projectDir,true);await fs.mkdir(o.projectDir); // exclusive generation, never rm/reset a caller directory
  const manifest=new c.TwaManifest(twaManifestData(o,toolchain.manifestOptions));
  await fs.writeFile(path.join(o.projectDir,'twa-manifest.json'),JSON.stringify(manifest.toJson(),null,2)+'\n',{flag:'wx'});
  await new c.TwaGenerator().createTwaProject(o.projectDir,manifest,log);
  await useMetaLauncher(o.projectDir,o.metaHelper,o.packageId);
  if(o.embedded){
   const fingerprint=await certificateFingerprint(o,toolchain,path.join(temp,'certificate.der'));
   o.assets.association=await useEmbeddedLauncher(o.projectDir,o.packageId,embeddedPort(o.packageId),fingerprint);
  }
  await embedAssets(o.projectDir,o.assets);
  await configureAssetPackaging(o.projectDir);
  await runGradle(toolchain.gradleCommand,o.projectDir,env,m=>log.info(m),o.signal);
  const unsigned=path.join(o.projectDir,'app/build/outputs/apk/release/app-release-unsigned.apk'),aligned=path.join(o.projectDir,'app-release-unsigned-aligned.apk'),signed=path.join(o.projectDir,'app-release-signed.apk');
  await read(unsigned,256*1024*1024);await sdk.zipalign(`"${unsigned}"`,`"${aligned}"`);
  await runSigner({...o,aligned,signed},toolchain);await plain(signed);
  verifyApkAssets(await read(signed,256*1024*1024),o.assets);return signed;
 });
}
