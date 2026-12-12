// The library's convenience signer can put passwords in arguments. Feed a fixed JDK helper on private stdin.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {plain} from './ownership.mjs';
import {privateProcess} from './private-process.mjs';
import {credentialInput} from './identity-lifecycle.mjs';
import {ANDROID_SDK} from './install.mjs';
export const signingHelper=fileURLToPath(new URL('./SigningIdentity.java',import.meta.url));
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
