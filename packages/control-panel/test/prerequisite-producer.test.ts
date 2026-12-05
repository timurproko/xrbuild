import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO } from '../src/env.ts';
import { hostPaths } from '../src/host-artifacts.ts';
import { prerequisiteProducerFingerprint, REVIEWED_PREREQUISITE_PRODUCER, assertManagedPrerequisiteProducer, writePrerequisiteHostMetadata } from '../src/prerequisite-producer.ts';
import { assertPrerequisiteHost } from '../src/prerequisite-support.ts';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';

test('enrolled native source and recipe identity is explicit and copied metadata cannot grant support', async t => {
  assert.equal(await prerequisiteProducerFingerprint(REPO), REVIEWED_PREREQUISITE_PRODUCER);
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO,'.artifacts'); await fs.mkdir(scratch,{recursive:true});
  const root=await fs.mkdtemp(path.join(scratch,'producer-proof-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const artifacts={'app-host.exe':'HOST','mesh-supervisor.exe':'SUPERVISOR'}, hashes:Record<string,string>={};
  const {createHash}=await import('node:crypto');
  for(const [name,text] of Object.entries(artifacts)){await fs.writeFile(path.join(root,name),text);hashes[name]=createHash('sha256').update(text).digest('hex');}
  const resources=(await buildPrerequisiteResources()).hashes;
  await fs.writeFile(path.join(root,'host-prerequisites.json'),JSON.stringify({version:1,capabilities:['user-prerequisite-v1'],producer:REVIEWED_PREREQUISITE_PRODUCER,files:hashes,resources}));
  await assert.rejects(assertPrerequisiteHost(root,resources),/reviewed native artifacts/,'matching JSON, source identity and invented exe bytes are not a managed generation');
  await assert.rejects(assertManagedPrerequisiteProducer(REPO,root,'0'.repeat(64)),/Unreviewed/);
  await writePrerequisiteHostMetadata(path.join(root,'unreviewed-core'),root);
  assert.equal(await fs.stat(path.join(root,'host-prerequisites.json')).then(()=>true,()=>false),false,'ordinary older trees omit the optional capability and remove stale metadata');
  const copy=path.join(root,'core');await fs.mkdir(copy);
  for(const file of [...hostPaths(REPO).sources,...['host-build.ts','host-artifacts.ts','portable-native.ts'].map(n=>path.join(REPO,'packages/control-panel/src',n))]){
    const target=path.join(copy,path.relative(REPO,file));await fs.mkdir(path.dirname(target),{recursive:true});await fs.cp(file,target,{recursive:true});
  }
  assert.equal(await prerequisiteProducerFingerprint(copy),REVIEWED_PREREQUISITE_PRODUCER,'identity is machine/path independent');
  for(const name of ['main.cpp','app.rc','host.manifest']){
    const file=path.join(copy,'native/host/src',name);await fs.writeFile(file,(await fs.readFile(file,'utf8')).replace(/\r?\n/g,'\r\n'));
  }
  assert.equal(await prerequisiteProducerFingerprint(copy),REVIEWED_PREREQUISITE_PRODUCER,'Windows resource, manifest and C++ checkout line endings retain the reviewed identity');
  await fs.appendFile(path.join(copy,'native/host/src/main.cpp'),'\n// Changed producer input\n');
  assert.notEqual(await prerequisiteProducerFingerprint(copy),REVIEWED_PREREQUISITE_PRODUCER);
  await assert.rejects(assertManagedPrerequisiteProducer(copy,root,REVIEWED_PREREQUISITE_PRODUCER),/Unreviewed/,'current source drift cannot be covered by an old receipt');
});
