import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {certificateFingerprint,signApk} from '../src/apk-signing.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {ensureIdentity} from '../src/identity-lifecycle.mjs';
import {signingKey} from '../src/signing.mjs';
import {privateProcess} from '../src/private-process.mjs';
import {ANDROID_SDK} from '../src/install.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function fixture(t){
 assert.ok(process.env.XRB_TEST_ROOT);return temporaryDirectory(t,{prefix:'signer'});
}
test('actual signer call uses fixed helper and binary stdin, never passwords in process arguments',async t=>{
 const root=await fixture(t),toolchain={jdkPath:path.join(root,'jdk'),sdkPath:path.join(root,'sdk')};
 for(const file of [path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java'),path.join(toolchain.sdkPath,'build-tools',ANDROID_SDK.buildTools,'lib/apksigner.jar')]){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'synthetic tool');}
 const o={keystore:path.join(root,'key'),alias:'mobile',password:'synthetic\npassword unicode ö',aligned:path.join(root,'aligned.apk'),signed:path.join(root,'signed.apk')},calls=[];
 await signApk(o,toolchain,async(command,args,options)=>{
  assert.ok(!JSON.stringify({command,args,env:options.env}).includes(o.password));
  if(args.includes('sign')){const size=options.input.readUInt32BE();assert.equal(options.input.toString('utf8',4,4+size),o.password);}
  calls.push(args);
 });assert.equal(calls.length,2);assert.ok(calls[0].includes('sign'));assert.ok(calls[1].includes('verify'));
});
test('the requested asset association uses the actual disposable signing certificate',async t=>{
 const root=await fixture(t),execute=promisify(execFile);
 let home=process.env.XRB_TEST_JDK||process.env.JAVA_HOME;
 if(!home){const {stderr}=await execute('java',['-XshowSettings:properties','-version']);home=stderr.match(/^\s*java\.home\s*=\s*(.+)$/m)?.[1].trim();}
 assert.ok(home,'a JDK is required to check the signing certificate');
 const keytool=path.join(home,'bin',process.platform==='win32'?'keytool.exe':'keytool'),keystore=path.join(root,'disposable.p12');
 const env={...process.env,XRB_TEST_STORE_PASSWORD:'disposable-test-password'};
 await execute(keytool,['-genkeypair','-alias','mobile','-keystore',keystore,'-storetype','PKCS12','-storepass:env','XRB_TEST_STORE_PASSWORD','-keypass:env','XRB_TEST_STORE_PASSWORD','-dname','CN=Embedded package test','-keyalg','RSA','-validity','1','-noprompt'],{env});
 const {stdout}=await execute(keytool,['-exportcert','-alias','mobile','-keystore',keystore,'-storepass:env','XRB_TEST_STORE_PASSWORD'],{env,encoding:'buffer'});
 const expected=createHash('sha256').update(stdout).digest('hex').toUpperCase().match(/../g).join(':');
 const actual=await certificateFingerprint({keystore,alias:'mobile',password:env.XRB_TEST_STORE_PASSWORD},{jdkPath:home},path.join(root,'certificate.der'));
 assert.equal(actual,expected);
});

test('real disposable APK is signed and verified through private stdin with provisioned tools',{skip:!process.env.XRB_TEST_JDK||!process.env.XRB_TEST_SDK},async t=>{
 const root=await fixture(t),paths={workspace:root,config:path.join(root,'config')};await fs.mkdir(paths.config);
 const toolchain={jdkPath:process.env.XRB_TEST_JDK,sdkPath:process.env.XRB_TEST_SDK},id='com.example.synthetic';
 await ensureIdentity(paths,id,toolchain);const key=await signingKey(paths,id);
 const manifest=path.join(root,'AndroidManifest.xml'),aligned=path.join(root,'unsigned.apk'),signed=path.join(root,'signed.apk');
 await fs.writeFile(manifest,'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.example.synthetic" android:versionCode="1" android:versionName="1.0"><uses-sdk android:minSdkVersion="23" android:targetSdkVersion="36"/><application android:hasCode="false" android:label="Synthetic"/></manifest>');
 await privateProcess(path.join(toolchain.sdkPath,'build-tools',ANDROID_SDK.buildTools,process.platform==='win32'?'aapt2.exe':'aapt2'),['link','--manifest',manifest,'-I',path.join(toolchain.sdkPath,'platforms/android-36/android.jar'),'-o',aligned]);
 let calls=0;
 await signApk({...key,aligned,signed},toolchain,async(command,args,options)=>{
  calls++;assert.ok(!JSON.stringify({command,args,env:options.env}).includes(key.password));return privateProcess(command,args,options);
 });assert.equal(calls,2);assert.ok((await fs.stat(signed)).size>0);
 const bytes=await fs.readFile(signed);assert.equal(bytes.includes(Buffer.from(key.password)),false);assert.equal(bytes.includes(Buffer.from(await fs.readFile(path.join(paths.config,'signing',id,'secret.json')))),false);
 const fingerprint=await certificateFingerprint(key,toolchain,path.join(root,'certificate.der'));
 const java=path.join(toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java');
 const jar=path.join(toolchain.sdkPath,'build-tools',ANDROID_SDK.buildTools,'lib','apksigner.jar');
 const {stdout}=await promisify(execFile)(java,['-jar',jar,'verify','--print-certs',signed]);
 const digest=stdout.match(/^Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})\s*$/im)?.[1];
 assert.ok(digest,'signed APK reports a certificate digest');
 assert.equal(fingerprint,digest.toUpperCase().match(/../g).join(':'));
 await assert.rejects(fs.access(path.join(root,'certificate.der')));
});
