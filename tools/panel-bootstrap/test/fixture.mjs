import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {onTeardown,temporaryDirectorySync} from '../../test-runner/temp.mjs';
import {createCoordinator} from '../bootstrap.mjs';
export const task = path.resolve(import.meta.dirname, '../../..');
export function fixture(t) {
  const root = temporaryDirectorySync(t,{prefix:'startup'});
  const put = (file, value) => { fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true}); fs.writeFileSync(path.join(root,file),value); };
  put('package.json',JSON.stringify({name:'fixture-core',private:true,packageManager:'pnpm@9.15.9'}));
  put('pnpm-workspace.yaml','packages:\n  - packages/*\n  - tools/*\n'); put('pnpm-lock.yaml',"lockfileVersion: '9.0'\n");
  put('packages/control-panel/package.json',JSON.stringify({name:'fixture-panel',dependencies:{'fixture-lib':'1.2.3'}}));
  fs.mkdirSync(path.join(root,'tools'),{recursive:true});
  const install = (version = '1.2.3') => { put('packages/control-panel/node_modules/fixture-lib/package.json',JSON.stringify({name:'fixture-lib',version,main:'index.js'})); put('packages/control-panel/node_modules/fixture-lib/index.js','module.exports = true;\n'); };
  const cleanups=[];
  onTeardown(t,async()=>{for(const cleanup of cleanups.reverse())await cleanup();});
  const coordinator = async (deps = {}, extra = {}) => {
    const c = await createCoordinator({root,directory:path.join(root,'runtime'),pipe:process.platform === 'win32' ? undefined : '\0xr-test-' + randomBytes(12).toString('hex'),pollInterval:5,startTimeout:200,releaseDelay:60000,...extra,deps:{inUse:()=>false,...deps}});
    cleanups.push(()=>c.close()); return c;
  };
  return {root,put,install,coordinator,cleanup:fn=>cleanups.push(fn),target:{mode:'repository',workspace:path.join(root,'workspace'),projects:path.join(root,'workspace'),port:45678,explicit:true}};
}
export async function state(message) {
  const u = new URL(message.url); return (await fetch(u.origin + '/api/state',{headers:{authorization:'Bearer '+u.hash.slice(1)}})).json();
}
export function action(message, route = '/api/start', overrides = {}) {
  const u = new URL(message.url); return fetch(u.origin+route,{method:'POST',headers:{origin:u.origin,authorization:'Bearer '+u.hash.slice(1)},...overrides});
}
export async function until(read, predicate, timeout = 3000) {
  const deadline = Date.now()+timeout;
  while(Date.now()<deadline) { const value = await read(); if(predicate(value)) return value; await new Promise(r=>setTimeout(r,10)); }
  throw Error('Fixture state did not settle');
}
export function copyBootstrap(f) {
  for(const file of ['runtime.mjs','windows-listeners.mjs','bootstrap.mjs','child.mjs','selection.mjs']) f.put('tools/panel-bootstrap/'+file,fs.readFileSync(path.join(task,'tools/panel-bootstrap',file)));
  // This fixture copies the dependency-free executable, not the real package's test graph.
  const manifest=JSON.parse(fs.readFileSync(path.join(task,'tools/panel-bootstrap/package.json'),'utf8'));
  delete manifest.devDependencies;
  f.put('tools/panel-bootstrap/package.json',JSON.stringify(manifest));
  fs.cpSync(path.join(task,'tools/panel-bootstrap/ui'),path.join(f.root,'tools/panel-bootstrap/ui'),{recursive:true});
  for(const file of ['design-system/design-system.css','design-system/design-system.js','design-system/enhancers/job-log.js','design-system/enhancers/scrollbars.js','design-system/enhancers/workspace-layout.js','design-system/enhancers/range-control.js','design-system/enhancers/tab-reorder.js','design-system/enhancers/horizontal-drop.js','design-system/enhancers/dom-controls.js','design-system/enhancers/dropdown.js','design-system/enhancers/icons.js','design-system/enhancers/floating.js','design-system/enhancers/tooltips.js','design-system/enhancers/tabs.js','design-system/enhancers/panel-motion.js','design-system/enhancers/identity-chips.js','design-system/enhancers/field-text.js','design-system/enhancers/number-steppers.js','design-system/enhancers/color-popover.js','design-system/enhancers/run-status.js','design-system/enhancers/sidebar-splitter.js','shared/react-root.js','design-system/theme.js']) f.put('packages/control-panel/ui/'+file,fs.readFileSync(path.join(task,'packages/control-panel/ui',file)));
}
