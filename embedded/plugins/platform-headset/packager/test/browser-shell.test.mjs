import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {test} from 'node:test';
import {createHeadsetProject} from '../src/headset-project.mjs';import {contentSource} from '../src/content-source.mjs';
import {installLauncher} from '../src/launcher-helper.mjs';import {loadToolchain} from '../src/toolchain.mjs';import {buildApk} from '../src/mobile-build.mjs';
const exec=promisify(execFile),hash=b=>createHash('sha256').update(b).digest('hex');
/** Resolve the manifest's actual resource references, not an unrelated same-value string in the APK. */
function decodedMetadata(manifest,resources,name) {
 const strings=new Map([...resources.matchAll(/^\s*resource (0x[0-9a-f]+) string\/[^\r\n]+\r?\n\s+\(\) "([^"\r\n]*)"/gm)].map(m=>[m[1],m[2]]));
 const quoted=name.split('.').join('[.]');
 const references=[...manifest.matchAll(new RegExp(String.raw`:name\([^)]*\)="${quoted}"[^\r\n]*\r?\n\s+A: [^\r\n]*:value\([^)]*\)=@(0x[0-9a-f]+)`,'g'))];
 return references.map(m=>{assert.ok(strings.has(m[1]),'manifest resource must resolve to a decoded default string');return strings.get(m[1]);});
}
async function scratch(t) {const base=process.env.XRB_TEST_ROOT??path.resolve('.artifacts');await fs.mkdir(base,{recursive:true});const root=await fs.mkdtemp(path.join(base,'browser-shell-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
test('helper acquisition requires explicit consent and rejects changed download bytes',async t=>{
 let fetched=false;await assert.rejects(installLauncher({}, {acceptTerms:false,log(){},fetchImpl:()=>{fetched=true;}}),/license/);assert.equal(fetched,false);
 const root=await scratch(t),core=path.join(root,'core'),workspace=path.join(root,'user'),sourceRoot=path.join(core,'embedded/plugins/platform-headset');await fs.mkdir(sourceRoot,{recursive:true});
 const config=path.join(workspace,'config/plugins/platform-headset');
 await assert.rejects(installLauncher({core,workspace,plugin:{id:'platform-headset',sourceRoot},config:{file:path.join(config,'config.json')}},{acceptTerms:true,log(){},fetchImpl:async()=>new Response('changed')}),/SHA-256 mismatch/);
 await assert.rejects(fs.access(path.join(config,'tools/launcher/browser-helper.aar')));
});
test('one shell composes all four content and mode declarations without a WebView fallback',async t=>{
 const root=await scratch(t);
 for(const embed of [true,false])for(const mode of ['immersive','framed']) {
  const dir=path.join(root,String(embed)+'-'+mode);await createHeadsetProject(dir,{packageId:'com.example.fixture',title:'Fixture',version:'1.0.0',versionCode:10000,startMode:mode,content:contentSource(embed,'https://example.test/apps/fixture/'),assets:{built:{files:{'app/index.html':'fixture'}}}},Buffer.from('test-only-template-placeholder'));
  const manifest=await fs.readFile(path.join(dir,'app/src/main/AndroidManifest.xml'),'utf8');assert.ok(manifest.includes('com.oculus.intent.category.'+(mode==='immersive'?'VR':'2D')));assert.equal(manifest.includes('.LocalService'),embed);
  assert.match(await fs.readFile(path.join(dir,'app/src/main/java/com/example/fixture/LauncherActivity.java'),'utf8'),/addFlags\(Intent.FLAG_ACTIVITY_NEW_TASK\)/);
  const java=await fs.readFile(path.join(dir,'app/src/main/java/com/example/fixture/BrowserActivity.java'),'utf8');assert.match(java,/getFallbackStrategy/);assert.doesNotMatch(java,/CUSTOM_TAB_FALLBACK_STRATEGY|WebViewFallback/);
  assert.equal((await fs.readFile(path.join(dir,'app/src/main/java/com/example/fixture/AppLaunch.java'),'utf8')).includes('LocalService.ready'),embed);
 }
});
// Opt-in native artifact lane, never discovers tools, installs an app, invokes device tools or uses a personal identity.
test('actual signed matrix APKs contain the correct binary manifests and compiled launcher route',{skip:!process.env.XRB_TEST_HEADSET_CONFIG,timeout:600000},async t=>{
 const root=await scratch(t),config=process.env.XRB_TEST_HEADSET_CONFIG,workspace=path.resolve(config,'../../..'),core=process.env.XRB_CORE??process.cwd();
 const context={core,workspace,plugin:{id:'platform-headset',sourceRoot:path.join(core,'embedded/plugins/platform-headset')},config:{file:path.join(config,'config.json'),values:JSON.parse(await fs.readFile(path.join(config,'config.json'),'utf8'))}};
 const tools=await loadToolchain(context),bin=path.join(tools.jdkPath,'bin'),suffix=process.platform==='win32'?'.exe':'',key=path.join(root,'fixture.keystore');
 await exec(path.join(bin,'keytool'+suffix),['-genkeypair','-keystore',key,'-alias','fixture','-storepass','fixture-only','-keypass','fixture-only','-dname','CN=Local Fixture','-keyalg','RSA','-validity','30','-noprompt']);
 const builtRoot=path.join(root,'built'),sourceRoot=path.join(root,'source');await fs.mkdir(path.join(builtRoot,'app'),{recursive:true});await fs.mkdir(sourceRoot);const html='<html>matrix fixture</html>',source='export const fixture=true;';
 await fs.writeFile(path.join(builtRoot,'app/index.html'),html);await fs.writeFile(path.join(sourceRoot,'main.js'),source);
 const aapt=path.join(tools.sdkPath,'build-tools/36.1.0/aapt2'+suffix);
 for(const embed of [true,false])for(const mode of ['immersive','framed']) {
  const projectDir=path.join(root,String(embed)+'-'+mode),assets={built:{root:builtRoot,files:embed?{'app/index.html':hash(html)}:{}},source:{root:sourceRoot,files:{'main.js':hash(source)}}};
  const apk=await buildApk({projectDir,cacheDir:path.join(root,'gradle'),packageId:'com.example.matrix',title:'Matrix fixture',version:'1.0.0',versionCode:10000,embed,startMode:mode,content:contentSource(embed,'https://example.test/apps/fixture/'),assets,keystore:key,alias:'fixture',password:'fixture-only',log(){}},tools);
  const {stdout:manifest}=await exec(aapt,['dump','xmltree',apk,'--file','AndroidManifest.xml']);const {stdout:resources}=await exec(aapt,['dump','resources',apk]);
  assert.ok(manifest.includes('com.oculus.intent.category.'+(mode==='immersive'?'VR':'2D')));assert.equal(manifest.includes('.LocalService'),embed);
  assert.deepEqual(decodedMetadata(manifest,resources,'horizonos.pwa.APP_MODE'),[mode==='immersive'?'immersive':'2D',mode==='immersive'?'immersive':'2D']);
  assert.deepEqual(decodedMetadata(manifest,resources,'app.content.SOURCE'),[embed?'bundled':'published']);
  assert.deepEqual(decodedMetadata(manifest,resources,'android.support.customtabs.trusted.DEFAULT_URL'),[embed?'http://localhost/':'https://example.test/apps/fixture/?app-xr='+(mode==='immersive'?'enter':'framed')]);
  const classes=path.join(projectDir,'app/build/intermediates/javac/release/compileReleaseJavaWithJavac/classes');
  const {stdout:bytecode}=await exec(path.join(bin,'javap'+suffix),['-c','-classpath',classes,'com.example.matrix.LauncherActivity']);
  assert.ok(bytecode.includes(mode==='immersive'?'com.oculus.browser.WebXRCustomTabActivity':'com.google.android.apps.chrome.IntentDispatcher'));
  assert.ok(bytecode.includes('268435456')&&bytecode.includes('addFlags'),'compiled adapter satisfies the helper NEW_TASK lifecycle contract');
 }
 t.diagnostic('Four real offline Gradle builds, test-only signing and AAPT2 binary-manifest/resource readback passed. No device action or rendering certification.');
});
