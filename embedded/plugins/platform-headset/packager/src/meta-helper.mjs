import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {plain,read} from './ownership.mjs';
import {download} from './download.mjs';

/** Meta's Android Browser Helper, under the Meta Platform Technologies SDK License. Never committed: fetched from this pinned address and digest. */
export const META_HELPER=Object.freeze({
 version:'2.5.0',size:74909,
 url:'https://repo.maven.apache.org/maven2/com/meta/androidbrowserhelper/androidbrowserhelper/2.5.0/androidbrowserhelper-2.5.0.aar',
 sha256:'a0e883795b12f079241c1db52226f47cd6bd27fc74e849454f4eff4d80380cac',
 license:'https://developer.oculus.com/licenses/oculussdk/',
});
// An aar added as a file brings no dependencies of its own; these are the versions XR Build Dev and the offline cache share.
export const META_HELPER_DEPENDENCIES=Object.freeze([
 'org.jetbrains.kotlin:kotlin-bom:1.8.22','org.jetbrains.kotlinx:kotlinx-coroutines-bom:1.7.3','androidx.annotation:annotation:1.9.1',
 'androidx.core:core:1.17.0','androidx.appcompat:appcompat:1.7.0','com.google.guava:guava:33.4.8-android','androidx.browser:browser:1.10.0',
]);
export const metaHelperDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
const exists=file=>fs.lstat(file).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});

const helperFile=dir=>path.join(dir,`androidbrowserhelper-${META_HELPER.version}.aar`);

/** The one cache-only check: the handle for the copy in `dir` when its bytes match the pin, otherwise null. Never downloads or repairs. */
export async function verifiedMetaHelper(dir){
 try{await plain(dir,true);}catch{return null;}
 const file=helperFile(dir);
 if(!await exists(file))return null;
 try{if(metaHelperDigest(await read(file,META_HELPER.size))!==META_HELPER.sha256)return null;}catch{return null;}
 return {file,sha256:META_HELPER.sha256};
}

/** Setup's installer: keeps a verified copy and downloads when none is there. A copy that is present but fails the pin is refused and left for the person to remove. */
export async function metaHelper(dir,{log,signal,fetchImpl=globalThis.fetch}){
 // Before anything is created: a linked or shared parent must stop the installer, not be written through.
 await plain(dir,true);
 const kept=await verifiedMetaHelper(dir);if(kept)return kept;
 const file=helperFile(dir);
 if(await exists(file))throw Error("Meta's Android Browser Helper does not match its pin");
 await fs.mkdir(dir,{recursive:true});await plain(dir);
 const staging=path.join(dir,'.helper-'+randomUUID());
 try{log(`Downloading Meta's Android Browser Helper ${META_HELPER.version}`);await download(META_HELPER.url,staging,{expected:META_HELPER.sha256,size:META_HELPER.size,log:()=>{},fetchImpl,signal});await fs.rename(staging,file);}
 finally{await fs.rm(staging,{force:true});}
 const verified=await verifiedMetaHelper(dir);
 if(!verified)throw Error("Meta's Android Browser Helper does not match its pin");
 return verified;
}
