import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {createPublisher as local} from '../src/local-service.mjs';
import {createPublisher as production} from '../src/production-service.mjs';
import {reviewLegacy} from '../src/legacy-review.mjs';
import {publisherGitEnvironment} from '../src/production.mjs';
import {fixture as productionFixture,config as productionConfig} from './fixture.mjs';
const candidate=path.resolve(import.meta.dirname,'..'),core=process.env.XRB_CORE,scratch=process.env.XRB_TEST_ROOT;
if(!path.isAbsolute(core??'')||!path.isAbsolute(scratch??''))throw Error('Explicit selected core and private test scratch are required');
const {discoverPublishers}=await import(pathToFileURL(process.env.XRB_PLUGIN_API??path.join(core,'packages/plugin-api/index.ts')));
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory,onTeardown}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const meta=JSON.parse(await fs.readFile(path.join(candidate,'xrb-plugin.json'),'utf8'));
const defaults=Object.fromEntries(meta.config.map(f=>[f.key,f.default]));
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`,pub=(n=1)=>({id:id(n),slug:'demo-'+n});
async function absent(file){await assert.rejects(fs.stat(file),{code:'ENOENT'});}
async function fixture(t){const root=await temporaryDirectory(t,{prefix:'candidate'});onTeardown(t,()=>permissions(root,0o644));
  const workspace=path.join(root,'user'),configRoot=path.join(workspace,'config/plugins/publisher-webxr');await fs.mkdir(configRoot,{recursive:true});
  const context={workspace,core,plugin:{id:'publisher-webxr',key:'bundled:publisher-webxr',sourceRoot:candidate,origin:'bundled'},config:{file:path.join(configRoot,'config.json'),values:{...defaults},created:false}};
  await fs.writeFile(context.config.file,JSON.stringify({...defaults,untouched:'keep'}));const app=path.join(root,'app');await fs.mkdir(app);await fs.writeFile(path.join(app,'index.html'),'one');
  return{root,workspace,configRoot,context,app,state:path.join(workspace,'.xrb/publication/publisher-webxr/local')};
}
async function wired(t,f){let starts=0;await fs.writeFile(path.join(f.configRoot,'localhost-key.pem'),'not-a-real-private-key');await fs.writeFile(path.join(f.configRoot,'localhost-cert.pem'),'not-a-real-certificate');
  const publisher=await local(f.context,{startServer:async()=>{starts++;return{close(callback){callback();}};}});onTeardown(t,()=>publisher.close());return{publisher,starts:()=>starts};
}
async function permissions(root,mode){for(const e of await fs.readdir(root,{withFileTypes:true})){if(e.isDirectory()&&!e.isSymbolicLink())await permissions(path.join(root,e.name),mode);else if(e.isFile())await fs.chmod(path.join(root,e.name),mode);}}
async function digest(root){const result=[];async function walk(dir,prefix=''){for(const e of(await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const relative=prefix+e.name;if(e.isDirectory())await walk(path.join(dir,e.name),relative+'/');else result.push([relative,createHash('sha256').update(await fs.readFile(path.join(dir,e.name))).digest('hex')]);}}await walk(root);return JSON.stringify(result);}

test('factories keep stable IDs and do not create state, keys, listeners or configured production by discovery/status',async t=>{const f=await fixture(t),before=await digest(f.workspace);const a=await local(f.context),b=await production(f.context);assert.equal(a.name,'local-test');assert.equal(b.name,'production-web');assert.equal(b.configured,false);assert.match(b.configurationProblem,/Configure production in Settings/);assert.equal((await a.status(pub())).state,'unpublished');assert.equal((await b.status(pub())).state,'unavailable');await assert.rejects(b.publish({app:f.app,publication:pub()}),/Configure/);assert.equal(await digest(f.workspace),before);await absent(f.state);});

test('discovery accepts an absent user root without creating config or runtime state',async t=>{
  const f=await fixture(t),workspace=path.join(f.root,'missing','user');
  const context={...f.context,workspace,config:{...f.context.config,file:path.join(workspace,'config/plugins/publisher-webxr/config.json')}};
  const a=await local(context),b=await production(context);
  assert.equal((await a.status(pub())).state,'unpublished');assert.equal((await b.status(pub())).state,'unavailable');
  await absent(path.join(f.root,'missing'));
  const outside=path.join(f.root,'outside');await fs.mkdir(outside);const linked=path.join(f.root,'linked');await fs.symlink(outside,linked,'junction');
  const badWorkspace=path.join(linked,'missing');await assert.rejects(local({...context,workspace:badWorkspace,config:{...context.config,file:path.join(badWorkspace,'config/plugins/publisher-webxr/config.json')}}),/plain and unlinked/);
  assert.deepEqual(await fs.readdir(outside),[]);
});

test('one package owns both declarations; actual selected-core discovery works against a private read-only product fixture',async t=>{const f=await fixture(t),product=path.join(f.root,'product'),source=path.join(product,'embedded/plugins/publisher-webxr');await fs.mkdir(path.dirname(source),{recursive:true});await fs.cp(candidate,source,{recursive:true});await permissions(source,0o444);const before=await digest(source);const result=await discoverPublishers(f.workspace,product);assert.deepEqual(result.problems,[]);assert.deepEqual(result.found.map(p=>p.publisher.name),['local-test']);assert.equal(result.found[0].plugin.id,'publisher-webxr');assert.equal(result.found[0].plugin.origin,'bundled');assert.equal(result.found[0].plugin.meta.title,'WebXR');assert.equal(result.found[0].plugin.meta.description,'Publish WebXR apps for local testing or on the web.');assert.equal(result.found[0].plugin.meta.settingsDescription,undefined,'destination sections describe themselves');
  await fs.writeFile(path.join(f.workspace,'xrb-plugins.json'),JSON.stringify({disabled:[],settings:{'publisher-webxr':{production:true}},panelSettings:{}}));const both=await discoverPublishers(f.workspace,product);assert.deepEqual(both.problems,[]);assert.deepEqual(both.found.map(p=>p.publisher.name),['local-test','production-web']);assert.equal((await both.found[1].publisher.status(pub())).state,'unavailable');assert.equal(await digest(source),before);assert.equal(JSON.parse(await fs.readFile(f.context.config.file)).untouched,'keep');await absent(f.state);
});

test('two user workspaces share no local inventory or runtime state and default production never inherits ambient config',async t=>{const f=await fixture(t),g=await fixture(t),{publisher}=await wired(t,f);await publisher.publish({app:f.app,publication:pub()});assert.equal((await publisher.status(pub())).state,'published');assert.equal((await(await local(g.context)).status(pub())).state,'unpublished');await absent(g.state);assert.equal((await(await production(g.context)).status(pub())).state,'unavailable');});

const freePort=async()=>{const net=await import('node:net'),probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));return port;};
// A fresh workspace publishes with no certificate: loopback http is a secure context. Nothing is generated or written to
// the user's config folder; user-supplied cert and key switch to https, one of them alone is a setup error.
test('with no certificate the local publisher serves over http on loopback; one TLS file alone is a setup error',async t=>{const f=await fixture(t);f.context.config.values={...defaults,localPort:await freePort()};
  const p=await local(f.context);onTeardown(t,()=>p.close());assert.match(p.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const c=await p.releases.catalog(pub());const done=await p.releases.publish({app:f.app,publication:pub(),version:'0.1.0',expectedRevision:c.revision});
  assert.equal(done.url,`${p.origin}/apps/demo-1/`);const page=await fetch(done.url);assert.equal(page.status,200);assert.equal(await page.text(),'one');
  assert.equal((await p.status(pub())).state,'published');assert.equal((await p.releases.catalog(pub())).liveReleaseId,done.releaseId);
  await absent(path.join(f.configRoot,'localhost-key.pem'));await absent(path.join(f.configRoot,'localhost-cert.pem'));
  const g=await fixture(t);await fs.writeFile(path.join(g.configRoot,'localhost-cert.pem'),'only-the-certificate');g.context.config.values={...defaults,localPort:await freePort()};
  const partial=await local(g.context);onTeardown(t,()=>partial.close());assert.match(partial.origin,/^https:/);
  await assert.rejects(partial.publish({app:g.app,publication:pub()}),/both localhost-cert\.pem and localhost-key\.pem/);await absent(path.join(g.state,'transaction.json'));assert.equal((await partial.status(pub())).state,'unpublished');});

// Another program on the port: the publish fails with what to do, and nothing is written.
test('a busy loopback port is a clear error, not a half-made publication',async t=>{const f=await fixture(t),net=await import('node:net'),blocker=net.createServer();
  await new Promise(r=>blocker.listen(0,'127.0.0.1',r));onTeardown(t,()=>new Promise(r=>blocker.close(r)));f.context.config.values={...defaults,localPort:blocker.address().port};
  const p=await local(f.context);onTeardown(t,()=>p.close());
  await assert.rejects(p.publish({app:f.app,publication:pub()}),new RegExp(`Port ${blocker.address().port} on 127\.0\.0\.1 is used by another program\. Close it, or choose another Loopback port in Settings > WebXR`));
  await absent(path.join(f.state,'transaction.json'));assert.equal((await p.status(pub())).state,'unpublished');});

// The panel swaps a new generation of this module in without a restart (xrBuild.reload "in-place"): it closes the old
// publisher first, and the new module, with its own empty instance maps, serves the live release on the same port.
test('a new generation of the module serves the live release on the same port after the old publisher closes',async t=>{const f=await fixture(t),port=await freePort();f.context.config.values={...defaults,localPort:port};
  const p=await local(f.context);const c=await p.releases.catalog(pub());const done=await p.releases.publish({app:f.app,publication:pub(),version:'0.1.0',expectedRevision:c.revision});
  assert.equal(await (await fetch(done.url)).text(),'one');
  const {createPublisher:next}=await import(`../src/local-service.mjs?generation=${Date.now()}`);
  const open=await fetch(done.url,{keepalive:true});await open.text();
  await p.close();
  const q=await next(f.context);onTeardown(t,()=>q.close());assert.notEqual(q,p,'a new module makes its own publisher');
  const after=await q.status(pub());assert.equal(after.state,'published');assert.equal(after.error,undefined);
  assert.equal(await (await fetch(done.url)).text(),'one','the same port serves the live release from the new module');
  const again=await local(f.context);onTeardown(t,()=>again.close());assert.notEqual(again,p,'a closed publisher is not handed out again');
});
// After a panel restart nothing listens until something starts it: the first status or release read serves what was live
// again by itself, so the app is published and reachable, never "pending". A port another program took meanwhile leaves
// the app published, not served, with why and what to do.
test('after a restart the local publisher serves the live release again by itself, or says why it cannot',async t=>{const f=await fixture(t),port=await freePort();f.context.config.values={...defaults,localPort:port};
  const p=await local(f.context);onTeardown(t,()=>p.close());const c=await p.releases.catalog(pub());const done=await p.releases.publish({app:f.app,publication:pub(),version:'0.1.0',expectedRevision:c.revision});
  await p.close();await assert.rejects(fetch(done.url),'nothing listens after the restart');
  const after=await p.status(pub());assert.equal(after.state,'published');assert.equal(after.error,undefined);assert.equal(after.deployedUrl,done.url);
  assert.equal(await (await fetch(done.url)).text(),'one','the live release is served again');assert.equal((await p.releases.catalog(pub())).liveReleaseId,done.releaseId);
  await p.close();const net=await import('node:net'),blocker=net.createServer();await new Promise(r=>blocker.listen(port,'127.0.0.1',r));onTeardown(t,()=>new Promise(r=>blocker.close(r)));
  const blocked=await p.status(pub());assert.equal(blocked.state,'failed','still published, not served');
  assert.equal(blocked.error,`Port ${port} on 127.0.0.1 is used by another program. Close it, or choose another Loopback port in Settings > WebXR, then reload this page.`);
});

test('local versioned release, retry, rollback selection and unpublish retain immutable history',async t=>{const f=await fixture(t),{publisher:p,starts}=await wired(t,f);await p.publish({app:f.app,publication:pub()});let c=await p.releases.catalog(pub());const v1=await p.releases.publish({app:f.app,publication:pub(),version:'1.0.0',expectedRevision:c.revision});c=await p.releases.catalog(pub());assert.deepEqual(c.releases.map(r=>r.version),[null,'1.0.0']);await fs.writeFile(path.join(f.app,'index.html'),'two');const v2=await p.releases.publish({app:f.app,publication:pub(),version:'2.0.0',expectedRevision:c.revision});c=await p.releases.catalog(pub());assert.equal(c.liveReleaseId,v2.releaseId);await assert.rejects(p.releases.activate({publication:pub(),releaseId:v1.releaseId,expectedRevision:'stale'}),/history changed/);await p.releases.activate({publication:pub(),releaseId:v1.releaseId,expectedRevision:c.revision});assert.equal(await fs.readFile(path.join(f.state,'site/apps/demo-1/index.html'),'utf8'),'one');assert.equal(await fs.readFile(path.join(f.state,'releases',pub().id,v2.releaseId,'index.html'),'utf8'),'two');c=await p.releases.catalog(pub());await assert.rejects(p.releases.delete({publication:pub(),releaseId:v1.releaseId,expectedRevision:c.revision}),/live or requested/);await p.unpublish({publication:pub()});c=await p.releases.catalog(pub());assert.equal(c.releases.length,3);assert.equal(c.requestedReleaseId,null);await p.releases.delete({publication:pub(),releaseId:v2.releaseId,expectedRevision:c.revision});assert.equal((await p.releases.catalog(pub())).releases.length,2);assert.equal(starts(),1);});

test('concurrent local mutations are serialized and same-owner server start happens once',async t=>{const f=await fixture(t),{publisher:p,starts}=await wired(t,f);await Promise.all([p.publish({app:f.app,publication:pub(1)}),p.publish({app:f.app,publication:pub(2)})]);const data=JSON.parse(await fs.readFile(path.join(f.state,'inventory.json')));assert.equal(data.publications.length,2);assert.equal(starts(),1);await assert.rejects(p.publish({app:f.app,publication:{id:id(3),slug:'demo-1'}}),/another publication/);assert.equal((await p.status(pub(1))).state,'published');});

test('invalid IDs, route traversal, secret/source artifacts and unowned routes fail before content publication',async t=>{const f=await fixture(t),{publisher:p}=await wired(t,f);await assert.rejects(p.publish({app:f.app,publication:{id:'../bad',slug:'x'}}),/identity/);await fs.writeFile(path.join(f.app,'.env'),'fake-secret');await assert.rejects(p.publish({app:f.app,publication:pub()}),/excluded/);await fs.unlink(path.join(f.app,'.env'));await fs.mkdir(path.join(f.state,'site/apps/demo-1'),{recursive:true});await fs.writeFile(path.join(f.state,'site/apps/demo-1/index.html'),'unowned');await assert.rejects(p.publish({app:f.app,publication:pub()}),/ownership record/);assert.equal(await fs.readFile(path.join(f.state,'site/apps/demo-1/index.html'),'utf8'),'unowned');await absent(path.join(f.state,'inventory.json'));});

test('corrupt inventory, stale writer and failed transaction are preserved and never treated as empty state',async t=>{const f=await fixture(t),{publisher:p}=await wired(t,f);await fs.mkdir(f.state,{recursive:true});await fs.writeFile(path.join(f.state,'inventory.json'),'{broken');assert.equal((await p.status(pub())).state,'unavailable');await assert.rejects(p.publish({app:f.app,publication:pub()}),/corrupt/);assert.equal(await fs.readFile(path.join(f.state,'inventory.json'),'utf8'),'{broken');await fs.unlink(path.join(f.state,'inventory.json'));await fs.writeFile(path.join(f.state,'operation.lock'),'foreign-writer');await assert.rejects(p.publish({app:f.app,publication:pub()}),/lock exists/);assert.equal(await fs.readFile(path.join(f.state,'operation.lock'),'utf8'),'foreign-writer');await fs.unlink(path.join(f.state,'operation.lock'));await fs.writeFile(path.join(f.state,'transaction.json'),JSON.stringify({version:1,owner:'publisher:local',state:'failed'}));await assert.rejects(p.publish({app:f.app,publication:pub()}),/incomplete or failed/);assert.equal(JSON.parse(await fs.readFile(path.join(f.state,'transaction.json'))).state,'failed');});

test('tampered route or release never silently overwrites retained history',async t=>{const f=await fixture(t),{publisher:p}=await wired(t,f);let c=await p.releases.catalog(pub());const r=await p.releases.publish({app:f.app,publication:pub(),version:'1.0.0',expectedRevision:c.revision});await fs.writeFile(path.join(f.state,'site/apps/demo-1/index.html'),'external-edit');await assert.rejects(p.unpublish({publication:pub()}),/ownership record/);assert.equal(await fs.readFile(path.join(f.state,'site/apps/demo-1/index.html'),'utf8'),'external-edit');await fs.writeFile(path.join(f.state,'site/apps/demo-1/index.html'),'one');await fs.writeFile(path.join(f.state,'releases',pub().id,r.releaseId,'index.html'),'corrupt');c=await p.releases.catalog(pub());await assert.rejects(p.releases.activate({publication:pub(),releaseId:r.releaseId,expectedRevision:c.revision}),/corrupt/);assert.equal(await fs.readFile(path.join(f.state,'releases',pub().id,r.releaseId,'index.html'),'utf8'),'corrupt');});

test('linked config/state paths and source-as-workspace are rejected',async t=>{const f=await fixture(t);await assert.rejects(local({...f.context,workspace:candidate}),/outside product|another workspace/);await assert.rejects(local({...f.context,config:{...f.context.config,file:path.join(f.root,'other.json')}}),/another workspace/);await fs.mkdir(path.join(f.workspace,'build'),{recursive:true});const outside=path.join(f.root,'outside');await fs.mkdir(outside);await fs.symlink(outside,path.join(f.workspace,'build/publication'),'junction');await assert.rejects(local(f.context),/plain and unlinked/);assert.deepEqual(await fs.readdir(outside),[]);});

test('legacy review preserves all preference bytes and offers no production identity or destructive automatic migration',async t=>{const f=await fixture(t),file=path.join(f.workspace,'xrb-plugins.json');const bytes=JSON.stringify({disabled:['other'],settings:{'workspace:publisher-webxr':{localhost:false,production:true}},panelSettings:{},future:'keep'});await fs.writeFile(file,bytes);const plan=await reviewLegacy(f.workspace);assert.deepEqual(plan.proposedSettings,{localhost:false,production:true});assert.equal(plan.productionConfigured,false);assert.equal(plan.requiresExplicitConfirmation,true);assert.ok(plan.proposedDisabled.includes('workspace:publisher-webxr'));assert.equal(plan.proposedOrigins['publisher-webxr'],'bundled');assert.equal(await fs.readFile(file,'utf8'),bytes);});

test('same-ID legacy workspace selector requires explicit bundled origin selection without removing old source',async t=>{const f=await fixture(t),product=path.join(f.root,'product'),source=path.join(product,'embedded/plugins/publisher-webxr');await fs.mkdir(path.dirname(source),{recursive:true});await fs.cp(candidate,source,{recursive:true});const legacy=path.join(f.workspace,'plugins/publisher-webxr');await fs.mkdir(legacy,{recursive:true});await fs.writeFile(path.join(legacy,'xrb-plugin.json'),JSON.stringify({title:'Legacy',type:'publisher',version:'0.1.0'}));await fs.writeFile(path.join(legacy,'package.json'),JSON.stringify({xrBuild:{publisher:'./publisher.mjs'}}));await fs.writeFile(path.join(legacy,'publisher.mjs'),`export const publisher={name:'local-test',origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:'https://example.test'}),publish:async()=>({}),unpublish:async()=>({})};`);let result=await discoverPublishers(f.workspace,product);assert.equal(result.found.length,0,JSON.stringify(result.problems));assert.ok(result.problems.some(p=>p.includes('conflicting plugins')));await fs.writeFile(path.join(f.workspace,'xrb-plugins.json'),JSON.stringify({disabled:['workspace:publisher-webxr'],origins:{'publisher-webxr':'bundled'},settings:{},panelSettings:{}}));result=await discoverPublishers(f.workspace,product);assert.deepEqual(result.problems,[]);assert.deepEqual(result.found.map(x=>x.publisher.name),['local-test']);assert.ok(await fs.stat(legacy));});

test('configured production factory uses explicit workspace storage and simulated output without private source config',async t=>{
  const f=await fixture(t),remote=await productionFixture(t);
  f.context.config.values={...defaults,productionConfigured:true,productionOrigin:productionConfig.origin,productionRepository:productionConfig.repository,productionBranch:productionConfig.branch,productionSeedBranch:productionConfig.seedBranch,productionTimeoutMs:15};
  const publisher=await production(f.context,{remoteUrl:remote.remote,fetch:remote.fetch,sleep:async()=>{},hostingReady:async()=>{},deployment:{deploy:async()=>({link:'https://example.test/build'})}});
  assert.equal((await publisher.status(pub())).state,'unpublished');await publisher.publish({app:remote.app,publication:pub(),log:()=>{}});assert.equal((await publisher.status(pub())).state,'published');
  const work=await fs.readdir(path.join(f.workspace,'build/publication/publisher-webxr/production'));assert.equal(work.length,1);assert.ok((await fs.stat(path.join(f.workspace,'build/publication/publisher-webxr/production',work[0],'.git'))).isDirectory());
  await absent(path.join(f.configRoot,'associations.json'));
});

test('same-scope factories reuse one local instance and refuse changed live listener configuration until restart',async t=>{
  const f=await fixture(t);assert.equal(await local(f.context),await local(f.context));const {publisher}=await wired(t,f);await publisher.publish({app:f.app,publication:pub()});
  await assert.rejects(local({...f.context,config:{...f.context.config,values:{...defaults,localPort:8444}}}),/restart the panel/);
});

test('local HTTP serving exposes only owned routes, inventoried releases and version-one public inventory',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.configRoot,'localhost-key.pem'),'not-a-real-private-key');await fs.writeFile(path.join(f.configRoot,'localhost-cert.pem'),'not-a-real-certificate');let handler;
  const p=await local(f.context,{startServer:async({handle})=>{handler=handle;return{close(cb){cb();}};}});onTeardown(t,()=>p.close());const c=await p.releases.catalog(pub());const release=await p.releases.publish({app:f.app,publication:pub(),version:'1.0.0',expectedRevision:c.revision});
  async function get(url){let status,body;await handler({url},{writeHead(code){status=code;},end(value){body=String(value);}});return{status,body};}
  assert.equal((await get('/apps/demo-1/')).body,'one');assert.equal((await get(`/releases/${pub().id}/${release.releaseId}/`)).body,'one');const listing=await get('/.app-publications.json');assert.equal(listing.status,200);assert.equal(JSON.parse(listing.body).version,1);
  for(const url of ['/apps/unknown/','/apps/demo-1/%2e%2e/%2e%2e/config.json',`/releases/${pub().id}/unknown/`,'/inventory.json','/../config/plugins/publisher-webxr/localhost-key.pem'])assert.equal((await get(url)).status,404);
});

test('corrupt local catalogs are preserved instead of resetting release history',async t=>{
  const f=await fixture(t),{publisher:p}=await wired(t,f),file=path.join(f.state,'releases',pub().id,'catalog.json');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'{"broken":true}');
  await assert.rejects(p.releases.catalog(pub()),/corrupt/);await assert.rejects(p.releases.publish({app:f.app,publication:pub(),version:'1.0.0',expectedRevision:null}),/corrupt/);assert.equal(await fs.readFile(file,'utf8'),'{"broken":true}');
});

test('publisher children cannot inherit routing into a developer Git directory or alternate index',()=>{
  const input={PATH:'keep',GIT_DIR:'foreign',GIT_WORK_TREE:'foreign',GIT_INDEX_FILE:'foreign',GIT_COMMON_DIR:'foreign',GIT_OBJECT_DIRECTORY:'foreign',GIT_ALTERNATE_OBJECT_DIRECTORIES:'foreign',GIT_NAMESPACE:'foreign',GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'core.worktree',GIT_CONFIG_VALUE_0:'foreign',GIT_CONFIG_GLOBAL:'foreign'};
  const env=publisherGitEnvironment(input);assert.equal(env.PATH,'keep');assert.equal(env.GIT_TERMINAL_PROMPT,'0');for(const key of Object.keys(input).filter(key=>key.startsWith('GIT_')))assert.equal(env[key],undefined);assert.equal(input.GIT_DIR,'foreign');
});

test('a source change during explicit publication leaves failed state and blocks automatic reuse',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.configRoot,'localhost-key.pem'),'not-a-real-private-key');await fs.writeFile(path.join(f.configRoot,'localhost-cert.pem'),'not-a-real-certificate');
  const p=await local(f.context,{startServer:async()=>{await fs.writeFile(path.join(f.app,'index.html'),'changed-during-publication');return{close(cb){cb();}};}});onTeardown(t,()=>p.close());
  await assert.rejects(p.publish({app:f.app,publication:pub()}),/changed|corrupt/);assert.equal(JSON.parse(await fs.readFile(path.join(f.state,'transaction.json'))).state,'failed');assert.equal((await p.status(pub())).state,'unavailable');await assert.rejects(p.publish({app:f.app,publication:pub()}),/incomplete or failed/);
});

test('saving the required destination fields configures production; missing or malformed values say what to fix',async t=>{const f=await fixture(t);
  const make=values=>production({...f.context,config:{...f.context.config,values:{...defaults,...values}}});
  const empty=await make({});assert.equal(empty.configured,false);assert.match(empty.configurationProblem,/fill in the HTTPS origin, output repository and output branch, then save/);
  const partial=await make({productionOrigin:'https://apps.example',productionRepository:'owner/site'});assert.equal(partial.configured,false);assert.match(partial.configurationProblem,/fill in the output branch, then save/);
  const malformed=await make({productionOrigin:'https://apps.example',productionRepository:'not a repository',productionBranch:'pages'});assert.equal(malformed.configured,false);assert.match(malformed.configurationProblem,/owner\/name/);
  const ready=await make({productionOrigin:' https://apps.example ',productionRepository:'owner/site',productionBranch:'pages'});assert.notEqual(ready.configured,false);assert.equal(ready.origin,'https://apps.example');
  assert.equal(meta.config.some(field=>field.key==='productionConfigured'),false,'no separate "use this destination" checkbox');
  assert.equal(meta.config.find(field=>field.key==='productionSeedBranch').advanced,true,'the initial branch is optional');});
