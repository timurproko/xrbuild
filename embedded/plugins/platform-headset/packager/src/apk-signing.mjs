// The library's convenience signer can put passwords in arguments. Feed a fixed JDK helper on private stdin.
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {plain} from './ownership.mjs';
import {privateProcess} from './private-process.mjs';
import {credentialInput} from './identity-lifecycle.mjs';
import {ANDROID_SDK} from './install.mjs';
export const signingHelper=fileURLToPath(new URL('./SigningIdentity.java',import.meta.url));
export async function certificateFingerprint({keystore,alias,password,signal},toolchain,file,run=privateProcess){
 const java=path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java');
 const input=credentialInput({alias,password});
 try{
  await run(java,[signingHelper,'certificate',keystore,file],{input,signal});
  const bytes=await fs.readFile(file);
  if(!bytes.length||bytes.length>65536)throw Error('Invalid headset signing certificate');
  return createHash('sha256').update(bytes).digest('hex').toUpperCase().match(/../g).join(':');
 }finally{input.fill(0);await fs.rm(file,{force:true});}
}
export async function signApk({keystore,alias,password,aligned,signed,signal},toolchain,run=privateProcess){
 const java=path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java');
 const signer=path.join(toolchain.sdkPath,'build-tools',ANDROID_SDK.buildTools,'lib','apksigner.jar');
 await plain(java);await plain(signer);await plain(signingHelper);
 const input=credentialInput({alias,password});
 try{
  await run(java,['--class-path',signer,signingHelper,'sign',keystore,aligned,signed],{input,signal});
  await run(java,['-jar',signer,'verify',signed],{signal});
 }finally{input.fill(0);}
}
