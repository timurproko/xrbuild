import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {temporaryDirectory} from '@xr-build/test-runner/temp';
import {readToolLinks,validateToolLinks,TOOLS_FILE} from '../src/navigation.ts';
import {panelOrigin,panelDestination,toolDestination,managedToolDestination,navigationItems,requestedNavigation,menuKeyboard,shouldReportNavigationError,isRestartingResponse,isPanelUnavailable,isReplacementPanel,restartPanelInPlace} from '../ui/features/shell/navigation.js';
import { MORE_ITEMS, STATUS_ITEMS } from '../ui/features/console/status-bar.js';
import { appSource } from './app-source.ts';
import { ApiError } from '../ui/shared/panel-api-error.js';
import { isRestartUndelivered, RESTART_UNDELIVERED_CODE, RESTART_UNDELIVERED_MESSAGE } from '../ui/shared/models/panel-availability.ts';
const fixture={id:'tracker',label:'Hand Tracking',url:'http://127.0.0.1:5220/'};
test('tool links are bounded local navigation metadata, not commands or credentials',()=>{
  assert.deepEqual(validateToolLinks({tools:[{...fixture,command:'ignored'}]}),[fixture]);
  for(const url of ['https://example.test/','http://example.test:5220/','http://127.0.0.1/','http://u:p@127.0.0.1:5220/','javascript:alert(1)','http://127.0.0.1:5220/?token=secret','http://127.0.0.1:5220/#fragment'])assert.throws(()=>validateToolLinks({tools:[{...fixture,url}]}),/URL/);
  for(const tools of [[fixture,fixture],[{...fixture,id:'projects'}],[{...fixture,id:'settings'}],[{...fixture,id:'design-system'}],[{...fixture,id:'update'}],[{...fixture,id:'../escape'}],[{...fixture,label:'x'.repeat(61)}],[{...fixture,label:'bad\nlabel'}],Array(13).fill(fixture)])assert.throws(()=>validateToolLinks({tools}));
  assert.throws(()=>validateToolLinks({tools:{}}));assert.throws(()=>validateToolLinks({tools:[{...fixture,passPanelOrigin:'no'}]}),/passPanelOrigin/);
  assert.deepEqual(validateToolLinks({tools:[{...fixture,url:'http://127.0.0.1:5220/sample-tool/',passPanelOrigin:false}]}),[{...fixture,url:'http://127.0.0.1:5220/sample-tool/',passPanelOrigin:false}]);
  const managed={id:'managed',label:'Managed Tool',route:'/managed/',module:'tools/managed.mjs',endpoints:['/__managed/']};assert.deepEqual(validateToolLinks({tools:[managed]}),[managed]);
  for(const tool of [{...managed,url:fixture.url},{...managed,route:'/api/'},{...managed,route:'/design-system/'},{...managed,module:'../escape.mjs'},{...managed,module:'tools/managed.js'},{...managed,endpoints:['/api/']},{...managed,endpoints:['/__same/','/__same/']}])assert.throws(()=>validateToolLinks({tools:[tool]}));
  assert.throws(()=>validateToolLinks({tools:[managed,{...managed,id:'other',route:'/managed/child/'}]}),/non-overlapping/);
  assert.deepEqual(validateToolLinks({tools:[{...managed,aliases:['/legacy/']}]}),[{...managed,aliases:['/legacy/']}]);
  for(const aliases of [['/api/'],['/design/'],['/managed/'],['/legacy/','/legacy/'],['/legacy/','/legacy/child/'],['//foreign/'],['/../escape/'],Array(9).fill('/old/')])assert.throws(()=>validateToolLinks({tools:[{...managed,aliases}]}));
  assert.throws(()=>validateToolLinks({tools:[{...fixture,aliases:['/old/']}]}));
  assert.throws(()=>validateToolLinks({tools:[{...managed,aliases:['/other/']},{...managed,id:'other',route:'/other/',endpoints:[]}]}));
});
test('tool configuration is optional, BOM tolerant, bounded and workspace-local',async t=>{
  const root=await temporaryDirectory(t,{prefix:'navigation'});
  assert.deepEqual(await readToolLinks(root),[]);await fs.writeFile(path.join(root,TOOLS_FILE),'\uFEFF'+JSON.stringify({tools:[fixture]}));assert.deepEqual(await readToolLinks(root),[fixture]);await fs.writeFile(path.join(root,TOOLS_FILE),'x'.repeat(16385));await assert.rejects(readToolLinks(root),/16 KiB/);await fs.writeFile(path.join(root,TOOLS_FILE),'{');await assert.rejects(readToolLinks(root),/invalid JSON/);
});
test('enabled plugins provision bounded managed menu tools and disabled plugins start nothing',async t=>{
  const root=await temporaryDirectory(t,{prefix:'plugin-navigation'}),plugin=path.join(root,'plugins','input-hands');
  await fs.mkdir(plugin,{recursive:true});await fs.writeFile(path.join(plugin,'tool.mjs'),'export const fixture=true;');const declaration={id:'hand-tracking',label:'Hand Tracking',route:'/sample-tool/',aliases:['/legacy-tool/'],module:'tool.mjs',endpoints:['/__sample/']};await fs.writeFile(path.join(plugin,'xrb-plugin.json'),JSON.stringify({title:'Hand Tracking',type:'input',version:'0.1.0',panel:{tools:[declaration]}}));
    assert.deepEqual(await readToolLinks(root),[{...declaration,module:'plugins/input-hands/tool.mjs',owner:{key:'workspace:input-hands',root:await fs.realpath(plugin),module:'tool.mjs'}}]);
    await fs.writeFile(path.join(root,'xrb-plugins.json'),JSON.stringify({disabled:['input-hands'],settings:{}}));assert.deepEqual(await readToolLinks(root),[]);
    await fs.writeFile(path.join(root,'xrb-plugins.json'),JSON.stringify({disabled:[],settings:{}}));await fs.writeFile(path.join(root,TOOLS_FILE),JSON.stringify({tools:[{...fixture,id:'hand-tracking'}]}));await assert.rejects(readToolLinks(root),/distinct across plugins/);
    await fs.writeFile(path.join(root,TOOLS_FILE),JSON.stringify({tools:[]}));await fs.writeFile(path.join(plugin,'xrb-plugin.json'),JSON.stringify({title:'Hand Tracking',type:'input',version:'0.1.0',panel:{tools:[{...declaration,url:fixture.url}]}}));await assert.rejects(readToolLinks(root),/managed route\/module/);
});
test('shared navigation has exact order, explicit active page and same-panel return',()=>{
  const items=navigationItems('http://127.0.0.1:5182',[fixture],'tracker');assert.deepEqual(items.map(i=>i.label??'separator'),['Apps','Hands','Hand Tracking','Plugins','Settings','Cameras']);assert.deepEqual(items.filter(i=>i.current).map(i=>i.id),['tracker']);
  const tool=new URL(items[2].href!);assert.equal(tool.origin,'http://127.0.0.1:5220');assert.equal(tool.searchParams.get('xrbuildPanel'),'http://127.0.0.1:5182');
  const cleanTool=new URL(navigationItems('http://127.0.0.1:5182',[{...fixture,url:'http://127.0.0.1:5220/sample-tool/',passPanelOrigin:false}],'projects')[2].href!);assert.equal(cleanTool.pathname,'/sample-tool/');assert.equal(cleanTool.search,'');assert.equal(new URL(items[3].href!).pathname,'/plugins/');assert.equal(new URL(items[4].href!).pathname,'/settings/');assert.equal(new URL(items[5].href!).pathname,'/calibration/');assert.equal(new URL(panelDestination('http://127.0.0.1:5182','restart')).searchParams.get('maintenance'),'restart','maintenance links still open the action');assert.ok(items.every(item=>!['restart','rebuild','update'].includes(item.id??'')),'not in the menu: the status bar holds them');assert.equal(new URL(items.at(-1)!.href!).pathname,'/calibration/','Cameras ends the menu: Rebuild all is in the status bar\'s More menu');
  const design=navigationItems('http://localhost:5182',[{id:'design-system',label:'Design System',url:'http://127.0.0.1:5182/design-system.html'}]).find(item=>item.id==='design-system');
  assert.equal(design?.href,'http://localhost:5182/design','the built-in link preserves the actual panel origin and theme storage');
  const devTools=[{id:'design-system',label:'Design System',url:'http://127.0.0.1:5182/design-system.html'},fixture];
  assert.deepEqual(navigationItems('http://127.0.0.1:5182',devTools).map(item=>item.label??'separator'),['Apps','Hands','Hand Tracking','Plugins','Settings','Cameras','Design']);
  assert.deepEqual(navigationItems('http://127.0.0.1:5182',devTools,'design-system',{maintenance:false}).map(item=>item.label??'separator'),['Apps','Hands','Hand Tracking','Plugins','Settings','Cameras','Design']);
  const managed=new URL(navigationItems('http://127.0.0.1:5182',[{id:'managed',label:'Managed',route:'/managed/'}],'managed')[2].href!);assert.equal(managed.href,'http://127.0.0.1:5182/managed/');
  assert.equal(panelOrigin('https://example.test'),null);assert.equal(panelOrigin('http://127.0.0.1:5182/path'),null);assert.equal(panelOrigin('http://u:p@127.0.0.1:5182'),null);assert.throws(()=>panelDestination('http://example.test:5182','projects'));assert.throws(()=>toolDestination('javascript:alert(1)','http://127.0.0.1:5182'));assert.throws(()=>managedToolDestination('/api/','http://127.0.0.1:5182'));assert.throws(()=>managedToolDestination('/settings/','http://127.0.0.1:5182'));assert.throws(()=>managedToolDestination('/design-system/','http://127.0.0.1:5182'));
});
test('stale panel navigation errors defer to the existing restart indication',()=>{
  assert.equal(shouldReportNavigationError('invalid tool URL',{outdated:true}),false);
  assert.equal(shouldReportNavigationError('invalid tool URL',{outdated:false}),true);
  assert.equal(shouldReportNavigationError('invalid tool URL',null),true);
  assert.equal(shouldReportNavigationError('',{outdated:true}),false);
});

test('a request refused while the panel restarts is not reported as an error',async()=>{
  assert.equal(isRestartingResponse({status:503,data:{error:'The panel is restarting'}}),true);
  assert.equal(isRestartingResponse({status:503,data:{error:'Service unavailable'}}),false);
  assert.equal(isRestartingResponse({status:409,data:{error:'The panel is restarting'}}),false);
  assert.equal(isRestartingResponse(new Error('The panel is restarting')),false);
  const app=await appSource();
  assert.match(app,/function report\(e\) \{[^}]*if \(isRestartingResponse\(e\)[^}]*\) return;/);
});
test('maintenance and job navigation are consumed once and only describe an action',()=>{
  const request=requestedNavigation('http://127.0.0.1:5182/?page=plugins&maintenance=rebuild&job=17&keep=1');assert.equal(request.page,'plugins');assert.equal(request.maintenance,'rebuild');assert.equal(request.job,17);assert.equal(request.cleanUrl,'http://127.0.0.1:5182/?keep=1');assert.equal(requestedNavigation(request.cleanUrl).maintenance,null);assert.equal(requestedNavigation(request.cleanUrl).job,null);assert.equal(requestedNavigation('http://127.0.0.1:5182/plugins/').page,'plugins');assert.equal(requestedNavigation('http://127.0.0.1:5182/settings/').page,'settings');assert.equal(requestedNavigation('http://127.0.0.1:5182/?maintenance=run-command&job=invalid').maintenance,null);assert.equal(requestedNavigation('http://127.0.0.1:5182/?job=0').job,null);assert.equal(requestedNavigation('http://127.0.0.1:5182/?maintenance=update').maintenance,'update');
});
test('restart recovery recognizes a new panel identity',()=>{
  const old={pid:41,instanceId:'old'},replacement={app:'ds-control-panel',pid:41,instanceId:'new'};
  assert.equal(isReplacementPanel(old,replacement),true,'a reused process id does not block identity recovery');
  assert.equal(isReplacementPanel(old,{...replacement,instanceId:'old'}),false);
  assert.equal(isReplacementPanel(old,{...replacement,app:'other'}),false);
  assert.equal(isReplacementPanel({pid:41},{app:'ds-control-panel',pid:42}),true,'older restart responses retain the pid fallback');
});
test('menu keyboard skips separators and disabled items and Escape dismisses',()=>{
  const doc:{activeElement:unknown}={activeElement:null};const items=Array.from({length:3},(_,i)=>({disabled:i===1,hidden:false,focus(){doc.activeElement=this;}}));const menu={ownerDocument:doc,querySelectorAll(){return items;}} as unknown as HTMLElement;let closed=false;
  const key=(key:string)=>menuKeyboard({key,preventDefault(){}} as KeyboardEvent,menu,()=>{closed=true;});key('ArrowDown');assert.equal(doc.activeElement,items[0]);key('ArrowDown');assert.equal(doc.activeElement,items[2]);key('ArrowDown');assert.equal(doc.activeElement,items[0]);key('End');assert.equal(doc.activeElement,items[2]);key('Home');assert.equal(doc.activeElement,items[0]);key('Escape');assert.equal(closed,true);
});
test('panel keeps navigation above maintenance and runs restart and rebuild in place',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui'),html=await fs.readFile(path.join(ui,'pages/index.html'),'utf8'),app=await appSource(),style=await fs.readFile(path.join(ui,'design-system/design-system.css'),'utf8'),navigation=await fs.readFile(path.join(ui,'features/shell/navigation.js'),'utf8'),rebuild=await fs.readFile(path.join(ui,'features/console/rebuild-dialog.ts'),'utf8'),panel=await fs.readFile(path.resolve(import.meta.dirname,'../src/panel.ts'),'utf8'),pluginRoutes=await fs.readFile(path.resolve(import.meta.dirname,'../src/features/plugins/routes.ts'),'utf8');
  assert.match(html,/id="panel-menu"[^>]*><\/div>/);assert.doesNotMatch(html,/id="panel-home"|id="host-rebuild"|id="panel-restarting"|id="host-rebuilding"/);assert.match(style,/dialog\.ds-progress-dialog \{[^}]*border: 0; outline: none/);assert.match(style,/dialog\.ds-progress-dialog:focus[^}]*outline: none/);assert.match(style,/dialog\.ds-rebuild-dialog, dialog\.ds-job-progress-dialog \{[^}]*width: min\(660px/);
  assert.match(app,/renderNavigationMenu\(\$\('#panel-menu'\)/);assert.match(navigation,/renderNavigationMenu\(menu/);assert.match(navigation,/\['rebuild','rebuild-all','restart','update'\]/);assert.match(navigation,/action==='rebuild-all'[\s\S]*?rebuildHostInPlace\(origin,\{all:true\}\)/);
  assert.doesNotMatch(app,/plugin-manager-open'\)\.textContent\s*=/);assert.match(app,/restartPanelInPlace\(location\.origin\)/);assert.match(navigation,/export async function restartPanelInPlace/);assert.match(navigation,/export \{rebuildHostInPlace,updateInPlace\}/);assert.match(navigation,/waitForRestart\(safe,previous,/);assert.match(navigation,/swapPage\(safe,outcome\.ping\)/);assert.doesNotMatch(navigation,/showModal|createElement\('dialog'\)/);assert.doesNotMatch(navigation,/location\.reload\(\)/);assert.match(navigation,/action==='restart'\|\|action==='rebuild'[\s\S]*?rebuildHostInPlace\(origin\)/);assert.match(app,/navigationRequest\.maintenance==='rebuild'\|\|navigationRequest\.maintenance==='rebuild-all'\)void rebuildHost\(navigationRequest\.maintenance==='rebuild-all'\)/);assert.match(app,/if\(navigationRequest\.job\)\{await jobsReady;await openJobInActivity\(navigationRequest\.job\);\}/);assert.doesNotMatch(app,/ask\(\{title:'Rebuild\?'/);assert.doesNotMatch(app,/Restart this tool|Restart control panel\?/);assert.match(rebuild,/followJobInPlace\(origin, '\/api\/host\/rebuild'/);assert.match(rebuild,/startAndFollowJob\(safe, '\/api\/update'/);assert.match(rebuild,/options\.all \? \{all: true\} : options\.reviewed \? \{reviewed: options\.reviewed\} : null/);assert.match(rebuild,/fetch\(new URL\(route, safe\), payload \? \{method: 'POST', headers: \{'content-type': 'application\/json'\}, body: JSON\.stringify\(payload\)\} : \{method: 'POST'\}\)/);assert.match(navigation,/action==='update'[\s\S]*?aria-disabled[\s\S]*?updateInPlace\(origin\)/);assert.match(app,/navigationRequest\.maintenance==='update'\)void updateBoth\(\)/);assert.match(rebuild,/fetch\(new URL\('\/api\/jobs', safe\)/);assert.doesNotMatch(navigation,/function rebuildDialog|function renderRebuild/);assert.match(app,/history\.replaceState\(null,'',navigationRequest\.cleanUrl\)/);
  assert.match(app,/shouldReportNavigationError\(data\.error,state\.panel\)/);assert.match(app,/else if\(data\.error\)console\.warn/);
  assert.match(pluginRoutes,/events\.emit\('plugins-changed', \{ id: plugin\.id \}\)/);
  assert.match(app,/on\('plugins-changed',[\s\S]*?loadNavigation\(\)\.catch\(report\)/);
  assert.match(app,/on\('plugins-changed',[\s\S]*?loadPlugins\(\{ quiet: true \}\)\.catch\(report\)/);
  assert.doesNotMatch(app,/api\('PUT', `\/api\/plugins\/manage\/[\s\S]{0,300}await loadNavigation\(\)/);
});

test('a panel that is briefly unreachable is not a failure for background reads',()=>{
  assert.equal(isPanelUnavailable(new TypeError('Failed to fetch')),true);
  assert.equal(isPanelUnavailable(new TypeError('NetworkError when attempting to fetch resource.')),true);
  assert.equal(isPanelUnavailable(Object.assign(new Error('The panel is restarting'),{status:503})),true);
  assert.equal(isPanelUnavailable(new TypeError("Cannot read properties of undefined (reading 'x')")),false,'code errors still surface');
  assert.equal(isPanelUnavailable(Object.assign(new Error('Provider failed'),{status:500})),false);
});
// The front's answer to a press it still held as XR Build restarted fully (panel-front.ts): the press was not started.
test('a press not started because XR Build restarted fully is said on the page, not taken for the panel being away',async()=>{
  const answer={error:RESTART_UNDELIVERED_MESSAGE,details:{code:RESTART_UNDELIVERED_CODE}};
  // The Apps page's requests and the plain errors other pages make from the same answer.
  for(const error of [new ApiError(503,answer),Object.assign(new Error(answer.error),{status:503})]){
    assert.equal(isRestartUndelivered(error),true);
    assert.equal(isPanelUnavailable(error),false,'pages that stay quiet while the panel is away still show it');
  }
  assert.equal(isRestartUndelivered(new ApiError(503,{error:'The panel is restarting'})),false);
  const app=await appSource();
  assert.match(app,/function report\(e\) \{[\s\S]*?if \(isRestartUndelivered\(e\)\) \{\s*toast\(\{ id: 'panel-restart-undelivered', title: 'XR Build restarted', message: 'This action was not started\. Try it again once XR Build is back\.', tone: 'warn' \}\);\s*return;/);
});
test('Rebuild all is a one-shot maintenance link like Rebuild, and only the panel origin offers it in place',()=>{
  assert.equal(requestedNavigation('http://127.0.0.1:5182/?maintenance=rebuild-all').maintenance,'rebuild-all');
  assert.equal(requestedNavigation('http://127.0.0.1:5182/?maintenance=rebuild-everything').maintenance,null);
  assert.equal(new URL(panelDestination('http://127.0.0.1:5182','rebuild-all')).searchParams.get('maintenance'),'rebuild-all');
  assert.ok(!navigationItems('http://127.0.0.1:5182',[],'projects').some(item=>item.id==='rebuild-all'),'Rebuild all is not in the header menu');
  assert.deepEqual(STATUS_ITEMS.map(item=>item.id), ['restart','update'], 'shared maintenance priority; the bar has no Rebuild item');
  assert.deepEqual(MORE_ITEMS.map(item=>item.id), ['rebuildAll'], 'Rebuild all is a permanent More action');
});

test('an unconfirmed Restart posts to the panel without confirming active work', async t => {
  const origin = 'http://127.0.0.1:5182';
  const priorDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const doc = { documentElement: { dataset: {} }, querySelectorAll: () => [] };
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  t.after(() => {
    if (priorDocument) Object.defineProperty(globalThis, 'document', priorDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, init?: RequestInit) => {
    calls.push({ url: url.href, method: init?.method, body: JSON.parse(String(init?.body)) });
    return Response.json({ error: 'An app is running' }, { status: 409 });
  });
  assert.equal(await restartPanelInPlace(origin, { force: false }), 'busy');
  assert.deepEqual(calls, [{ url: `${origin}/api/restart`, method: 'POST', body: { confirm: false } }]);
});
