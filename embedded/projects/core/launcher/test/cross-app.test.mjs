import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {createRequire} from 'node:module';
const core=process.env.XRB_CORE;
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const coreModules=createRequire(path.join(core,'packages/plugin-api/index.ts'));
const {componentApp}=await import(pathToFileURL(coreModules.resolve('@xr-build/react/testing')));
const {createProject}=await import(pathToFileURL(coreModules.resolve('@xr-build/control-panel/dev')));
test('a separate consumer mounts exported app scenes under one runtime and releases removed subtrees',async t=>{
 const workspace=await temporaryDirectory(t,{prefix:'cross-app-consumer'});
 await createProject(core,workspace,'library','Library','combined');const root=path.join(workspace,'consumer');await fs.mkdir(path.join(root,'src'),{recursive:true});
 await fs.writeFile(path.join(root,'src/main.tsx'),`import React from 'react';
import {mountApp} from '@app/runtime/react';
import {UiKitScene} from '@app/ui-components';
import {LauncherScene} from '@scene/launcher';
import {AppScene} from '@scene/library';
export const mount=mountApp(document.body,<><UiKitScene/><LauncherScene/><AppScene title="Nested"/></>,{runtime:{pointer:false}});
export function removeShowcase(){mount.update(<><LauncherScene/><AppScene title="Nested"/></>);}
export function dispose(){return mount.dispose();}
await mount.ready;`);
 const state=await componentApp(root,{aliases:{'@scene/launcher':path.join(core,'embedded/projects/core/launcher/src/index.ts'),'@scene/library':path.join(workspace,'projects/unsorted/library/src/index.ts')}});
 try{
  assert.equal(state.exports.mount.app,state.app);assert.equal(state.calls.filter(c=>c==='loop.start').length,1);assert.ok(state.app.scene.getObjectByName('app-title'));
  const targets=state.app.runtime.interaction.targets.size;assert.ok(targets>19);state.tick(1000);
  state.exports.removeShowcase();await new Promise(r=>setTimeout(r,40));assert.ok(state.app.runtime.interaction.targets.size<targets);assert.equal(state.calls.filter(c=>c==='loop.start').length,1);state.tick(1016);
  await state.exports.dispose();assert.equal(state.app.runtime.interaction.targets.size,0);assert.equal(state.pending.size,0);
 }finally{await state.dispose();}
});
