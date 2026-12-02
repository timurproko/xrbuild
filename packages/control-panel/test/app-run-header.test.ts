import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {DEBUG_RUN_ID,appRunPresentation} from '../ui/app-run-header.js';

test('a running app is shown with its status and Stop; idle and Debug runs are not',()=>{
  assert.equal(appRunPresentation(null),null);
  assert.equal(appRunPresentation({phase:'idle',projectId:'launcher',startedMs:1}),null);
  assert.equal(appRunPresentation({phase:'running',projectId:DEBUG_RUN_ID,projectName:'Debug background'}),null,'Debug owns its run and stops it on leave');
  assert.deepEqual(appRunPresentation({phase:'running',projectId:'launcher',projectName:'Launcher',startedMs:1}),{status:'Running',name:'Launcher',tooltip:'Stop Launcher',disabled:false,paused:false,pausable:false});
  assert.equal(appRunPresentation({phase:'starting',projectId:'launcher',startedMs:1})?.disabled,true);
  assert.equal(appRunPresentation({phase:'stopping',projectId:'launcher',startedMs:1})?.name,'launcher');
});

test('every page other than Apps mounts the running app header',async()=>{
  const root=path.resolve(import.meta.dirname,'..');
  const [navigation,app,css,panel]=await Promise.all(['ui/navigation.js','ui/app.js','ui/design-system.css','src/panel.ts'].map(file=>fs.readFile(path.join(root,file),'utf8')));
  assert.match(navigation,/maintenance && safe === location\.origin \? mountAppRunHeader\(button\.closest\('\.xrb-app-bar, \.top'\)\)/);
  assert.match(navigation,/disposeAppRun\(\)/);
  assert.match(app,/mountAppRunHeader\(document\.querySelector\('header\.top'\)\)/);
  assert.match(css,/body:not\(\.plugins-page\):not\(\.settings-page\) \.top \[data-app-run-header\] \{ display: none; \}/);
  assert.match(css,/body\[data-app-run="active"\]:not\(\[data-hands-session="live"\]\)/);
  assert.match(panel,/case 'GET run\/state':\s*\/\/[^\n]*\n\s*sendJson\(res, 200, this\.runner\.state\(\)\);/);
});

test('run controls pair Start/Stop with a fixed-width status whose tone follows the lifecycle',async()=>{
  const {runStatusTone}=await import('../ui/design-system.js');
  const captions=['Running','No hands','Waiting','Starting','Stopping','Failed','Busy','Stalled','Dropped','Ready','Stopped'],tones=['live','live','live','busy','stopping','err','warn','warn','warn','idle','idle'];
  assert.deepEqual(captions.map(runStatusTone),tones);
  assert.deepEqual(captions.map(caption=>runStatusTone(caption.toLowerCase())),tones,'tones match captions case-insensitively');
  const css=await fs.readFile(path.resolve(import.meta.dirname,'../ui/design-system.css'),'utf8');
  assert.match(css,/\.xrb-run-status \{ display: block; width: calc\(7\.5ch \+ 24px\); padding: 0 12px; text-align: center;/);
  assert.doesNotMatch(css,/\.xrb-run-status::before/,'the status carries colour, not a dot');
  const style=await fs.readFile(path.resolve(import.meta.dirname,'../ui/style.css'),'utf8');
  assert.match(style,/\.run-dot\.launching \{ background: var\(--warn\);[\s\S]*?\.run-dot\.running \{ background: var\(--ok\);[\s\S]*?\.run-dot\.stopping \{ background: var\(--warn\);/);
  assert.match(css,/\.xrb-run-status\[hidden\] \{ display: block; visibility: hidden; \}/,'the control keeps its size before the first state');
});

test('a restart never reports a refused or unreachable panel, nor erases the loaded plugins',async()=>{
  const app=await fs.readFile(path.resolve(import.meta.dirname,'../ui/app.js'),'utf8');
  assert.match(app,/if \(isPanelUnavailable\(e\) && document\.querySelector\('\[data-xrb-restart-dialog\]\[open\]'\)\) return;/);
  assert.match(app,/state\.plugins = await api\('GET', '\/api\/plugins'\)\.catch\(\(\) => state\.plugins \?\? null\);/);
});

test('the list bulb follows the header status in place and blinks only while starting or stopping',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [app,style]=await Promise.all(['app.js','style.css'].map(file=>fs.readFile(path.join(ui,file),'utf8')));
  assert.match(app,/runStatusTone\(lifecycleStatusLabel\(r\.phase, \{ startedMs: r\.startedMs, pageFps: state\.status\?\.pageFps, paused: r\.paused \}\)\)/);
  assert.match(app,/renderStatsDock\(running \? s : null\);\r?\n\s*syncRunDot\(\);/);
  assert.match(style,/\.run-dot \{ display: block; width: 9px; height: 9px; border-radius: 50%; \}\r?\n\.run-dot:is\(\.launching, \.stopping\) \{ animation: blink/);
});

test('Synthetic hands are offered on the Hands page and held still in an open pose',async()=>{
  const root=path.resolve(import.meta.dirname,'..');
  const [hands,providers,selection,native]=await Promise.all(['ui/hands.js','src/hand-providers.ts','src/hand-session-selection.ts','../../native/host/src/builtin_inputs.cpp'].map(file=>fs.readFile(path.join(root,file),'utf8')));
  assert.match(hands,/p\.owner\.startsWith\('workspace:'\) \|\| key\(p\) === 'core\/simulated' \|\| key\(p\) === selected/);
  assert.match(providers,/\['simulated', 'Synthetic hands', 'synthetic'\]/);
  assert.match(selection,/export const SYNTHETIC_HANDS = Object\.freeze\(\{ hands: 2, motion: false \}\);/);
  assert.match(selection,/else if \(row\.id === 'simulated'\) settings = \{ \.\.\.SYNTHETIC_HANDS, animation: expected\.animation \?\? 'still' \};/);
  assert.match(native,/std::string animation = jsonOr\(s->cfg, "animation", jsonOr\(s->cfg, "motion", true\) \? "circle" : "still"\);/);
  assert.match(native,/static const char\* const kClips\[\] = \{"circle", "still", "wave", "pinch", "grab", "point", "count"\};/);
});

test('Pause holds a native run and every run control shows it',async()=>{
  const {lifecycleStatusLabel,runStatusTone}=await import('../ui/design-system.js');
  assert.equal(lifecycleStatusLabel('running',{paused:true}),'Paused');
  assert.equal(lifecycleStatusLabel('idle',{paused:true}),'Ready','an ended run is never paused');
  assert.equal(runStatusTone('Paused'),'paused');
  const p=appRunPresentation({phase:'running',projectId:'launcher',projectName:'Launcher',startedMs:1,paused:true,channelUrl:'ws://127.0.0.1:1/?token=x'});
  assert.equal(p?.status,'Paused'); assert.equal(p?.paused,true); assert.equal(p?.pausable,true);
  const ui=path.resolve(import.meta.dirname,'../ui'), src=path.resolve(import.meta.dirname,'../src');
  const [app,debug,hands,session,runner,panel]=await Promise.all([fs.readFile(path.join(ui,'app.js'),'utf8'),fs.readFile(path.join(ui,'debug.html'),'utf8'),fs.readFile(path.join(ui,'hands-live-controls.js'),'utf8'),fs.readFile(path.join(ui,'hands-session.js'),'utf8'),fs.readFile(path.join(src,'host-runner.ts'),'utf8'),fs.readFile(path.join(src,'panel.ts'),'utf8')]);
  assert.match(app,/api\('POST', '\/api\/run\/pause', \{ paused: !r\.paused \}\)/);
  assert.match(debug,/id="debug-start-stop"[\s\S]*?data-run-pause[\s\S]*?id="debug-live-state"/);
  assert.match(hands,/session\.setPaused\(!session\.paused\)/);
  assert.match(session,/Paused: keep the provider's credit and freshness, draw nothing new/);
  assert.match(runner,/if \(patch\.phase === 'idle' \|\| patch\.phase === 'starting'\) patch = \{ \.\.\.patch, paused: false \};/);
  assert.match(panel,/case 'POST run\/pause':/);
});

test('the runtime holds animation frames while paused and runs them on resume',async()=>{
  const {installFramePause}=await import('../../runtime/src/frame-pause.ts');
  const queue:FrameRequestCallback[]=[]; let id=0;
  const win={requestAnimationFrame:(cb:FrameRequestCallback)=>{queue.push(cb);return ++id;},cancelAnimationFrame:()=>{}};
  const pause=installFramePause(win as never), ran:number[]=[];
  const loop=(t:number)=>{ran.push(t);win.requestAnimationFrame(loop);};
  win.requestAnimationFrame(loop); queue.shift()!(1); assert.deepEqual(ran,[1]);
  pause.setPaused(true); queue.shift()!(2); assert.deepEqual(ran,[1],'held while paused');
  assert.equal(queue.length,0,'the loop does not spin while paused');
  pause.setPaused(false); queue.shift()!(3); assert.deepEqual(ran,[1,3],'resumes on the next frame');
  pause.dispose();
});

test('a paused Hands session keeps its last hands on screen',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [view,session]=await Promise.all(['hands-view.js','hands-session.js'].map(file=>fs.readFile(path.join(ui,file),'utf8')));
  assert.match(view,/if \(!frozen\) \{ currentHands = stream\.active \? ingress\.sample\(now\) : \[\];/, 'pause gates the shared correction-aware sampler');
  assert.match(view,/setFrozen\(value\) \{ frozen = !!value && stream\.active; \}/);
  assert.match(session,/view\.setFrozen\?\.\(s\.paused\)/);
  assert.match(session,/s\.retired = true; s\.pending = null; view\.setFrozen\?\.\(false\);/);
});

test('a paused run holds the debug cards still and resume shows the newest values',async()=>{
  const {createDebugClient}=await import('../../../embedded/plugins/debug/browser/client.mjs');
  const client=createDebugClient({WebSocket:class{} as never}), seen:number[]=[];
  const stop=client.subscribe('core.frame',()=>seen.push(1));
  const before=seen.length;
  client.setPaused(true); client.setPlugins([]); assert.equal(seen.length,before,'no card update while paused');
  client.setPaused(false); assert.ok(seen.length>before,'resume refreshes the cards');
  stop(); client.close();
  const [board,app]=await Promise.all([fs.readFile(path.resolve(import.meta.dirname,'../../../embedded/plugins/debug/browser/board.mjs'),'utf8'),fs.readFile(path.resolve(import.meta.dirname,'../ui/app.js'),'utf8')]);
  assert.match(board,/client\.setPaused\(!!live\?\.paused\);/);
  // The console's Debug tab (every page) holds the running app's widgets while it is paused.
  assert.match(await fs.readFile(new URL('../ui/console-debug.js',import.meta.url),'utf8'),/view\.client\?\.setPaused\?\.\(!!run\?\.paused\);/);
});

test('Synthetic hands offer an animation choice that travels with Start',async()=>{
  const {SYNTHETIC_ANIMATIONS}=await import('../src/hand-session-selection.ts');
  assert.deepEqual([...SYNTHETIC_ANIMATIONS],['still','wave','pinch','grab','point','count','circle']);
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [html,live,session]=await Promise.all([fs.readFile(path.join(ui,'hands.html'),'utf8'),fs.readFile(path.join(ui,'hands-live-controls.js'),'utf8'),fs.readFile(path.resolve(import.meta.dirname,'../src/hand-session.ts'),'utf8')]);
  for (const value of SYNTHETIC_ANIMATIONS) assert.match(html,new RegExp(`<option value="${value}">`));
  assert.match(html,/id="hands-animation-field" hidden>Animation<select id="hands-animation"/);
  assert.match(live,/key\(data\.selected\) === 'core\/simulated' \? \{ animation: animation\.value \|\| 'still' \} : \{\}/);
  assert.match(live,/animationField\.hidden = provider\.value !== 'core\/simulated'/);
  assert.match(session,/throw new HttpError\(400, 'Unknown synthetic animation'\)/);
});
