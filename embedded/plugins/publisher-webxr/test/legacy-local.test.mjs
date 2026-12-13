import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {tree} from '../src/local-service.mjs';
import {reviewLegacyLocal,importLegacyLocal,reviewLegacyRetirement,retireLegacyLocal} from '../src/legacy-local.mjs';
const candidate=path.resolve(import.meta.dirname,'..'),scratch=process.env.XRB_TEST_ROOT;
if(!path.isAbsolute(scratch??''))throw Error('Explicit private test scratch required');
const id='11111111-1111-4111-8111-111111111111';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function fixture(t){const root=await temporaryDirectory(t,{prefix:'legacy-import'});const workspace=path.join(root,'user'),configRoot=path.join(workspace,'config/plugins/publisher-webxr');await fs.mkdir(configRoot,{recursive:true});const context={workspace,plugin:{id:'publisher-webxr',key:'bundled:publisher-webxr',sourceRoot:candidate},config:{file:path.join(configRoot,'config.json'),values:{localPort:8443}}};
  const source=path.join(workspace,'.xrb/local-publication'),route=path.join(source,'site/apps/demo');await fs.mkdir(route,{recursive:true});await fs.writeFile(path.join(route,'index.html'),'retained');const content=await tree(route),releaseId='abc-'+content.digest.slice(0,12),release=path.join(source,'releases',id,releaseId);await fs.mkdir(path.dirname(release),{recursive:true});await fs.cp(route,release,{recursive:true});const record={id,slug:'demo',publishedMs:10,releaseId,version:'1.0.0'};
  await fs.writeFile(path.join(source,'inventory.json'),JSON.stringify({publications:[record]}));await fs.writeFile(path.join(source,'releases',id,'catalog.json'),JSON.stringify({releases:[{releaseId,version:'1.0.0',digest:content.digest,createdMs:9}],requested:{releaseId,at:10}}));return{root,workspace,context,source,route,release,releaseId,target:path.join(workspace,'.xrb/publication/publisher-webxr/local')};
}
const digestStore=async root=>{const rows=[];async function walk(dir){for(const entry of(await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const file=path.join(dir,entry.name);if(entry.isDirectory())await walk(file);else rows.push([path.relative(root,file),(await fs.readFile(file)).toString('base64')]);}}await walk(root);return JSON.stringify(rows);};

test('explicit local import preserves source bytes and immutable history while normalizing only the new owned store',async t=>{const f=await fixture(t),before=await digestStore(f.source),plan=await reviewLegacyLocal(f.context);assert.equal(plan.publications,1);assert.equal(plan.releases,1);assert.equal(await digestStore(f.source),before);await assert.rejects(fs.stat(f.target),{code:'ENOENT'});const result=await importLegacyLocal(f.context,{revision:plan.revision,confirm:'import-reviewed-local-publications'});assert.equal(result.sourcePreserved,true);assert.equal(await digestStore(f.source),before);const c=JSON.parse(await fs.readFile(path.join(f.target,'releases',id,'catalog.json')));assert.equal(c.version,1);assert.equal(c.publicationId,id);assert.equal(c.requested.releaseId,f.releaseId);assert.equal(await fs.readFile(path.join(f.target,'releases',id,f.releaseId,'index.html'),'utf8'),'retained');assert.equal(JSON.parse(await fs.readFile(path.join(f.target,'transaction.json'))).state,'complete');});

test('missing confirmation or changed source revision never imports or resets the source',async t=>{const f=await fixture(t),plan=await reviewLegacyLocal(f.context);await assert.rejects(importLegacyLocal(f.context,{revision:plan.revision}),/confirmation/);const file=path.join(f.source,'inventory.json');await fs.appendFile(file,'\n');await assert.rejects(importLegacyLocal(f.context,{revision:plan.revision,confirm:'import-reviewed-local-publications'}),/changed/);await assert.rejects(fs.stat(f.target),{code:'ENOENT'});assert.ok((await fs.readFile(file,'utf8')).endsWith('\n'));});

test('existing new-publisher data is never overwritten by legacy import',async t=>{const f=await fixture(t),plan=await reviewLegacyLocal(f.context);await fs.mkdir(f.target,{recursive:true});await fs.writeFile(path.join(f.target,'inventory.json'),'preserve-existing');await assert.rejects(importLegacyLocal(f.context,{revision:plan.revision,confirm:'import-reviewed-local-publications'}),/already exists/);assert.equal(await fs.readFile(path.join(f.target,'inventory.json'),'utf8'),'preserve-existing');});

test('corrupt snapshots and uncatalogued legacy releases block import without deleting evidence',async t=>{const f=await fixture(t);await fs.writeFile(path.join(f.release,'index.html'),'corrupt');await assert.rejects(reviewLegacyLocal(f.context),/corrupt/);assert.equal(await fs.readFile(path.join(f.release,'index.html'),'utf8'),'corrupt');await assert.rejects(fs.stat(f.target),{code:'ENOENT'});await fs.writeFile(path.join(f.release,'index.html'),'retained');await fs.mkdir(path.join(f.source,'releases',id,'unknown-generation'));await assert.rejects(reviewLegacyLocal(f.context),/Uncatalogued/);});

test('legacy paths and foreign catalog identity are rejected before any new state is created',async t=>{const f=await fixture(t),file=path.join(f.source,'inventory.json'),saved=await fs.readFile(file);await fs.writeFile(file,JSON.stringify({publications:[{id,slug:'../../outside',publishedMs:10}]}));await assert.rejects(reviewLegacyLocal(f.context),/identity or route/);await fs.writeFile(file,saved);await fs.writeFile(path.join(f.source,'releases',id,'catalog.json'),JSON.stringify({version:1,publicationId:'foreign',releases:[],requested:null}));await assert.rejects(reviewLegacyLocal(f.context),/another version or identity/);await assert.rejects(fs.stat(f.target),{code:'ENOENT'});});

test('imported legacy source is retired only after a completed import with exact equivalence and no unique extra file',async t=>{const f=await fixture(t),confirm='retire-imported-local-publications',reasons=r=>r.reasons.map(x=>x.reason+(x.file?':'+x.file:''));
  let review=await reviewLegacyRetirement(f.context);assert.equal(review.eligible,false);assert.deepEqual(reasons(review),['import-not-completed']);assert.deepEqual([review.outcome.result,review.outcome.reason],['kept','import-not-completed']);
  await assert.rejects(retireLegacyLocal(f.context,{revision:review.revision}),/confirmation/,'no unreviewed destructive migration');
  assert.deepEqual((await retireLegacyLocal(f.context,{revision:review.revision,confirm})).outcomes.map(o=>[o.result,o.reason]),[['kept','import-not-completed']]);
  await assert.rejects(fs.stat(f.target),{code:'ENOENT'},'refusing retirement creates no new state');
  const plan=await reviewLegacyLocal(f.context);await importLegacyLocal(f.context,{revision:plan.revision,confirm:'import-reviewed-local-publications'});
  // An imported release that gained a unique file stays, with the exact file named.
  const extra=path.join(f.release,'notes.txt');await fs.writeFile(extra,'unique');
  review=await reviewLegacyRetirement(f.context);assert.deepEqual(reasons(review),[`unique-extra-file:releases/${id}/${f.releaseId}/notes.txt`]);
  let result=await retireLegacyLocal(f.context,{revision:review.revision,confirm});assert.deepEqual(result.outcomes.map(o=>[o.result,o.reason]),[['kept','unique-extra-file']]);assert.equal(await fs.readFile(extra,'utf8'),'unique');
  // Same size, different bytes: equivalence is by content, never size, marker or age.
  await fs.rm(extra);await fs.writeFile(path.join(f.route,'index.html'),'RETAINED');
  review=await reviewLegacyRetirement(f.context);assert.deepEqual(reasons(review),['changed-since-import:site/apps/demo/index.html']);
  await fs.writeFile(path.join(f.route,'index.html'),'retained');
  // An enabled legacy workspace service may still read the old store.
  await fs.mkdir(path.join(f.workspace,'plugins/publisher-webxr'),{recursive:true});review=await reviewLegacyRetirement(f.context);assert.deepEqual(reasons(review),['legacy-service-enabled']);
  await fs.writeFile(path.join(f.workspace,'xrb-plugins.json'),JSON.stringify({disabled:['workspace:publisher-webxr'],settings:{}}));
  review=await reviewLegacyRetirement(f.context);assert.equal(review.eligible,true);assert.deepEqual([review.outcome.result,review.outcome.reason],['kept','awaiting-explicit-retirement']);
  await fs.writeFile(path.join(f.source,'late.txt'),'x');await assert.rejects(retireLegacyLocal(f.context,{revision:review.revision,confirm}),/review again/);await fs.rm(path.join(f.source,'late.txt'));
  result=await retireLegacyLocal(f.context,{revision:review.revision,confirm});assert.deepEqual(result.outcomes.map(o=>[o.result,o.reason]),[['removed','imported-and-equivalent']]);
  await assert.rejects(fs.stat(f.source),{code:'ENOENT'});assert.equal(await fs.readFile(path.join(f.target,'releases',id,f.releaseId,'index.html'),'utf8'),'retained','the imported store keeps its copy');
  review=await reviewLegacyRetirement(f.context);assert.deepEqual([review.outcome.result,review.outcome.reason],['removed','already-absent']);
});
