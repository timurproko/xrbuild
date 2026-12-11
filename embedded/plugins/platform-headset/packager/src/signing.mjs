import path from 'node:path';
import {read} from './ownership.mjs';
import {identityState} from './identity-lifecycle.mjs';
export function signingDir(paths,packageId){return path.join(paths.config,'signing',packageId);}
export function signingGuidance(packageId){
 return `Headset signing is not set up for config/plugins/platform-headset/signing/${packageId}/ (selected workspace). Preserve existing files; restore the original android.keystore and secret.json (alias/password). See the Headset README.`;
}
export async function signingStep(paths,packageId){
 const step={id:'signing',label:'App signing identity',installable:false};
 try{await identityState(paths,packageId);return{...step,state:'ready'};}
 catch(error){return{...step,state:'blocked',detail:error.message?.startsWith('Headset signing operation is active')?error.message:`Preserve config/plugins/platform-headset/signing/${packageId}/. Restore original identity; see README.`};}
}
export async function signingKey(paths,packageId){
 const dir=signingDir(paths,packageId),keystore=path.join(dir,'android.keystore');
 // Never generate/adopt a different identity when a key/secret is missing, partial or foreign.
 let bytes;try{bytes=await read(keystore,8*1024*1024);}catch(e){if(e.code==='ENOENT')throw Error(signingGuidance(packageId));throw e;}
 if(!bytes.length)throw Error('Existing headset signing keystore is empty');
 let secret;try{secret=JSON.parse(await read(path.join(dir,'secret.json')));}catch{throw Error(signingGuidance(packageId)+' Existing signing secret is missing, invalid or unsafe; preserve it.');}
 if(!/^[a-z][a-z0-9_-]{0,63}$/.test(secret.alias)||typeof secret.password!=='string'||!secret.password||secret.password.length>256)throw Error('Existing headset signing secret is invalid');
 return{keystore,alias:secret.alias,password:secret.password};
}
export async function redacting(secret,fn){try{return await fn();}catch(e){const scrub=s=>String(s??'').split(secret).join('***');throw Error(scrub(e?.message)+(e?.stderr?'\n'+scrub(e.stderr):''));}}
