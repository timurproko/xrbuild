// Establish a durable exclusion before writing secrets, including workspaces not yet initialized with Git.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {inside,plain,read} from './ownership.mjs';
const git=promisify(execFile);
export async function ignoreSigningStorage(paths){
 if(!paths.workspace)throw Error('Signing requires an explicit workspace owner');
 const signing=path.join(paths.config,'signing'),workspace=path.resolve(paths.workspace);
 if(!inside(workspace,signing))throw Error('Signing storage is outside the workspace');
 await plain(workspace,true);await fs.mkdir(workspace,{recursive:true});
 let repo=null;for(let dir=workspace;;dir=path.dirname(dir)){
  if(await fs.lstat(path.join(dir,'.git')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;})){repo=dir;break;}
  if(path.dirname(dir)===dir)break;
 }
 const relative=path.relative(workspace,signing).split(path.sep).join('/');
 const env={...process.env};for(const key of Object.keys(env))if(/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG.*|CEILING_DIRECTORIES)$/i.test(key))delete env[key];
 const options={env,windowsHide:true,maxBuffer:1024*1024};
 if(repo){const result=await git('git',['-C',repo,'ls-files','--',path.relative(repo,signing).split(path.sep).join('/')],options);if(result.stdout.trim())throw Error('Signing storage is tracked by Git; preserve the identity and remove signing paths from version control before building.');}
 const file=path.join(workspace,'.gitignore');await plain(file,true);
 let contents='';try{contents=(await read(file,1024*1024)).toString('utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
 const pattern='/'+relative+'/';
 // Append at the end so earlier negated rules cannot accidentally admit the new signing directory.
 if(!contents.trimEnd().endsWith(pattern))await fs.appendFile(file,(contents&&!contents.endsWith('\n')?'\n':'')+pattern+'\n',{mode:0o600});
 if(repo)try{await git('git',['-C',workspace,'check-ignore','--no-index','-q','--',relative+'/identity-probe'],options);}catch{throw Error('Could not protect signing storage from Git; no identity created.');}
}
