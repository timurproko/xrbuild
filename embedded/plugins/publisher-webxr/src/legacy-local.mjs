// Explicit copy-only import. The legacy store is read-only and never retired by this operation; a separate explicit
// retirement removes it only after a completed import whose recorded files still match it exactly, with nothing extra.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {contextPaths,plain,readJson,writeJson,exclusive} from './ownership.mjs';
import {tree,copy,inventory,catalog} from './local-service.mjs';
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function card(value){if(value===undefined)return{};if(!value||typeof value.name!=='string'||!value.name.trim()||value.name.length>120||typeof value.description!=='string'||value.description.length>400||typeof value.icon?.default!=='boolean'||typeof value.icon?.model!=='boolean'||!/^[a-z][a-z0-9-]{0,31}$/.test(value.icon.color??'')||!/^[a-z][a-z0-9-]{0,31}$/.test(value.icon.shape??''))throw Error('Legacy publication card is invalid; preserve it');return{card:{name:value.name,description:value.description,icon:{default:value.icon.default,model:value.icon.model,color:value.icon.color,shape:value.icon.shape}}};}
async function inspect(context){
  const paths=await contextPaths(context),source=path.join(paths.workspace,'.xrb/local-publication'),target=path.join(paths.stateRoot,'local');await plain(source);
  const facts=[],files=new Map(),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),name=file=>path.relative(source,file).split(path.sep).join('/');
  const metadata=async file=>{const result=await readJson(file,null);const raw=await fs.readFile(file);files.set(name(file),sha(raw));facts.push([path.relative(source,file),sha(raw),JSON.stringify(result)]);return result;};
  const account=async(folder,content)=>{for(const relative of content.files)files.set(name(path.join(folder,relative)),sha(await fs.readFile(path.join(folder,relative))));};
  const original=await metadata(path.join(source,'inventory.json'));
  if(!original||!Array.isArray(original.publications)||original.version!==undefined&&original.version!==1)throw Error('Legacy inventory is invalid; preserve it');
  const publications=[],catalogs=[],routes=[],snapshots=[];
  for(const entry of original.publications){
    if(!ID.test(entry?.id??'')||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(entry?.slug??'')||['assets','archive','root'].includes(entry.slug)||!Number.isFinite(entry.publishedMs))throw Error('Legacy publication identity or route is invalid');const folder=path.join(source,'site/apps',entry.slug??''),content=await tree(folder);await account(folder,content);facts.push(['route',entry.id,entry.slug,content.digest]);
    publications.push({id:entry.id,slug:entry.slug,publishedMs:entry.publishedMs,digest:content.digest,...(entry.releaseId?{releaseId:entry.releaseId,version:entry.version}:{}),...card(entry.card)});routes.push({folder,slug:entry.slug,digest:content.digest});
  }
  const data=inventory({version:1,publications}),releaseRoot=path.join(source,'releases'),releaseStat=await plain(releaseRoot);
  const ids=new Set(publications.map(p=>p.id));if(releaseStat){if(!releaseStat.isDirectory())throw Error('Legacy release root is invalid');for(const entry of await fs.readdir(releaseRoot,{withFileTypes:true})){if(!ID.test(entry.name)||!entry.isDirectory()||entry.isSymbolicLink())throw Error('Unclassified legacy release storage requires manual review');ids.add(entry.name);}}
  for(const id of [...ids].sort()){
    const folder=path.join(releaseRoot,id),file=path.join(folder,'catalog.json'),present=await plain(file);let current={releases:[],requested:null};
    if(present)current=await metadata(file);else if(await plain(folder))throw Error('Legacy release folder lacks its catalog; preserve it');
    if(!current||current.version!==undefined&&(current.version!==1||current.publicationId!==id))throw Error('Legacy release catalog belongs to another version or identity');
    const c=catalog({version:1,publicationId:id,releases:current.releases,requested:current.requested},id);
    if(await plain(folder)){const expected=new Set(['catalog.json',...c.releases.map(r=>r.releaseId)]);for(const name of await fs.readdir(folder))if(!expected.has(name))throw Error('Uncatalogued legacy release requires manual review');}
    for(const r of c.releases){const from=path.join(folder,r.releaseId),content=await tree(from);if(content.digest!==r.digest)throw Error('Legacy retained release is corrupt; preserve it');await account(from,content);facts.push(['release',id,r.releaseId,content.digest]);snapshots.push({folder:from,id,releaseId:r.releaseId,digest:r.digest});}
    const live=publications.find(p=>p.id===id);if(live?.releaseId){const r=c.releases.find(r=>r.releaseId===live.releaseId);if(!r||r.digest!==live.digest)throw Error('Legacy live route does not match its retained release');}
    catalogs.push(c);
  }
  return{source,target,data,catalogs,routes,snapshots,files:[...files].sort(([a],[b])=>a<b?-1:a>b?1:0),revision:createHash('sha256').update(JSON.stringify(facts)).digest('hex')};
}
export async function reviewLegacyLocal(context){const plan=await inspect(context);return{revision:plan.revision,publications:plan.data.publications.length,releases:plan.snapshots.length,requiresExplicitConfirmation:true,sourcePreserved:true};}
export async function importLegacyLocal(context,{revision,confirm}={}){
  if(confirm!=='import-reviewed-local-publications'||typeof revision!=='string')throw Error('Explicit reviewed local-publication import confirmation is required');
  const plan=await inspect(context);if(plan.revision!==revision)throw Error('Legacy publications changed; review again');
  return exclusive(plan.target,async()=>{
    if((await fs.readdir(plan.target)).some(name=>name!=='operation.lock'))throw Error('New publisher state already exists; never overwrite it');
    const receipt=path.join(plan.target,'transaction.json');await writeJson(receipt,{version:1,owner:'publisher:local',state:'writing'});
    try{
      for(const route of plan.routes)await copy(route.folder,path.join(plan.target,'site/apps',route.slug),route.digest);
      for(const snapshot of plan.snapshots)await copy(snapshot.folder,path.join(plan.target,'releases',snapshot.id,snapshot.releaseId),snapshot.digest);
      for(const c of plan.catalogs)await writeJson(path.join(plan.target,'releases',c.publicationId,'catalog.json'),c);
      await writeJson(path.join(plan.target,'inventory.json'),plan.data);
      if((await inspect(context)).revision!==revision)throw Error('Legacy publications changed during import; preserve both stores for review');
      await writeJson(path.join(plan.target,'legacy-import.json'),{version:1,owner:'publisher:local',revision,completedMs:Date.now(),files:plan.files});
      await writeJson(receipt,{version:1,owner:'publisher:local',state:'complete'});return{publications:plan.routes.length,releases:plan.snapshots.length,sourcePreserved:true};
    }catch(error){await writeJson(receipt,{version:1,owner:'publisher:local',state:'failed'}).catch(()=>{});throw error;}
  });
}

// Retirement of the legacy source after import. Read-only review first; every reason that keeps it is named per file.
const RETIRE='retire-imported-local-publications';
async function retirement(context){
  const paths=await contextPaths(context),source=path.join(paths.workspace,'.xrb/local-publication'),target=path.join(paths.stateRoot,'local');
  const item='publisher-webxr:legacy-local-source',reasons=[],leftovers=[];
  for(const entry of await fs.readdir(path.join(paths.workspace,'.xrb'),{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return[];throw error;}))
    if(/^local-publication\.retired-[a-f0-9-]{36}$/.test(entry.name)&&entry.isDirectory()&&!entry.isSymbolicLink())leftovers.push(path.join(paths.workspace,'.xrb',entry.name));
  const stat=await plain(source);if(!stat)return{item,source,target,leftovers,absent:true,reasons,revision:null};
  if(!stat.isDirectory())reasons.push({reason:'unclassified-source'});
  const receipt=await readJson(path.join(target,'legacy-import.json'),null).catch(error=>{reasons.push({reason:'import-receipt-unreadable',error:error.message});return null;});
  const recorded=receipt?.version===1&&receipt.owner==='publisher:local'&&typeof receipt.revision==='string'&&Array.isArray(receipt.files)&&receipt.files.every(f=>Array.isArray(f)&&typeof f[0]==='string'&&/^[a-f0-9]{64}$/.test(f[1]??''))?new Map(receipt.files):null;
  if(!recorded&&!reasons.length)reasons.push({reason:'import-not-completed'});
  const transaction=await readJson(path.join(target,'transaction.json'),null).catch(()=>null);if(recorded&&transaction?.state!=='complete')reasons.push({reason:'new-store-transaction-incomplete'});
  if(await plain(path.join(source,'operation.lock')))reasons.push({reason:'legacy-writer-active',file:'operation.lock'});
  const prefs=await readJson(path.join(paths.workspace,'xrb-plugins.json'),{disabled:[]}).catch(()=>({disabled:[]}));
  if(await plain(path.join(paths.workspace,'plugins/publisher-webxr'))&&!(Array.isArray(prefs?.disabled)&&prefs.disabled.includes('workspace:publisher-webxr')))reasons.push({reason:'legacy-service-enabled'});
  const seen=new Map();
  async function walk(dir,prefix=''){for(const entry of(await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const relative=prefix+entry.name,file=path.join(dir,entry.name);
    if(entry.isSymbolicLink()||!entry.isDirectory()&&!entry.isFile()){reasons.push({reason:'unclassified-entry',file:relative});continue;}
    if(entry.isDirectory()){await walk(file,relative+'/');continue;}
    seen.set(relative,createHash('sha256').update(await fs.readFile(file)).digest('hex'));
  }}
  if(stat.isDirectory())await walk(source);
  if(recorded){
    for(const [relative,hash] of seen)if(relative!=='operation.lock'){if(!recorded.has(relative))reasons.push({reason:'unique-extra-file',file:relative});else if(recorded.get(relative)!==hash)reasons.push({reason:'changed-since-import',file:relative});}
    for(const relative of recorded.keys())if(!seen.has(relative))reasons.push({reason:'missing-since-import',file:relative});
  }
  const revision=createHash('sha256').update(JSON.stringify([receipt?.revision??null,[...seen].sort(([a],[b])=>a<b?-1:a>b?1:0),reasons])).digest('hex');
  return{item,source,target,leftovers,absent:false,reasons,revision};
}
const keptBecause=reasons=>reasons.length===1?reasons[0].reason:'multiple-reasons';
/** Read-only: whether the legacy local store may be retired, and the exact reasons it is kept. Never deletes. */
export async function reviewLegacyRetirement(context){const r=await retirement(context);
  return{revision:r.revision,eligible:!r.absent&&!r.reasons.length,reasons:r.reasons,leftovers:r.leftovers.length,requiresExplicitConfirmation:true,
    outcome:r.absent?{item:r.item,result:'removed',reason:'already-absent'}:r.reasons.length?{item:r.item,result:'kept',reason:keptBecause(r.reasons),reasons:r.reasons}:{item:r.item,result:'kept',reason:'awaiting-explicit-retirement'}};}
/** Explicit retirement after review: removes the legacy source only when the review still finds it imported and identical. */
export async function retireLegacyLocal(context,{revision,confirm}={}){
  if(confirm!==RETIRE||typeof revision!=='string'&&revision!==null)throw Error('Explicit reviewed legacy retirement confirmation is required');
  const first=await retirement(context);
  // Without the new store there is no completed import to lock against: report why the source is kept, create nothing.
  if(!await plain(first.target)){if(first.revision!==revision)throw Error('Legacy publications changed; review again');
    return{outcomes:[first.absent?{item:first.item,result:'removed',reason:'already-absent'}:{item:first.item,result:'kept',reason:keptBecause(first.reasons),reasons:first.reasons}]};}
  return exclusive(first.target,async()=>{
    const r=await retirement(context),outcomes=[];if(r.revision!==revision)throw Error('Legacy publications changed; review again');
    for(const folder of r.leftovers)outcomes.push(await fs.rm(folder,{recursive:true,maxRetries:3}).then(()=>({item:r.item+':retired',result:'removed',reason:'recovered-interrupted-removal'}),error=>({item:r.item+':retired',result:'failed',reason:'removal-error',error:error.message,pending:true})));
    if(r.absent)return{outcomes:[...outcomes,{item:r.item,result:'removed',reason:'already-absent'}]};
    if(r.reasons.length)return{outcomes:[...outcomes,{item:r.item,result:'kept',reason:keptBecause(r.reasons),reasons:r.reasons}]};
    // Renamed out of the legacy path first, so an interrupted delete never leaves a half store the old service could read.
    const retired=path.join(path.dirname(r.source),'local-publication.retired-'+randomUUID());await fs.rename(r.source,retired);
    return fs.rm(retired,{recursive:true,maxRetries:3}).then(()=>({outcomes:[...outcomes,{item:r.item,result:'removed',reason:'imported-and-equivalent'}]}),
      error=>({outcomes:[...outcomes,{item:r.item,result:'failed',reason:'removal-error',error:error.message,pending:true}]}));
  });
}
