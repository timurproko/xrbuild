import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {contextPaths,inside,locked,read,writable} from './ownership.mjs';
import {identityErrors,versionCode} from './identity.mjs';
import {RUN_DECLARATION} from './run-declaration.mjs';
import {signingDir,signingKey,signingStep,signingGuidance,redacting} from './signing.mjs';
import {loadToolchain,signatureTools,toolchainDescriptor,toolchainSteps} from './toolchain.mjs';
import {installAndroidSdk,installGradle,installJdk,installLibrary,installMetaHelper,installPlatformTools,installedMetaHelper,pruneLibraries} from './install.mjs';
import {buildApk,embeddedPort} from './mobile-build.mjs';
import {ensureIdentity} from './identity-lifecycle.mjs';
import {signingHelper} from './apk-signing.mjs';
import {verifyApkAssets} from './apk-assets.mjs';
import {developmentRuntime} from './dev-runtime.mjs';
const helperSetupRequired="Meta's Android Browser Helper is missing or fails its pin; use Headset Setup to install or repair it";
export function launcherRoute(value){
 if(typeof value!=='string'||!value)throw Error('Publish the WebXR app or select a publisher before building its headset package');
 if(/[%\\\s]/.test(value))throw Error('The WebXR launch URL must be a clean HTTPS route');
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname.includes('%'))throw Error('The WebXR launch URL must be a clean HTTPS route');
 if(!u.pathname.endsWith('/'))u.pathname+='/';return{url:u.href,host:u.host,scopePath:u.pathname};
}
export async function serveIcon(icon){
 const server=http.createServer((req,res)=>{if(req.method!=='GET'||req.url!=='/icon.png'){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':'image/png','cache-control':'no-store'}).end(icon);});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return{url:`http://127.0.0.1:${server.address().port}/icon.png`,close:()=>new Promise((resolve,reject)=>{server.close(e=>e?reject(e):resolve());/* a keep-alive client would otherwise hold close() open forever */server.closeAllConnections();})};
}
export async function createPackager(context,dependencies={}){
 const paths=await contextPaths(context),load=dependencies.loadToolchain??loadToolchain,build=dependencies.buildApk??buildApk;
 return{
  name:'headset',label:'Headset',target:'webxr',needs:{built:true,source:true},run:RUN_DECLARATION,
  developmentRuntime:developmentRuntime(()=>load(context),{signatureTools:()=>signatureTools(context)}),
  identityFields:[{key:'id',label:'Package ID',kind:'text',required:true,fixed:true,hidden:true,deriveStyle:'package',prefix:'com.xrbuild.',hint:'Updates require the same package ID and signing key'},{key:'title',label:'Title',kind:'text',required:true},{key:'version',label:'Version',kind:'version',required:true}],
  validate:identityErrors,
  async setupStatus(o){
   const steps=await toolchainSteps(context,{verify:dependencies.verifyMetaHelper});
   // Without an app, setup can still check an installed tool step. App readiness also needs its identity.
   if(o?.identity){
    const invalid=identityErrors(o.identity).find(error=>error.field==='id');if(invalid)return{state:'unavailable',reason:invalid.message,steps};
    const signing=await signingStep(paths,o.identity.id);steps.push(signing);
    if(signing.state!=='ready')return{state:'setup-required',steps,reason:signing.detail?.startsWith('Headset signing operation is active')?signing.detail:signingGuidance(o.identity.id)};
   }
   if(steps.every(step=>step.state==='ready'))return{state:'ready',steps};
   return{state:'setup-required',steps,reason:'Headset builds need a reviewed Android toolchain: run Headset setup from the Build tab, or add your own toolchain.json to config/plugins/platform-headset and set toolchainConfigured to true in its config.json.'};
  },
  async setup(o){if(o.step==='platform-tools'){if(!o.acceptTerms)throw Error('Accept the Android SDK license before installing');await installPlatformTools(context,{log:o.log,signal:o.signal});return;}if(o.step==='meta-helper'){if(!o.acceptTerms)throw Error('Accept the Meta Platform Technologies SDK License before installing');await installMetaHelper(context,{log:o.log,signal:o.signal,metaHelper:dependencies.metaHelper});return;}if(o.step==='library'){if(!o.acceptTerms)throw Error('Accept the packaging library license before installing');await installLibrary(context,{log:o.log,signal:o.signal,buildApk,serveIcon,verifyMetaHelper:dependencies.verifyMetaHelper,saveConfig:async values=>{const file=context.config.file;let current={};try{current=JSON.parse(await fs.readFile(file,'utf8'));}catch{}await fs.writeFile(file,JSON.stringify({...current,...values},null,2)+'\n');Object.assign(context.config.values,values);}});return;}if(o.step==='gradle'){if(!o.acceptTerms)throw Error('Accept the Gradle license before installing');await installGradle(context,{log:o.log,signal:o.signal});return;}if(o.step==='android-sdk'){if(!o.acceptTerms)throw Error('Accept the Android SDK license before installing');await installAndroidSdk(context,{log:o.log,signal:o.signal});return;}if(o.step==='jdk'){if(!o.acceptTerms)throw Error('Accept the JDK license before installing');await installJdk(context,{log:o.log,signal:o.signal});return;}if(!o.acceptTerms)throw Error('Review the external toolchain licenses before setup');await toolchainDescriptor(context);o.log('Configured headset toolchain verified; no tools or keys installed');},
  async prepareBuild({identity,log,signal}){
   const errors=identityErrors(identity);if(errors.length)throw Error(errors.map(e=>e.message).join('; '));
   // Cache-only digest check shared with Setup, so a confirmed replacement refuses before the previous APK is removed.
   if(!await installedMetaHelper(context,{verify:dependencies.verifyMetaHelper}))throw Error(helperSetupRequired);
   const toolchain=await load(context);
   // Older packaging library copies a restart released go now; one still in use stays for a later build.
   await pruneLibraries(context,log).catch(()=>{});
   await (dependencies.ensureIdentity??ensureIdentity)(paths,identity.id,toolchain,{log,signal});
  },
  async prepare(o){
   if(!o.built||!o.source)throw Error('Headset requires pipeline-verified built and source trees');
   const {identity,launchUrl,iconColor,embed}=o.project;
   const assets={source:o.source,...(embed===true?{built:o.built}:{})};
   const errors=identityErrors(identity);if(errors.length)throw Error(errors.map(e=>e.message).join('; '));
   const id=identity.id,port=embeddedPort(id),launch=embed===true?{url:`http://localhost:${port}/`,host:`localhost:${port}`,scopePath:'/'}:launcherRoute(launchUrl);
   const toolchain=await load(context),version=identity.version??'0.1.0';
   const out=await writable(paths,o.out);
   for(const tree of[o.built,o.source])if(inside(tree.root,out)||inside(out,tree.root))throw Error('Headset output aliases a verified input');
   const recordedHelper=await installedMetaHelper(context,{verify:dependencies.verifyMetaHelper});if(!recordedHelper)throw Error(helperSetupRequired);const helper=recordedHelper.helper;
   const key=await signingKey(paths,id),keyBefore=await read(key.keystore,8*1024*1024),secretFile=path.join(signingDir(paths,id),'secret.json'),secretBefore=await read(secretFile);
   const lock=path.join(signingDir(paths,id),'operation.lock');
   // Only the reviewed native operation sees these resources. Build receives no key, password,
   // toolchain paths, source options, command, or callback accepting caller-controlled arguments.
   const defaultIcon=o.built.files['app-icon.png']?null:(await import(pathToFileURL(context.pluginApi??process.env.XRB_PLUGIN_API??path.join(paths.core,'packages/plugin-api/index.ts')).href)).defaultIcon(512,iconColor);
   const work=path.join(out,'.headset-work',id,'g-'+randomUUID());
   return{packageHeadset:{reads:[...(inside(out,helper.file)?[]:[helper.file]),signingHelper,...(embed===true?[fileURLToPath(new URL('./embedded/',import.meta.url))]:[]),toolchain.root,toolchain.jdkPath,toolchain.sdkPath,toolchain.gradleCommand,toolchain.gradleReadOnlyCache,key.keystore,secretFile].filter(Boolean),locks:[lock],subprocesses:true,
    async run(){return redacting(key.password,()=>locked(lock,async()=>{
     if(!(await read(key.keystore,8*1024*1024)).equals(keyBefore)||!(await read(secretFile)).equals(secretBefore))throw Error('Headset signing identity changed before build');
     await fs.mkdir(path.dirname(work),{recursive:true});await fs.mkdir(work);
     const receipt=path.join(work,'receipt.json');await fs.writeFile(receipt,JSON.stringify({state:'building',id,version}));
     try{
      const icon=defaultIcon??await read(path.join(o.built.root,'app-icon.png'),8*1024*1024);
      if(icon.length<24||icon.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('Headset icon must be PNG');
      const local=await serveIcon(icon);let apk;
      try{apk=await build({projectDir:path.join(work,'mobile'),cacheDir:path.join(out,'.headset-cache','gradle'),packageId:id,title:identity.title,iconBytes:icon,host:launch.host,scopePath:launch.scopePath,iconUrl:local.url,metaHelper:helper,version,versionCode:versionCode(version),assets,embedded:embed===true,...key,signal:o.signal,log:m=>o.log(String(m).split(key.password).join('***'))},toolchain);}finally{await local.close();}
      if(!inside(work,path.resolve(apk)))throw Error('Headset toolchain output escaped its generation');
      const bytes=await read(apk,256*1024*1024);if(!bytes.length)throw Error('Headset toolchain produced an empty package');
      verifyApkAssets(bytes,assets);
      if(!(await read(key.keystore,8*1024*1024)).equals(keyBefore)||!(await read(secretFile)).equals(secretBefore))throw Error('Headset signing identity changed during build');
      await fs.mkdir(out,{recursive:true});const file=path.join(out,`${id}-${version}.apk`);await fs.writeFile(file,bytes,{flag:'wx'});
      await fs.writeFile(receipt,JSON.stringify({state:'complete',id,version,file,sizeBytes:bytes.length}));o.log(`Headset package ready; canonical route: ${launch.url}`);return{file,sizeBytes:bytes.length};
     }catch(e){await fs.writeFile(receipt,JSON.stringify({state:'failed',id,version}));throw e;}
    }));}
   }};
  },
  async build(o){
   if(!o.built||!o.source||!o.tools?.packageHeadset)throw Error('Headset requires pipeline-verified inputs and its prepared tool capability');
   return o.tools.packageHeadset();
  },
 };
}
