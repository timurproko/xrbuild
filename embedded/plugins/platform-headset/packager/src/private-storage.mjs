// Restrict only newly created storage. Existing identities are checked, never chmod/adopted.
import fs from 'node:fs/promises';
import path from 'node:path';
import {plain} from './ownership.mjs';
import {privateProcess} from './private-process.mjs';
export async function privateStorage(file,{create=false,run=privateProcess}={}){
 await plain(file);
 const directory=(await fs.lstat(file)).isDirectory();
 if(process.platform==='win32'){
  const quoted="'"+file.replaceAll("'","''")+"'";
  const script=`$ErrorActionPreference='Stop'; $p=${quoted}; $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User;
$item=[System.IO.${directory?'DirectoryInfo':'FileInfo'}]::new($p);
${create?`$a=[System.Security.AccessControl.${directory?'DirectorySecurity':'FileSecurity'}]::new(); if($item.GetAccessControl().GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){$a.SetOwner($sid)}; $a.SetAccessRuleProtection($true,$false); $r=[System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',${directory?"'ContainerInherit,ObjectInherit','None',":''}'Allow'); $a.AddAccessRule($r); $item.SetAccessControl($a);`:''}
$a=$item.GetAccessControl(); if($a.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){exit 2};
foreach($r in $a.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])){if($r.AccessControlType -eq 'Allow' -and $r.IdentityReference.Value -ne $sid.Value -and $r.IdentityReference.Value -ne 'S-1-5-18' -and $r.IdentityReference.Value -ne 'S-1-5-32-544'){exit 3}}`;
  await run(path.join(process.env.SystemRoot??'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')]);
 }else{
  if(create)await fs.chmod(file,directory?0o700:0o600);
  const st=await fs.stat(file);if(st.uid!==process.getuid()||(st.mode&0o077)!==0)throw Error('Signing storage must be private to the current user');
 }
 await plain(file);
}
