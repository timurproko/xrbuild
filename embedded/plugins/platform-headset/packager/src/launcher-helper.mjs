import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {contextPaths,plain,read} from './ownership.mjs';
export const LAUNCHER_HELPER=Object.freeze({
 version:'2.5.0',
 url:'https://repo.maven.apache.org/maven2/com/meta/androidbrowserhelper/androidbrowserhelper/2.5.0/androidbrowserhelper-2.5.0.aar',
 sha256:'a0e883795b12f079241c1db52226f47cd6bd27fc74e849454f4eff4d80380cac',
 license:'https://developer.oculus.com/licenses/oculussdk/',
});
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function launcherArtifact(context) {
 const {config}=await contextPaths(context),root=path.join(config,'tools','launcher'),file=path.join(root,'browser-helper.aar');
 try {
  const receipt=JSON.parse(await read(path.join(root,'consent.json')));
  if(receipt.version!==LAUNCHER_HELPER.version||receipt.license!==LAUNCHER_HELPER.license||receipt.accepted!==true||digest(await read(file,4*1024*1024))!==LAUNCHER_HELPER.sha256)throw Error('Changed helper');
  return file;
 } catch {throw Error('Launcher helper is missing or changed; install the Launcher helper setup step after reviewing its SDK license');}
}
export async function installLauncher(context,{acceptTerms,log,signal,fetchImpl=fetch}) {
 if(acceptTerms!==true)throw Error('Review and accept the launcher SDK license before installing');
 const {config}=await contextPaths(context),root=path.join(config,'tools','launcher');await plain(root,true);
 log('Downloading the explicitly accepted launcher helper '+LAUNCHER_HELPER.version);
 const response=await fetchImpl(LAUNCHER_HELPER.url,{signal});if(!response.ok)throw Error('Launcher helper download failed: '+response.status);
 const chunks=[];let size=0;for await(const chunk of response.body) {size+=chunk.length;if(size>4*1024*1024)throw Error('Launcher helper exceeds size limit');chunks.push(chunk);}
 const bytes=Buffer.concat(chunks);if(digest(bytes)!==LAUNCHER_HELPER.sha256)throw Error('Launcher helper SHA-256 mismatch');
 signal?.throwIfAborted();await fs.mkdir(root,{recursive:true});const temp=path.join(root,'download-'+randomUUID());
 try {await fs.writeFile(temp,bytes,{flag:'wx'});await fs.rename(temp,path.join(root,'browser-helper.aar'));await fs.writeFile(path.join(root,'consent.json'),JSON.stringify({version:LAUNCHER_HELPER.version,url:LAUNCHER_HELPER.url,sha256:LAUNCHER_HELPER.sha256,license:LAUNCHER_HELPER.license,accepted:true})+'\n');}
 finally{await fs.rm(temp,{force:true});}
 log('Launcher helper verified; SDK license acceptance recorded in this workspace only.');return launcherArtifact(context);
}
