// Local-development identities only. Atomic directory publication preserves update continuity.
// Never repair a partial identity. Crash leftovers block explicitly; there is no timed lock takeover.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {plain,read} from './ownership.mjs';
import {developmentAbsent,signingDir,signingKey,signingGuidance,signingRoot} from './signing.mjs';
import {privateProcess} from './private-process.mjs';
import {privateStorage} from './private-storage.mjs';
import {ignoreSigningStorage} from './signing-ignore.mjs';
const helper=fileURLToPath(new URL('./SigningIdentity.java',import.meta.url));
const stat=async file=>fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const busy=()=>Error('Headset signing operation is active or was interrupted. Preserve signing storage; stop its owner and check the operation lock before retrying.');
export const identityLock=(paths,id)=>path.join(signingRoot(paths),'.control',id+'.lock');
export async function identityState(paths,id){
 if(!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(id))throw Error('Invalid headset package ID');
 signingRoot(paths);// an unavailable development store refuses here, never falling back to sandbox signing
 const mayGenerate=paths.devStore&&!paths.signingRoot?await paths.devStore.generationAllowed(id):true;
 if(developmentAbsent(paths,id)){if(await stat(identityLock(paths,id)))throw busy();return 'absent';}
 const dir=signingDir(paths,id),root=path.dirname(dir);
 await plain(dir,true);
 if(await stat(identityLock(paths,id))||await stat(path.join(dir,'operation.lock')))throw busy();
 if(await stat(root))for(const name of await fs.readdir(root))if(name.startsWith('.'+id+'.preparing-'))throw busy();
 if(!await stat(dir)){
  if(!mayGenerate)throw Error('Committed development signing identity is missing. Preserve keys/dev and restore the original identity from a private backup; do not generate a replacement. An explicit identity reset loses installed-app update continuity.');
  return 'absent';
 }
 await signingKey(paths,id);return 'complete';
}
export function credentialInput(key){
 const password=Buffer.from(key.password),alias=Buffer.from(key.alias),a=Buffer.alloc(4),b=Buffer.alloc(4);a.writeUInt32BE(password.length);b.writeUInt32BE(alias.length);return Buffer.concat([a,password,b,alias]);
}
export async function verifyIdentity(paths,id,toolchain,{run=privateProcess,restrict=privateStorage,signal}={}){
 const key=await signingKey(paths,id),dir=signingDir(paths,id),secret=path.join(dir,'secret.json');
 await restrict(dir);await restrict(key.keystore);await restrict(secret);
 const keyBefore=await read(key.keystore,8*1024*1024),secretBefore=await read(secret),input=credentialInput(key);
 try{await run(path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java'),[helper,'verify',key.keystore],{input,signal});}
 catch{throw Error(signingGuidance(id,paths)+' Existing signing identity is invalid or does not match; preserve it.');}
 finally{input.fill(0);}
 if(!(await read(key.keystore,8*1024*1024)).equals(keyBefore)||!(await read(secret)).equals(secretBefore))throw Error('Headset signing identity changed during verification');
 return key;
}
async function privateDir(dir,restrict){
 await plain(dir,true);
 if(!await stat(dir)){await fs.mkdir(dir,{mode:0o700});await restrict(dir,{create:true});}
 else await restrict(dir);
}
export async function ensureIdentity(paths,id,toolchain,{log=()=>{},signal,run=privateProcess,restrict=privateStorage,beforePublish}={}){
 const initial=await identityState(paths,id);
 // The development store protects itself from Git (local exclude, never a tracked file); a workspace gets its ignore.
 if(paths.devStore)await paths.devStore.protect();else await ignoreSigningStorage(paths);
 if(initial==='complete'){await verifyIdentity(paths,id,toolchain,{run,restrict,signal});if(paths.devStore)await paths.devStore.commit(id);return false;}
 // Explicit Build only: bind this app to its development entry (reusing an existing one) before generating.
 if(developmentAbsent(paths,id))await paths.devStore.allocate(id);
 const dir=signingDir(paths,id),root=path.dirname(dir);
 if(!paths.devStore){await fs.mkdir(paths.config,{recursive:true});await plain(paths.config);}
 await privateDir(root,restrict);
 const control=path.join(root,'.control');await privateDir(control,restrict);
 const lock=identityLock(paths,id);let handle;
 try{handle=await fs.open(lock,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw busy();throw e;}
 const lockStat=await handle.stat();
 let generation,ownStat;
 try{
  await handle.writeFile(JSON.stringify({pid:process.pid,operation:randomUUID()}));await handle.sync();
  // Recheck under lock without treating our own lock as interruption.
  await plain(dir,true);
  if(await stat(dir)){await verifyIdentity(paths,id,toolchain,{run,restrict,signal});if(paths.devStore)await paths.devStore.commit(id);return false;}
  if(paths.devStore&&!await paths.devStore.generationAllowed(id))throw Error('Committed development signing identity is missing. Preserve keys/dev and restore the original store from a private backup; do not generate a replacement.');
  for(const name of await fs.readdir(root))if(name.startsWith('.'+id+'.preparing-'))throw busy();
  signal?.throwIfAborted();
  generation=path.join(root,'.'+id+'.preparing-'+randomUUID());
  await fs.mkdir(generation,{mode:0o700});ownStat=await fs.lstat(generation);await restrict(generation,{create:true});
  const key={keystore:path.join(generation,'android.keystore'),alias:'mobile',password:randomBytes(32).toString('base64url')};
  const input=Buffer.from(key.password+'\n'+key.password+'\n\n');
  try{await run(path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'keytool.exe':'keytool'),['-genkeypair','-storetype','JKS','-keystore',key.keystore,'-alias',key.alias,'-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Local development app'],{input,signal});}finally{input.fill(0);}
  // DACL inheritance does not set owner: an elevated token can default new files to the administrators group.
  // Normalize only this generation's new files; never adopt or change an existing identity.
  await restrict(key.keystore,{create:true});
  const secretFile=path.join(generation,'secret.json'),secret=await fs.open(secretFile,'wx',0o600);
  try{await restrict(secretFile,{create:true});await secret.writeFile(JSON.stringify({alias:key.alias,password:key.password})+'\n');await secret.sync();}finally{await secret.close();}
  const keyHandle=await fs.open(key.keystore,'r+');try{await keyHandle.sync();}finally{await keyHandle.close();}
  // Validate through the same bounded reader, privately, using a generation-local config root.
  const tempPaths={...paths,signingRoot:root};
  const tempId=path.basename(generation);
  await verifyIdentity(tempPaths,tempId,toolchain,{run,restrict,signal});
  signal?.throwIfAborted();await beforePublish?.(generation,dir);
  await plain(dir,true);if(await stat(dir))throw Error('Headset signing destination appeared; preserve it and retry');
  // JDK move has no REPLACE_EXISTING (Node rename may replace an empty destination on POSIX).
  await run(path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java'),[helper,'publish',generation,dir],{signal});
  generation=undefined;
  if(paths.devStore)await paths.devStore.commit(id);
  log(`Local signing identity created for ${id}.`);
  // Development identities are named only by purpose: no store path, entry or key detail reaches the job log.
  log(paths.devStore?'Development signing identity is kept in the development identity store; it survives sandbox refresh and cleanup.':`Signing identity: ${dir}. Keep a private backup of android.keystore and secret.json.`);
  return true;
 }finally{
  try{
   if(generation&&ownStat){
    const current=await stat(generation);if(current?.ino!==ownStat.ino||current.dev!==ownStat.dev)throw busy();
    await plain(generation);
    for(const name of await fs.readdir(generation)){if(!['android.keystore','secret.json'].includes(name))throw busy();await plain(path.join(generation,name));}
    await fs.rm(generation,{recursive:true});
   }
  }finally{
   await handle.close();const current=await stat(lock);if(current?.ino===lockStat.ino&&current.dev===lockStat.dev)await fs.unlink(lock);
  }
 }
}
