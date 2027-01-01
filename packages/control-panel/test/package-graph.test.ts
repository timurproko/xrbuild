import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {Panel,lockImporters,packageGraphReady} from '../src/panel.ts';
import {temporaryDirectory} from '@xr-build/test-runner/temp';
import {discoverProjectCatalog} from '../src/extension-catalog.ts';
import {REPO} from '../src/env.ts';

const hub={send(){}} as ConstructorParameters<typeof Panel>[2];
// What pnpm 9.15.9 writes for the workspace template with one app, projects/unsorted/plain. With a dependency it writes
// the same lock to node_modules/.pnpm/lock.yaml; without one it writes no node_modules at all.
const LOCK_WITH_DEPENDENCY="lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\n\nimporters:\n\n  .: {}\n\n  projects/unsorted/plain:\n    dependencies:\n      picocolors:\n        specifier: 1.1.1\n        version: 1.1.1\n\npackages:\n\n  picocolors@1.1.1:\n    resolution: {integrity: sha512-xceH2snhtb5M9liqDsmEw56le376mTZkEX/jEb/RxNFyegNul7eNslCXP9FDj/Lcu0X8KEyMceP2ntpaHrDEVA==}\n\nsnapshots:\n\n  picocolors@1.1.1: {}\n";
const LOCK_WITHOUT_DEPENDENCIES="lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\n\nimporters:\n\n  .: {}\n\n  projects/unsorted/plain: {}\n";

test('workspace package readiness detects stale locks and package manifests',async(t)=>{
  const root=await temporaryDirectory(t,{prefix:'panel-package-graph'});
  assert.equal(await packageGraphReady(root),false);
  await fs.writeFile(path.join(root,'package.json'),'{}\n');
  await fs.mkdir(path.join(root,'node_modules'),{recursive:true});
  assert.equal(await packageGraphReady(root),false,'an installed directory without a graph stamp is stale');
  const panel=new Panel('core',root,hub,root,true);
  await panel.ensureInstalled({line(){},async run(){}});
  assert.equal(await packageGraphReady(root),true,'a successful setup records the package manifests it installed');
  await fs.writeFile(path.join(root,'pnpm-lock.yaml'),LOCK_WITH_DEPENDENCY.replaceAll('\n','\r\n'));
  assert.equal(await packageGraphReady(root),false,'a graph whose lock pins a dependency needs the virtual-store lock');
  await fs.mkdir(path.join(root,'node_modules','.pnpm'),{recursive:true});
  await fs.writeFile(path.join(root,'node_modules','.pnpm','lock.yaml'),LOCK_WITH_DEPENDENCY);
  assert.equal(await packageGraphReady(root),true,'line endings do not make an installed graph stale');
  await fs.writeFile(path.join(root,'package.json'),'{"private":true}\n');
  assert.equal(await packageGraphReady(root),false,'a changed package manifest requires setup even when the lock copies still match');
  await panel.ensureInstalled({line(){},async run(){}});
  assert.equal(await packageGraphReady(root),true);
  await fs.writeFile(path.join(root,'pnpm-lock.yaml'),LOCK_WITH_DEPENDENCY.replaceAll('1.1.1','1.1.0').replaceAll('\n','\r\n'));
  assert.equal(await packageGraphReady(root),false,'a pulled lockfile change requires setup before import');
});

test('user and repository workspaces refresh mutable graphs while explicit workspaces stay frozen',async(t)=>{
  const root=await temporaryDirectory(t,{prefix:'panel-package-install'});
  await fs.writeFile(path.join(root,'package.json'),'{}\n');
  const commands:string[]=[];
  const projectModules=path.join(root,'projects','unsorted','new-app','node_modules');
  const context={line(){},async run(_command:string,args:string[]){
    commands.push(args.at(-1)??'');
    if(await fs.access(path.join(root,'projects','unsorted','new-app','package.json')).then(()=>true,()=>false)) await fs.mkdir(projectModules,{recursive:true});
  }};
  const userPanel=new Panel('core',root,hub,root,true);
  await userPanel.ensureInstalled(context);
  assert.deepEqual(commands,['corepack pnpm install --no-frozen-lockfile']);
  commands.length=0;
  await fs.mkdir(path.join(root,'projects','unsorted','new-app'),{recursive:true});
  await fs.writeFile(path.join(root,'projects','unsorted','new-app','package.json'),'{"dependencies":{"vite":"1.0.0"}}\n');
  await userPanel.ensureInstalled(context);
  assert.deepEqual(commands,['corepack pnpm install --no-frozen-lockfile'],'a new user project refreshes the generated lock and links');
  assert.equal(await packageGraphReady(root),true);
  commands.length=0;
  await fs.rm(projectModules,{recursive:true,force:true});
  assert.equal(await packageGraphReady(root),false,'recreating the same project cannot reuse a stamp when its local dependency links are gone');
  await userPanel.ensureInstalled(context);
  assert.deepEqual(commands,['corepack pnpm install --no-frozen-lockfile'],'missing project links are restored before its dev script runs');
  commands.length=0;
  await fs.writeFile(path.join(root,'projects','unsorted','new-app','package.json'),'{"dependencies":{"vite":"2.0.0"}}\n');
  const repositoryPanel=new Panel('core',root,hub,root,true);
  await repositoryPanel.ensureInstalled(context);
  assert.deepEqual(commands,['corepack pnpm install --no-frozen-lockfile'],'repository development workspaces repair their lock after pulled package changes');
  commands.length=0;
  await fs.writeFile(path.join(root,'projects','unsorted','new-app','package.json'),'{"dependencies":{"vite":"3.0.0"}}\n');
  const explicitPanel=new Panel('core',root,hub);
  await explicitPanel.ensureInstalled(context);
  assert.deepEqual(commands,['corepack pnpm install --frozen-lockfile'],'arbitrary explicit workspaces still require a committed current lockfile');
});

test('with a lockfile, only the folders it installs need dependency links',async(t)=>{
  const root=await temporaryDirectory(t,{prefix:'panel-package-importers'});
  const lock="lockfileVersion: '9.0'\r\n\r\nimporters:\r\n\r\n  .: {}\r\n\r\n  plugins/pack:\r\n    dependencies:\r\n      png:\r\n        specifier: 1.0.0\r\n\r\npackages:\r\n\r\n  png@1.0.0:\r\n    resolution: {}\r\n";
  assert.deepEqual([...lockImporters(lock)],['.','plugins/pack']);
  const write=async(file:string,value:string)=>{await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true});await fs.writeFile(path.join(root,file),value);};
  await write('package.json','{}\n'); await write('pnpm-lock.yaml',lock); await write('node_modules/.pnpm/lock.yaml',lock);
  await write('plugins/pack/package.json','{"dependencies":{"png":"1.0.0"}}\n'); await write('plugins/pack/node_modules/png/package.json','{}');
  // Archived projects and nested file: libraries are not workspace members: pnpm never links them in place.
  await write('projects/archive/old/package.json','{"dependencies":{"vite":"1.0.0"}}\n');
  await new Panel('core',root,hub,root,true).ensureInstalled({line(){},async run(){}});
  assert.equal(await packageGraphReady(root),true,'folders outside the lockfile do not keep the workspace stale');
  await fs.rm(path.join(root,'plugins/pack/node_modules'),{recursive:true});
  assert.equal(await packageGraphReady(root),false,'an installed folder without its links is stale');
});

// A workspace whose apps declare no dependencies stayed stale after every install: pnpm writes no virtual-store lock there.
test('a workspace whose apps declare no dependencies is ready after the panel installs it',async(t)=>{
  const root=await temporaryDirectory(t,{prefix:'panel-package-empty'}), core=await temporaryDirectory(t,{prefix:'panel-package-core'});
  for(const name of ['package.json','pnpm-workspace.yaml']) await fs.copyFile(path.join(REPO,'templates','workspace',name),path.join(root,name));
  await fs.mkdir(path.join(root,'projects','unsorted','plain'),{recursive:true});
  await fs.writeFile(path.join(root,'projects','unsorted','plain','package.json'),'{"name":"plain","private":true}\n');
  const panel=new Panel(core,root,hub,root,true);
  await panel.ensureInstalled({line(){},async run(){await fs.writeFile(path.join(root,'pnpm-lock.yaml'),LOCK_WITHOUT_DEPENDENCIES);}});
  assert.equal(await packageGraphReady(root),true);
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'notice'}),{action:'notice'}),null,'the Rebuild needed notice does not list workspace packages');
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'package'}),{action:'package'}),null,'Build package is not refused');
  // pnpm removes the virtual-store lock at the install after the last dependency goes, so one left over means that install has not run.
  await fs.mkdir(path.join(root,'node_modules','.pnpm'),{recursive:true});
  await fs.writeFile(path.join(root,'node_modules','.pnpm','lock.yaml'),LOCK_WITH_DEPENDENCY);
  assert.equal(await packageGraphReady(root),false,'a virtual-store lock left from an earlier dependency is stale');
});

// XR2-1144: the Embedded Headset package Debug test copies UI Kit into the workspace and then asks for a package.
async function copiedAppFixture(t:Parameters<typeof temporaryDirectory>[0]){
  const root=await temporaryDirectory(t,{prefix:'panel-package-copy'}), core=await temporaryDirectory(t,{prefix:'panel-package-core'});
  await fs.writeFile(path.join(root,'package.json'),'{}\n');
  const panel=new Panel(core,root,hub,root,true);
  await panel.ensureInstalled({line(){},async run(){}});
  assert.equal(await packageGraphReady(root),true);
  // What Duplicate writes: a project with its package.json and a runtime/package.json.
  const dir=path.join(root,'projects','core','pc-headset-package-686d1e06');
  await fs.mkdir(path.join(dir,'runtime'),{recursive:true});
  await fs.writeFile(path.join(dir,'xrb-project.json'),JSON.stringify({name:'Embedded Check',kind:'app',entry:'dist'}));
  await fs.writeFile(path.join(dir,'package.json'),'{"name":"pc-headset-package-686d1e06","private":true}\n');
  await fs.writeFile(path.join(dir,'runtime','package.json'),'{"name":"runtime","private":true}\n');
  return {root,core,panel,dir};
}

test('a package request is not refused for app copies in projects/, while notice and rebuild still see them',async(t)=>{
  const {root,panel}=await copiedAppFixture(t);
  assert.equal(await packageGraphReady(root),false,'the full graph sees the new app packages');
  assert.equal(await packageGraphReady(root,'packagers'),true);
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'package'}),{action:'package'}),null);
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'notice'}),{action:'notice'})?.entry.id,'workspace-packages','the Rebuild needed notice keeps the full comparison');
  for(const action of ['startup','rebuild'] as const)
    assert.ok((await panel.preparations.pending({action})).some(item=>item.entry.id==='workspace-packages'),`${action} keeps the full comparison`);
  await fs.writeFile(path.join(root,'package.json'),'{"private":true}\n');
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'package'}),{action:'package'})?.entry.id,'workspace-packages','a changed workspace package still refuses a package request');
});

test('removing an app copy leaves an installed workspace ready',async(t)=>{
  const {root,core,panel,dir}=await copiedAppFixture(t);
  const copy=(await discoverProjectCatalog(core,root,root)).projects.find(record=>record.project.dir===dir)!.project;
  // The package job installs the copy's packages in its own job, which restamps the graph with the copy in it.
  await panel.ensureInstalled({line(){},async run(){}});
  assert.equal(await packageGraphReady(root),true);
  await panel.deleteProject(copy);
  await assert.rejects(fs.access(dir));
  assert.equal(await packageGraphReady(root),true,'no Rebuild needed notice, background install or restart follows the removal');
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({action:'notice'}),{action:'notice'}),null);
});

test('installing the headset Packaging library does not stale the workspace graph', async t => {
  const root = await temporaryDirectory(t, { prefix: 'package-toolchain' });
  await fs.writeFile(path.join(root, 'package.json'), '{}\n');
  const panel = new Panel('core', root, hub, root, true);
  await panel.ensureInstalled({ line() {}, async run() {} });
  const library = path.join(root, 'config/plugins/platform-headset/toolchains/packaging-library-1');
  await fs.mkdir(library, { recursive: true });
  await fs.writeFile(path.join(library, 'package.json'), '{"name":"packaging-library"}');
  assert.equal(await packageGraphReady(root), true);
  assert.equal(await packageGraphReady(root, 'packagers'), true);
  assert.equal(panel.preparations.refusal(await panel.preparations.pending({ action: 'package' }), { action: 'package' }), null);
  await fs.mkdir(path.join(root, 'plugins/other'), { recursive: true });
  await fs.writeFile(path.join(root, 'plugins/other/package.json'), '{}');
  assert.equal(await packageGraphReady(root, 'packagers'), false);
});
