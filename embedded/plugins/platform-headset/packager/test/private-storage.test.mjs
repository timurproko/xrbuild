import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {privateStorage} from '../src/private-storage.mjs';
import {privateProcess} from '../src/private-process.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function fixture(t){
 assert.ok(process.env.XRB_TEST_ROOT);
 const root=await temporaryDirectory(t,{prefix:'private-storage'});
 await privateStorage(root,{create:true});return root;
}
test('new private files get a protected current-user owner, not only inherited directory permissions',async t=>{
 const root=await fixture(t),file=path.join(root,"synthetic's identity.bin");await fs.writeFile(file,'synthetic-only');
 let script;
 await privateStorage(file,{create:true,run:async(command,args)=>{
  if(process.platform==='win32')script=Buffer.from(args.at(-1),'base64').toString('utf16le');
  return privateProcess(command,args);
 }});
 await privateStorage(file);
 assert.equal(await fs.readFile(file,'utf8'),'synthetic-only');
 if(process.platform==='win32'){
  assert.match(script,/System\.IO\.FileInfo/);assert.match(script,/FileSecurity/);assert.match(script,/SetOwner\(\$sid\)/);
  assert.match(script,/SetAccessRuleProtection\(\$true,\$false\)/);assert.doesNotMatch(script,/Get-Acl|Set-Acl|New-Object/);
 }else assert.equal((await fs.stat(file)).mode&0o777,0o600);
});
test('unsafe existing file permissions are refused without changing or adopting the file',async t=>{
 const root=await fixture(t),file=path.join(root,'synthetic.bin');await fs.writeFile(file,'synthetic-only');await privateStorage(file,{create:true});
 if(process.platform==='win32'){
  const quoted="'"+file.replaceAll("'","''")+"'";
  const script=`$ErrorActionPreference='Stop'; $item=[System.IO.FileInfo]::new(${quoted}); $a=$item.GetAccessControl(); $everyone=[System.Security.Principal.SecurityIdentifier]::new('S-1-1-0'); $a.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($everyone,'Read','Allow')); $item.SetAccessControl($a);`;
  await privateProcess(path.join(process.env.SystemRoot??'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')]);
 }else await fs.chmod(file,0o644);
 await assert.rejects(privateStorage(file));assert.equal(await fs.readFile(file,'utf8'),'synthetic-only');
 await assert.rejects(privateStorage(file),'a check must not silently repair existing permissions');
});
