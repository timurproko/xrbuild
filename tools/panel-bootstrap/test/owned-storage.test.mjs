import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {assertContainedOwnedPath,isOwnedPathContained,measureOwnedTree,removeOwnedTree} from '../owned-storage.mjs';
const io=file=>path.toNamespacedPath(file);
async function fixture(t){
 const parent=process.env.XRB_TEST_ROOT??path.resolve('.artifacts');await fs.mkdir(io(parent),{recursive:true});
 const base=await fs.mkdtemp(path.join(parent,'owned-tree-')),root=path.join(base,'root');await fs.mkdir(io(root));
 t.after(()=>fs.rm(io(base),{recursive:true,force:true,maxRetries:5,retryDelay:100}));
 const put=async(name,contents='abc')=>{const file=path.join(root,...name.split('/'));await fs.mkdir(io(path.dirname(file)),{recursive:true});await fs.writeFile(io(file),contents);return file;};
 return{base,root,put};
}

test('containment refuses escapes and never traverses links',async t=>{
 const f=await fixture(t);await f.put('group/file');
 for(const name of ['', '.', '..', '../root-other', 'group/../group', '/absolute', 'C:\\absolute', '\\\\server\\share', 'group//file'])await assert.rejects(assertContainedOwnedPath(f.root,name),/strict relative child|escapes/);
 await assert.rejects(assertContainedOwnedPath(path.parse(f.root).root,'anything'),/volume/);
 const outside=path.join(f.base,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'sentinel'),'outside');
 await fs.symlink(outside,path.join(f.root,'linked'),'junction');
 await assert.rejects(assertContainedOwnedPath(path.join(f.root,'linked'),'child'),/plain/);
 await fs.symlink(outside,path.join(f.root,'group','external'),'junction');
 const result=await removeOwnedTree(f.root,'group');assert.equal(result.result,'failed');assert.equal(result.removedBytes,0);
 assert.match(result.errors[0].error,/external or uncertain link/);
 assert.equal(await fs.readFile(path.join(outside,'sentinel'),'utf8'),'outside');assert.equal(await fs.readFile(path.join(f.root,'group','file'),'utf8'),'abc');
});

test('drive UNC namespaced case and sibling-prefix containment is segment based',()=>{
 for(const root of ['C:\\owner\\s','\\\\server\\share\\owner\\s']){
  assert.equal(isOwnedPathContained(root,root+'\\group','win32'),true);
  assert.equal(isOwnedPathContained(root.toUpperCase(),root+'\\group','win32'),true);
  assert.equal(isOwnedPathContained(root,root+'-other\\group','win32'),false);
  assert.equal(isOwnedPathContained(root,root,'win32'),false);
  assert.equal(isOwnedPathContained(root,'D:\\group','win32'),false);
 }
 assert.equal(isOwnedPathContained('C:\\owner\\s','\\\\?\\C:\\OWNER\\s\\group','win32'),true);
 assert.equal(isOwnedPathContained('/owner/s','/owner/sibling/group','linux'),false);
});

test('internal junctions are leaves and deleted before targets without duplicate byte accounting',async t=>{
 const f=await fixture(t);await f.put('group/target/file','bytes');
 await fs.symlink(path.join(f.root,'group','target'),path.join(f.root,'group','alias'),'junction');
 const inventory=await measureOwnedTree(f.root,'group');assert.equal(inventory.size,'complete');assert.equal(inventory.bytes,5);
 const result=await removeOwnedTree(f.root,'group',{expectedFingerprint:inventory.fingerprint});assert.equal(result.result,'removed');assert.equal(result.removedBytes,5);
 assert.equal(await fs.lstat(path.join(f.root,'group')).catch(()=>null),null);
});

test('dangling aliases hardlinks Git and KEEP refuse the whole preflight',async t=>{
 for(const kind of ['dangling','hardlink','git','keep']){
  const f=await fixture(t),file=await f.put('group/file','owned');
  if(kind==='dangling')await fs.symlink(path.join(f.root,'absent'),path.join(f.root,'group','alias'),'junction');
  if(kind==='hardlink')await fs.link(file,path.join(f.base,'outside'));
  if(kind==='git')await f.put('group/.git/config','foreign');
  if(kind==='keep')await f.put('group/KEEP','proof');
  const result=await removeOwnedTree(f.root,'group');assert.equal(result.result,'failed');assert.equal(result.removedBytes,0);assert.equal(result.inventory.size,'partial');
  assert.equal(await fs.readFile(file,'utf8'),'owned');
 }
});

test('long Windows paths and partial cleanup are truthful',async t=>{
 const f=await fixture(t),relative='long/'+Array.from({length:12},(_,i)=>'directory-'+i+'-abcdefghijklmnop').join('/')+'/file';
 const file=await f.put(relative,'seven!!');assert.ok(file.length>260,'exercise a real tree, not string formatting');
 assert.equal((await measureOwnedTree(f.root,'long')).bytes,7);
 const long=await removeOwnedTree(f.root,'long');assert.equal(long.result,'removed');assert.equal(long.removedBytes,7);
 await f.put('partial/a','held');await f.put('partial/z','done');
 const unlink=fs.unlink.bind(fs);let attempts=0;
 t.mock.method(fs,'unlink',async file=>{
  if(String(file).endsWith(path.sep+'a')){attempts++;throw Object.assign(Error('held synthetic file'),{code:'EBUSY'});}return unlink(file);
 });
 const partial=await removeOwnedTree(f.root,'partial',{retries:1});
 assert.equal(partial.result,'failed');assert.equal(partial.removedBytes,4);assert.equal(partial.removedFiles,1);assert.equal(attempts,2);assert.equal(partial.errors[0].code,'EBUSY');
 t.mock.restoreAll();
 const retry=await removeOwnedTree(f.root,'partial');assert.equal(retry.result,'removed');assert.equal(retry.removedBytes,4);
 const absent=await removeOwnedTree(f.root,'partial');assert.equal(absent.reason,'verified-absent');assert.equal(absent.removedBytes,0);
});

test('changed fingerprints and changed entries never inherit deletion authority',async t=>{
 const f=await fixture(t),file=await f.put('group/file','old'),review=await measureOwnedTree(f.root,'group');
 await fs.writeFile(file,'new unique bytes');
 const stale=await removeOwnedTree(f.root,'group',{expectedFingerprint:review.fingerprint});assert.equal(stale.removedBytes,0);assert.match(stale.errors[0].error,/fingerprint changed/);
 const lstat=fs.lstat.bind(fs);let seen=0;
 t.mock.method(fs,'lstat',async(...args)=>{
  if(String(args[0])===io(file)&&++seen===2)await fs.writeFile(file,'changed during removal');
  return lstat(...args);
 });
 const race=await removeOwnedTree(f.root,'group');assert.equal(race.result,'failed');assert.equal(race.removedBytes,0);assert.match(race.errors[0].error,/entry changed/);
 t.mock.restoreAll();assert.equal(await fs.readFile(file,'utf8'),'changed during removal');
});

test('held-file retries revalidate replacements instead of deleting new material',async t=>{
 const f=await fixture(t),file=await f.put('group/file','old'),unlink=fs.unlink.bind(fs);let attempts=0;
 t.mock.method(fs,'unlink',async target=>{
  if(String(target)===io(file)){
   attempts++;await fs.writeFile(io(file),'new unique replacement');throw Object.assign(Error('transient held file'),{code:'EBUSY'});
  }
  return unlink(target);
 });
 const result=await removeOwnedTree(f.root,'group',{retries:2});assert.equal(result.result,'failed');assert.equal(result.removedBytes,0);assert.equal(attempts,1);assert.match(result.errors[0].error,/entry changed/);
 t.mock.restoreAll();assert.equal(await fs.readFile(io(file),'utf8'),'new unique replacement');
});

test('permission errors retain partial or unknown sizes rather than an empty success',async t=>{
 const f=await fixture(t);await f.put('group/readable','abc');await f.put('group/denied/child','xyz');
 const readdir=fs.readdir.bind(fs);
 t.mock.method(fs,'readdir',async(...args)=>{if(String(args[0]).endsWith(path.sep+'denied'))throw Object.assign(Error('synthetic denial'),{code:'EACCES'});return readdir(...args);});
 const inventory=await measureOwnedTree(f.root,'group');assert.equal(inventory.size,'partial');assert.equal(inventory.bytes,3);assert.equal(inventory.errors[0].code,'EACCES');
 const result=await removeOwnedTree(f.root,'group');assert.equal(result.removedBytes,0);assert.equal(result.result,'failed');
 t.mock.restoreAll();
 const unknown=await measureOwnedTree(path.join(f.root,'missing-parent'),'group');assert.equal(unknown.size,'unknown');assert.equal(unknown.bytes,null);
});
