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
  for (const name of ['main.cpp', 'cef_client.h', 'host_info.cpp', 'recorded_input_authority.h', 'recorded_input_bridge.cpp', 'recorded_input_bridge.h', 'recorded_lane.h', 'recorded_input_session.cpp', 'recorded_input_session.h', 'recorded_input_lane.h']) {
    const file = path.join(copy, 'native/host/src', name), before = await fs.readFile(file);
    await fs.appendFile(file, '\n// Changed producer input\n');
    assert.notEqual(await prerequisiteProducerFingerprint(copy), REVIEWED_PREREQUISITE_PRODUCER, `${name} remains a reviewed producer input`);
    await assert.rejects(assertManagedPrerequisiteProducer(copy, root, REVIEWED_PREREQUISITE_PRODUCER), /Unreviewed/, `${name} drift cannot be covered by an old receipt`);
    await fs.writeFile(file, before);
  }
});

// Rebuild ends with this step (host-build.ts): once the source pin matches, it also builds the audited setup resources, so
// a re-pinned producer with a stale AUDITED_SETUP_RESOURCES fails every Rebuild. Both pins must move together.
test('the Rebuild metadata step succeeds on this tree: the producer pin and the audited setup resources agree', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const runtime = await fs.mkdtemp(path.join(scratch, 'rebuild-metadata-')); t.after(() => fs.rm(runtime, { recursive: true, force: true }));
  for (const name of ['app-host.exe', 'mesh-supervisor.exe']) await fs.writeFile(path.join(runtime, name), name);
  await writePrerequisiteHostMetadata(REPO, runtime);
  const metadata = JSON.parse(await fs.readFile(path.join(runtime, 'host-prerequisites.json'), 'utf8'));
  assert.equal(metadata.producer, REVIEWED_PREREQUISITE_PRODUCER, 'this tree is the reviewed producer');
  assert.deepEqual(metadata.resources, (await buildPrerequisiteResources()).hashes);
});
