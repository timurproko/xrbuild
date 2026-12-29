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
const helperFile=(dir,pin)=>path.join(dir,`androidbrowserhelper-${pin.version}.aar`);
const pinError=()=>Error("Meta's Android Browser Helper does not match its pin");
const sameEntry=(a,b)=>a?.dev===b?.dev&&a?.ino===b?.ino;

async function destination(file){
 await plain(file,true);
 const stat=await fs.lstat(file).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
 if(stat&&(!stat.isFile()||stat.nlink!==1))throw Error('The headset helper must be a regular, unlinked file');
 return stat;
}

async function matchesPin(file,pin){
 const bytes=await read(file,pin.size);
 return bytes.length===pin.size&&metaHelperDigest(bytes)===pin.sha256;
}

export async function verifiedMetaHelper(dir,pin=META_HELPER){
 const file=helperFile(dir,pin);
 try{if(await matchesPin(file,pin))return {file,sha256:pin.sha256};}catch{return null;}
 return null;
}

export async function metaHelper(dir,{log,signal,repair=false,fetchImpl=globalThis.fetch},pin=META_HELPER){
 const file=helperFile(dir,pin),before=await destination(file);
 const kept=await verifiedMetaHelper(dir,pin);if(kept)return kept;
 if(before&&!repair)throw pinError();
 signal?.throwIfAborted();
 await fs.mkdir(dir,{recursive:true});await plain(dir);
 const folder=await fs.lstat(dir);
 const staging=path.join(dir,'.helper-'+randomUUID());
 const ownedFolder=async()=>{
  await plain(dir);
  return sameEntry(folder,await fs.lstat(dir));
 };
 try{
  log(`${before?'Repairing':'Downloading'} Meta's Android Browser Helper ${pin.version}`);
  await download(pin.url,staging,{expected:pin.sha256,size:pin.size,log:()=>{},fetchImpl,signal});
  if(!await matchesPin(staging,pin))throw pinError();
  // The download can outlive a change to the path. Do not promote over a new entry or through an unsafe parent.
  if(!await ownedFolder())throw Error('The headset helper path changed during download');
  const after=await destination(file);
  if(!sameEntry(before,after)||before?.ctimeMs!==after?.ctimeMs||before?.mtimeMs!==after?.mtimeMs||before?.size!==after?.size){
   throw Error('The headset helper path changed during download');
  }
  signal?.throwIfAborted();
  await fs.rename(staging,file);
 }finally{
  if(await ownedFolder().catch(()=>false)&&await plain(staging,true).then(()=>true,()=>false))await fs.rm(staging,{force:true});
 }
 const verified=await verifiedMetaHelper(dir,pin);
 if(!verified)throw pinError();
 return verified;
}
