import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {ensureIdentity,identityState,identityLock,verifyIdentity} from '../src/identity-lifecycle.mjs';
import {privateStorage} from '../src/private-storage.mjs';
import {privateProcess} from '../src/private-process.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function fixture(t){
 assert.ok(process.env.XRB_TEST_ROOT,'Set XRB_TEST_ROOT to disposable task storage');
 const root=await temporaryDirectory(t,{prefix:'identity'}),paths={workspace:root,config:path.join(root,'config')};await fs.mkdir(paths.config);
 const id='com.example.synthetic',dir=path.join(paths.config,'signing',id),toolchain={jdkPath:process.env.XRB_TEST_JDK??path.join(root,'jdk')},calls=[];
 const run=async(command,args,o={})=>{
  calls.push({command,args:[...args],input:Buffer.from(o.input??'')});o.signal?.throwIfAborted();
  if(args.includes('-genkeypair')){const password=o.input.toString().split('\n')[0];await fs.writeFile(args[args.indexOf('-keystore')+1],JSON.stringify({password,alias:'mobile'}),{mode:0o600});}
  else if(args[1]==='publish'){await assert.rejects(fs.access(args[3]));await fs.rename(args[2],args[3]);}
  else if(args[1]==='verify'){
   const length=o.input.readUInt32BE(),password=o.input.toString('utf8',4,4+length),aliasLength=o.input.readUInt32BE(4+length),alias=o.input.toString('utf8',8+length,8+length+aliasLength),key=JSON.parse(await fs.readFile(args[2]));
   if(key.password!==password||key.alias!==alias)throw Error('wrong synthetic key');
  }else assert.fail('Unexpected tool call');
 };
 return {root,paths,id,dir,toolchain,run,calls};
}
test('new files get explicit user ownership before verification, including elevated-token default owners',async t=>{
 const f=await fixture(t),owned=new Set(),created=[];
 const restrict=async(file,{create=false}={})=>{
  const st=await fs.lstat(file);if(st.isDirectory())return;
  if(create){if(path.basename(file)==='secret.json')assert.equal(st.size,0,'restrict the secret file before writing its password');owned.add(file);created.push(path.basename(file));}
  else assert.ok(owned.has(file),'fresh files may default to the elevated token group owner, not the current user');
 };
 assert.equal(await ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run,restrict}),true);
 assert.deepEqual(created.sort(),['android.keystore','secret.json']);
});

test('first identity is atomic, private, random, logged only twice and then reused unchanged',async t=>{
 const f=await fixture(t),logs=[];assert.equal(await identityState(f.paths,f.id),'absent');assert.deepEqual(await fs.readdir(f.paths.config),[]);
 assert.equal(await ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run,log:s=>logs.push(s)}),true);
 assert.equal(logs.length,2);assert.match(logs[0],/Local signing identity created for com.example.synthetic/);assert.match(logs[1],/Keep a private backup/);
 const bytes=await fs.readFile(path.join(f.dir,'secret.json')),secret=JSON.parse(bytes);assert.ok(secret.password.length>=43);assert.ok(!logs.join().includes(secret.password));
 for(const c of f.calls)assert.ok(!JSON.stringify({command:c.command,args:c.args}).includes(secret.password));
 for(const file of [f.dir,path.join(f.dir,'secret.json'),path.join(f.dir,'android.keystore')])await privateStorage(file);
 assert.equal(await ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run}),false);assert.deepEqual(await fs.readFile(path.join(f.dir,'secret.json')),bytes);
 assert.equal(f.calls.filter(c=>c.args.includes('-genkeypair')).length,1);
});
for(const state of ['empty','missing key','missing secret','malformed','password','alias','shared'])test(`existing ${state} identity is preserved, never regenerated`,async t=>{
 const f=await fixture(t);await ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run});const key=path.join(f.dir,'android.keystore'),secret=path.join(f.dir,'secret.json');
 if(state==='empty'){await fs.unlink(key);await fs.unlink(secret);}
 if(state==='missing key')await fs.unlink(key);if(state==='missing secret')await fs.unlink(secret);
 if(state==='malformed')await fs.writeFile(secret,'{bad');
 if(state==='password'||state==='alias'){const value=JSON.parse(await fs.readFile(secret));value[state]='wrong';await fs.writeFile(secret,JSON.stringify(value));}
 if(state==='shared')await fs.link(key,path.join(f.root,'shared'));
 const before=await Promise.all([key,secret].map(p=>fs.readFile(p).catch(()=>null)));
 await assert.rejects(ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run}));
 assert.deepEqual(await Promise.all([key,secret].map(p=>fs.readFile(p).catch(()=>null))),before);
 assert.equal(f.calls.filter(c=>c.args.includes('-genkeypair')).length,1);
});
test('failure, cancellation and permission refusal leave no partial final directory',async t=>{
 for(const state of ['tool failure','permissions','cancel']){
  const f=await fixture(t),controller=new AbortController();let generated=0;
  const run=async(...args)=>{await f.run(...args);if(args[1].includes('-genkeypair')){generated++;if(state==='cancel')controller.abort();else throw Error('private tool output');}};
  await assert.rejects(ensureIdentity(f.paths,f.id,f.toolchain,{run:state==='permissions'?f.run:run,restrict:state==='permissions'?async()=>{throw Error('permissions');}:privateStorage,signal:controller.signal}),error=>{
   if(state==='permissions')assert.match(error.message,/^permissions$/);
   else if(state==='tool failure')assert.match(error.message,/^private tool output$/);
   else assert.equal(controller.signal.aborted,true);
   return true;
  });
  assert.equal(generated,state==='permissions'?0:1,'the intended failure phase must actually be reached');
  await assert.rejects(fs.access(f.dir));if(state!=='permissions')assert.deepEqual((await fs.readdir(path.dirname(f.dir))).sort(),['.control']);
 }
});
test('collision, concurrent generation and interrupted locks never replace foreign state',async t=>{
 const f=await fixture(t);
 await assert.rejects(ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run,beforePublish:async()=>{
  await assert.rejects(ensureIdentity(f.paths,f.id,f.toolchain,{run:f.run}),/active or was interrupted/);
  await fs.mkdir(f.dir);await fs.writeFile(path.join(f.dir,'foreign'),'keep');
 }}),/destination appeared/);
 assert.equal(await fs.readFile(path.join(f.dir,'foreign'),'utf8'),'keep');
 await fs.rm(f.dir,{recursive:true});await fs.writeFile(identityLock(f.paths,f.id),'interrupted');
 await assert.rejects(identityState(f.paths,f.id),/interrupted/);assert.equal(await fs.readFile(identityLock(f.paths,f.id),'utf8'),'interrupted');
});
test('leftover generation is reported without automatic cleanup',async t=>{
 const f=await fixture(t);await fs.mkdir(path.dirname(f.dir),{recursive:true});const leftover=path.join(path.dirname(f.dir),'.'+f.id+'.preparing-crashed');await fs.mkdir(leftover);await fs.writeFile(path.join(leftover,'secret.json'),'synthetic sentinel');
 await assert.rejects(identityState(f.paths,f.id),/interrupted/);assert.equal(await fs.readFile(path.join(leftover,'secret.json'),'utf8'),'synthetic sentinel');
});
test('private tool errors never expose even partial echoed credentials',async()=>{
 await assert.rejects(privateProcess(process.execPath,['-e',"process.stdin.on('data',b=>{process.stderr.write(b.subarray(0,5));process.exit(2)})"],{input:Buffer.from('synthetic-password')}),e=>!e.message.includes('synth')&&/Local signing tool failed/.test(e.message));
});
test('real provisioned JDK generates and verifies a disposable identity and refuses key mismatch', {skip:!process.env.XRB_TEST_JDK},async t=>{
 const f=await fixture(t);await ensureIdentity(f.paths,f.id,f.toolchain);
 await verifyIdentity(f.paths,f.id,f.toolchain);
 const file=path.join(f.dir,'secret.json'),secret=JSON.parse(await fs.readFile(file));secret.password='synthetic-wrong-password';await fs.writeFile(file,JSON.stringify(secret));
 await assert.rejects(verifyIdentity(f.paths,f.id,f.toolchain),/invalid or does not match/);
 const from=path.join(f.root,'from'),to=path.join(f.root,'to');await fs.mkdir(from);await fs.mkdir(to);await fs.writeFile(path.join(from,'sentinel'),'keep');
 const helper=new URL('../src/SigningIdentity.java',import.meta.url);const {fileURLToPath}=await import('node:url');
 await assert.rejects(privateProcess(path.join(f.toolchain.jdkPath,'bin',process.platform==='win32'?'java.exe':'java'),[fileURLToPath(helper),'publish',from,to]));
 assert.equal(await fs.readFile(path.join(from,'sentinel'),'utf8'),'keep');assert.deepEqual(await fs.readdir(to),[]);
});
// A synthetic stand-in for the core-issued reference: entries outside the sandbox, one opaque folder per app.
function devStore(root){
 const names=new Map(),committed=new Set(),calls=[];
 return{calls,entries:path.join(root,'store','entries'),entryName:id=>names.get(id)??null,
  async allocate(id){calls.push('allocate');if(!names.has(id))names.set(id,'a1b2c3d4');return names.get(id);},
  async generationAllowed(id){return !committed.has(id);},
  async commit(id){committed.add(id);},
  async protect(){calls.push('protect');}};
}
test('development builds sign through the store entry and never inside the sandbox',async t=>{
 const f=await fixture(t),store=devStore(f.root),logs=[];await fs.mkdir(path.dirname(store.entries),{recursive:true});
 const paths={...f.paths,devStore:store};
 assert.equal(await identityState(paths,f.id),'absent');
 assert.equal(await ensureIdentity(paths,f.id,f.toolchain,{run:f.run,log:s=>logs.push(s)}),true);
 assert.deepEqual(store.calls,['protect','allocate']);
 const secret=await fs.readFile(path.join(store.entries,'a1b2c3d4','secret.json'),'utf8');
 assert.ok(JSON.parse(secret).password);
 assert.deepEqual(await fs.readdir(f.paths.config),[],'no signing folder in the sandbox config');
 await assert.rejects(fs.access(path.join(f.paths.workspace,'.gitignore')),'the sandbox workspace gets no signing ignore rule');
 assert.ok(!logs.join('\n').includes(store.entries)&&!logs.join('\n').includes('a1b2c3d4'),'logs name no store path or entry');
 // secrets never enter logs subprocess argv or artifacts: the password only travels on private stdin.
 const password=JSON.parse(secret).password;assert.ok(!logs.join('\n').includes(password));
 for(const c of f.calls)assert.ok(!JSON.stringify({command:c.command,args:c.args}).includes(password),'no password in argv');
 assert.equal(await identityState(paths,f.id),'complete');
 assert.equal(await ensureIdentity(paths,f.id,f.toolchain,{run:f.run}),false,'reused, not regenerated');
 assert.equal(f.calls.filter(c=>c.args.includes('-genkeypair')).length,1);
});
test('an uncommitted development allocation retries first generation after a tool failure',async t=>{
 const f=await fixture(t),store=devStore(f.root);await fs.mkdir(path.dirname(store.entries),{recursive:true});
 const paths={...f.paths,devStore:store};
 await assert.rejects(ensureIdentity(paths,f.id,f.toolchain,{run:async()=>{throw Error('synthetic failure');}}),/synthetic failure/);
 assert.equal(await identityState(paths,f.id),'absent');
 assert.equal(await ensureIdentity(paths,f.id,f.toolchain,{run:f.run}),true);
 await fs.rm(path.join(store.entries,store.entryName(f.id)),{recursive:true});
 await assert.rejects(ensureIdentity(paths,f.id,f.toolchain,{run:f.run}),/Committed development signing identity is missing/);
 assert.equal(f.calls.filter(c=>c.args.includes('-genkeypair')).length,1);
});
test('an unavailable development store refuses signing without a sandbox fallback',async t=>{
 const f=await fixture(t),paths={...f.paths,devStore:{problem:'Development signing is unavailable: the sandbox receipt does not bind this development identity store'}};
 await assert.rejects(identityState(paths,f.id),/Development signing is unavailable/);
 await assert.rejects(ensureIdentity(paths,f.id,f.toolchain,{run:f.run}),/Development signing is unavailable/);
 assert.deepEqual(await fs.readdir(f.paths.config),[]);
 assert.equal(f.calls.length,0);
});
