// Filesystem mechanics only: callers must separately prove ownership, regenerability and exclusive leases.
// Never follows directory links. Every Windows filesystem argument uses the extended-length spelling.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const io=file=>path.toNamespacedPath(file);
const ordinary=file=>process.platform==='win32'?file.replace(/^\\\\\?\\UNC\\/i,'\\\\').replace(/^\\\\\?\\/,''):file;
const absent=error=>{if(error.code==='ENOENT')return null;throw error;};
const stat=file=>fs.lstat(io(file),{bigint:true}).catch(absent);
const identity=st=>`${st.dev}:${st.ino}`;
const version=st=>`${identity(st)}:${st.size}:${st.mtimeNs}:${st.ctimeNs}:${st.nlink}`;
/** Strict segment containment, including case-insensitive Windows drive and UNC comparisons. */
export function isOwnedPathContained(root,file,platform=process.platform){
 const api=platform==='win32'?path.win32:path.posix;
 const normalize=value=>{let result=api.resolve(value);if(platform==='win32')result=result.replace(/^\\\\\?\\UNC\\/i,'\\\\').replace(/^\\\\\?\\/,'').toLowerCase();return result;};
 const relative=api.relative(normalize(root),normalize(file));
 return !!relative&&relative!=='..'&&!relative.startsWith('..'+api.sep)&&!api.isAbsolute(relative);
}
async function plainParents(directory){
 const absolute=path.resolve(directory),volume=path.parse(absolute).root;let current=volume;
 for(const part of absolute.slice(volume.length).split(path.sep).filter(Boolean)){
  current=path.join(current,part);const st=await stat(current);
  if(!st?.isDirectory()||st.isSymbolicLink())throw Error(`Owned storage requires plain existing directory parents: ${current}`);
 }
}
/** `name` is relative and cannot contain traversal, a volume, an absolute injection, or the boundary itself. */
export async function assertContainedOwnedPath(root,name){
 if(typeof name!=='string'||!name||path.isAbsolute(name)||path.win32.isAbsolute(name)||name.split(/[\\/]/).some(part=>!part||part==='.'||part==='..')||name.includes(':'))throw Error('Owned storage candidate must be a strict relative child');
 root=path.resolve(root);const file=path.resolve(root,name);
 if(path.parse(root).root===root||!isOwnedPathContained(root,file))throw Error('Owned storage refuses volume roots, the boundary itself and escapes');
 await plainParents(root);await plainParents(path.dirname(file));
 const real=ordinary(await fs.realpath(io(root)));
 if(path.resolve(real).toLowerCase()!==root.toLowerCase()&&process.platform==='win32'||process.platform!=='win32'&&path.resolve(real)!==root)throw Error('Owned storage boundary has an alias');
 return file;
}
const within=(root,file)=>isOwnedPathContained(root,file)||(process.platform==='win32'?path.resolve(root).toLowerCase()===path.resolve(file).toLowerCase():path.resolve(root)===path.resolve(file));
const failure=(file,error)=>({path:file,code:error.code??'UNSAFE_STORAGE',error:String(error.message??error)});
const signature=entries=>createHash('sha256').update(entries.map(entry=>`${entry.name}\0${entry.kind}\0${entry.version}\0${entry.link??''}\n`).join('')).digest('hex');
/** A no-content-read inventory. Size remains explicitly partial/unknown when any entry cannot be inspected. */
export async function measureOwnedTree(root,name,{protectedNames=['.git','keep']}={}){
 const entries=[],errors=[];let bytes=0,files=0,visited=0;
 let candidate;
 try{candidate=await assertContainedOwnedPath(root,name);}catch(error){return{path:path.resolve(root,String(name)),bytes:null,files:null,size:'unknown',fingerprint:null,entries,errors:[failure(String(name),error)],absent:false};}
 const protectedSet=new Set(protectedNames.map(value=>value.toLowerCase()));
 const visit=async(file,relative)=>{
  try{
   const st=await stat(file);if(!st){if(!relative)return;throw Error('Owned storage changed during inventory');}
   visited++;
   const entry={name:relative,identity:identity(st),version:version(st),kind:'file',bytes:0};
   if(st.isSymbolicLink()){
    const link=await fs.readlink(io(file)),target=ordinary(await fs.realpath(io(file)));
    if(!within(candidate,target))throw Error('Owned storage contains an external or uncertain link');
    entry.kind='link';entry.link=link;entries.push(entry);files++;return;
   }
   if(st.isFile()){
    if(st.nlink!==1n)throw Error('Owned storage contains a hard-linked file');
    entry.bytes=Number(st.size);entries.push(entry);bytes+=entry.bytes;files++;return;
   }
   if(!st.isDirectory())throw Error('Owned storage contains a special file');
   entry.kind='directory';entries.push(entry);
   for(const child of (await fs.readdir(io(file))).sort()){
    if(protectedSet.has(child.toLowerCase())){errors.push(failure(path.join(file,child),Error('Owned storage contains protected Git/KEEP data')));continue;}
    await visit(path.join(file,child),relative?relative+'/'+child:child);
   }
  }catch(error){errors.push(failure(file,error));}
 };
 await visit(candidate,'');
 return{path:candidate,bytes:visited?bytes:errors.length?null:0,files:visited?files:errors.length?null:0,size:errors.length?visited?'partial':'unknown':'complete',fingerprint:errors.length?null:signature(entries),entries,errors,absent:!visited&&!errors.length};
}
async function retry(operation,retries){
 for(let attempt=0;;attempt++)try{return await operation();}catch(error){
  if(!['EBUSY','EPERM','EACCES','ENOTEMPTY'].includes(error.code)||attempt>=retries)throw error;
  await new Promise(resolve=>setTimeout(resolve,25*2**attempt));
 }
}
/** Preflights the entire tree before any mutation; counts only successfully unlinked logical file bytes. */
export async function removeOwnedTree(root,name,{expectedFingerprint,protectedNames,retries=3,signal}={}){
 const inventory=await measureOwnedTree(root,name,{protectedNames}),errors=[...inventory.errors];let removedBytes=0,removedFiles=0;
 const report=()=>({result:errors.length?'failed':'removed',reason:errors.length?'owned-removal-failed':inventory.absent?'verified-absent':'owned-tree-removed',removedBytes,removedFiles,errors,inventory});
 if(errors.length||inventory.absent)return report();
 if(!Number.isInteger(retries)||retries<0||retries>5){errors.push(failure(inventory.path,Error('Owned storage retry count must be between zero and five')));return report();}
 if(expectedFingerprint&&expectedFingerprint!==inventory.fingerprint){errors.push(failure(inventory.path,Error('Owned storage fingerprint changed; no deletion started')));return report();}
 // The candidate itself must be a plain directory, not an internal alias or a file masquerading as a group.
 if(inventory.entries[0]?.kind!=='directory'){errors.push(failure(inventory.path,Error('Owned storage candidate is not a plain directory')));return report();}
 const byName=new Map(inventory.entries.map(entry=>[entry.name,entry]));
 // Unlink internal aliases before their targets, so no target disappears before its link's final check.
 for(const entry of [...inventory.entries.filter(entry=>entry.kind==='link'),...inventory.entries.filter(entry=>entry.kind!=='link').reverse()]){
  const file=entry.name?path.join(inventory.path,...entry.name.split('/')):inventory.path;
  try{
   const validate=async()=>{
    signal?.throwIfAborted();await assertContainedOwnedPath(root,name);
    // Revalidate on EVERY retry too: a held-file failure cannot authorize deleting a later replacement.
    let parent=entry.name.includes('/')?entry.name.slice(0,entry.name.lastIndexOf('/')):'';
    for(;;){
     const expected=byName.get(parent),parentFile=parent?path.join(inventory.path,...parent.split('/')):inventory.path;
     if(entry.name===parent&&entry.kind==='directory')break;
     const current=await stat(parentFile);
     if(!current?.isDirectory()||current.isSymbolicLink()||identity(current)!==expected?.identity)throw Error('Owned storage ancestor changed before removal');
     if(!parent)break;parent=parent.includes('/')?parent.slice(0,parent.lastIndexOf('/')):'';
    }
    const current=await stat(file);if(!current)return false;
    if(identity(current)!==entry.identity||current.isSymbolicLink()!==(entry.kind==='link')||entry.kind==='directory'&&!current.isDirectory()||entry.kind!=='directory'&&version(current)!==entry.version)throw Error('Owned storage entry changed before removal');
    if(entry.kind==='link'){
     const target=ordinary(await fs.realpath(io(file)));if(!within(inventory.path,target))throw Error('Owned storage link target changed before removal');
    }
    return true;
   };
   const removed=await retry(async()=>{
    if(!await validate())return false;
    if(entry.kind==='directory')await fs.rmdir(io(file));
    else await fs.unlink(io(file)).catch(async error=>{
     // A read-only owned file (Git objects on Windows): clear only its own write bit, revalidate, then retry.
     if(error.code!=='EPERM'||entry.kind!=='file')throw error;
     await fs.chmod(io(file),0o666);
     // chmod changes ctime: the same file identity, still unlinked and plain, is what must hold now.
     const after=await stat(file);if(!after?.isFile()||after.isSymbolicLink()||after.nlink!==1n||identity(after)!==entry.identity)throw error;
     await fs.unlink(io(file));
    });
    return true;
   },retries);
   if(await stat(file))throw Error('Owned storage entry remains after removal');
   if(removed&&entry.kind!=='directory'){removedBytes+=entry.bytes;removedFiles++;}
  }catch(error){errors.push(failure(file,error));break;} // stop before touching more of a changed/uncertain tree
 }
 return report();
}
