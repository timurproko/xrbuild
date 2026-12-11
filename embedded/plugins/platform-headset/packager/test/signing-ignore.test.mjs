import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {test} from 'node:test';
import {ignoreSigningStorage} from '../src/signing-ignore.mjs';
const git=promisify(execFile);
test('new workspace signing storage is ignored before Git initialization and ordinary staging',async t=>{
 assert.ok(process.env.XRB_TEST_ROOT);await fs.mkdir(process.env.XRB_TEST_ROOT,{recursive:true});const root=await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT,'signing-git-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const paths={workspace:root,config:path.join(root,'config/plugins/platform-headset')};
 await ignoreSigningStorage(paths);const first=await fs.readFile(path.join(root,'.gitignore'));
 await ignoreSigningStorage(paths);assert.deepEqual(await fs.readFile(path.join(root,'.gitignore')),first);
 await git('git',['init',root]);const file=path.join(paths.config,'signing/com.example.app/secret.json');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'synthetic-only');
 await git('git',['-C',root,'add','.']);const staged=await git('git',['-C',root,'ls-files']);assert.ok(!staged.stdout.includes('secret.json'));
 await git('git',['-C',root,'add','-f','config/plugins/platform-headset/signing']);
 await assert.rejects(ignoreSigningStorage(paths),/tracked by Git/);assert.equal(await fs.readFile(file,'utf8'),'synthetic-only');
});
