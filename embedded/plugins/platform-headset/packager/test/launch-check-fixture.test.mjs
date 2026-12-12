import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {test} from 'node:test';

const exec=promisify(execFile),fixture=new URL('./fixtures/launch-check/',import.meta.url);
test('launch-check workspace stays inert in product source and builds only in its disposable copy',async t=>{
 const names=await fs.readdir(fixture,{recursive:true});
 assert.ok(!names.some(name=>/^pnpm-workspace\.ya?ml$/.test(path.basename(name))),'no active nested workspace');
 const declaration=await fs.readFile(new URL('pnpm-workspace.yaml.in',fixture),'utf8');
 assert.equal(declaration.replace(/\r\n/g,'\n'),'packages:\n  - runtime\n');
 const scratch=process.env.XRB_TEST_ROOT??path.resolve('.artifacts');await fs.mkdir(scratch,{recursive:true});
 const root=await fs.mkdtemp(path.join(scratch,'launch-check-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.cp(fixture,root,{recursive:true});
 await fs.rename(path.join(root,'pnpm-workspace.yaml.in'),path.join(root,'pnpm-workspace.yaml'));
 assert.equal(await fs.readFile(path.join(root,'pnpm-workspace.yaml'),'utf8'),declaration);
 await exec(process.execPath,['build.mjs'],{cwd:root});
 assert.equal(await fs.readFile(path.join(root,'dist/index.html'),'utf8'),await fs.readFile(new URL('index.html',fixture),'utf8'));
 assert.match(JSON.parse(await fs.readFile(path.join(root,'dist/asset-marker.json'),'utf8')).marker,/^bundled-check-[a-f0-9-]+$/);
 await assert.rejects(fs.access(new URL('pnpm-workspace.yaml',fixture)),{code:'ENOENT'});
});
