import path from 'node:path';
import {read} from './ownership.mjs';
import {identityState} from './identity-lifecycle.mjs';
/** Folder holding identities: the selected workspace's signing folder, or the development store's entries. */
export function signingRoot(paths){
 if(paths.signingRoot)return paths.signingRoot;
 if(paths.devStore){if(paths.devStore.problem)throw Error(paths.devStore.problem);return paths.devStore.entries;}
 return path.join(paths.config,'signing');
}
/** True when the development store has no identity for this app yet (explicit Build creates one). */
export function developmentAbsent(paths,packageId){return !!paths.devStore&&!paths.signingRoot&&!paths.devStore.problem&&!paths.devStore.entryName(packageId);}
export function signingDir(paths,packageId){
 const root=signingRoot(paths);
 if(paths.devStore&&!paths.signingRoot){const name=paths.devStore.entryName(packageId);if(!name)throw Error(signingGuidance(packageId,paths));return path.join(root,name);}
 return path.join(root,packageId);
}
export function signingGuidance(packageId,paths){
 if(paths?.devStore&&!paths.signingRoot)return paths.devStore.problem??`No development signing identity exists for ${packageId} yet; Build creates one in the development identity store (keys/dev of the original XR Build home).`;
 return `Headset signing is not set up for config/plugins/platform-headset/signing/${packageId}/ (selected workspace). Preserve existing files; restore the original android.keystore and secret.json (alias/password). See the Headset README.`;
}
export async function signingStep(paths,packageId){
 const step={id:'signing',label:'App signing identity',installable:false};
 try{await identityState(paths,packageId);return{...step,state:'ready'};}
 catch(error){return{...step,state:'blocked',detail:error.message?.startsWith('Headset signing operation is active')||paths.devStore?error.message:`Preserve config/plugins/platform-headset/signing/${packageId}/. Restore original identity; see README.`};}
}
export async function signingKey(paths,packageId){
 const dir=signingDir(paths,packageId),keystore=path.join(dir,'android.keystore');
 // Never generate/adopt a different identity when a key/secret is missing, partial or foreign.
 let bytes;try{bytes=await read(keystore,8*1024*1024);}catch(e){if(e.code==='ENOENT')throw Error(signingGuidance(packageId,paths));throw e;}
 if(!bytes.length)throw Error('Existing headset signing keystore is empty');
 let secret;try{secret=JSON.parse(await read(path.join(dir,'secret.json')));}catch{throw Error(signingGuidance(packageId,paths)+' Existing signing secret is missing, invalid or unsafe; preserve it.');}
 if(!/^[a-z][a-z0-9_-]{0,63}$/.test(secret.alias)||typeof secret.password!=='string'||!secret.password||secret.password.length>256)throw Error('Existing headset signing secret is invalid');
 return{keystore,alias:secret.alias,password:secret.password};
}
export async function redacting(secret,fn){try{return await fn();}catch(e){const scrub=s=>String(s??'').split(secret).join('***');throw Error(scrub(e?.message)+(e?.stderr?'\n'+scrub(e.stderr):''));}}
