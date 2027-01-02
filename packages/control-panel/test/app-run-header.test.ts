import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {handsMarkup} from './helpers/hands-markup.ts';
import {DEBUG_RUN_ID,appRunPresentation,appRunStatusLabel,runHasFrames} from '../ui/features/apps/app-run-header.js';
import { appSource } from './app-source.ts';

test('a running app is shown with its status and Stop; idle and Debug runs are not',()=>{
  assert.equal(appRunPresentation(null),null);
  assert.equal(appRunPresentation({phase:'idle',projectId:'launcher',startedMs:1}),null);
  assert.equal(appRunPresentation({phase:'running',projectId:DEBUG_RUN_ID,projectName:'Debug background'}),null,'Debug owns its run and stops it on leave');
  assert.deepEqual(appRunPresentation({phase:'running',projectId:'launcher',projectName:'Launcher',startedMs:1}),{status:'Running',name:'Launcher',tooltip:'Stop Launcher',disabled:false,paused:false,pausable:false});
  assert.equal(appRunPresentation({phase:'starting',projectId:'launcher',startedMs:1})?.disabled,true);
  assert.equal(appRunPresentation({phase:'stopping',projectId:'launcher',startedMs:1})?.name,'launcher');
});

test('Headset and Desktop use the same short statuses, but Headset controls need a real frame',async()=>{
  const {runStatusTone}=await import('../ui/features/shell/run-status.js');
  const run={phase:'starting',projectId:'launcher',startedMs:1};
  const headset={stage:'opening',pageLoaded:false,frameReady:false};
  const view=appRunPresentation({...run,headset});
  assert.equal(view?.status,appRunPresentation(run)?.status);
  assert.equal(view?.status,'Launching');
  assert.equal(runStatusTone(view.status),'busy');
  assert.equal(view?.disabled,false);
  const loaded={...run,phase:'running',headset:{...headset,stage:'enter',pageLoaded:true}};
  assert.equal(appRunPresentation(loaded)?.status,'Running');
  assert.equal(runHasFrames(loaded),false);
  assert.equal(runHasFrames({...loaded,headset:{...loaded.headset,stage:'immersive',frameReady:true}}),true);
  assert.equal(appRunPresentation({...loaded,phase:'stopping'})?.status,'Stopping');
  assert.equal(appRunPresentation({...loaded,phase:'stopping'})?.disabled,true);
});

// Asked for (XR2-1271): the panel stops saying a plain Running when a person must press Enter in the headset.
test('a headset page that needs Enter is not called Running',async()=>{
  const {runStatusTone}=await import('../ui/features/shell/run-status.js');
  const run={phase:'running',projectId:'launcher',startedMs:1,headset:{stage:'enter',pageLoaded:true,frameReady:false,enterBlocked:true}};
  const view=appRunPresentation(run);
  assert.equal(view?.status,'Enter in headset');
  assert.equal(runStatusTone(view.status),'warn');
  assert.equal(appRunStatusLabel({...run,headset:{...run.headset,enterBlocked:undefined}}),'Running');
});

test('every page other than Apps mounts the running app header',async()=>{
  const root=path.resolve(import.meta.dirname,'..');
  const [navigation,app,css,header]=await Promise.all(['ui/features/shell/navigation.js','ui/pages/app.js','ui/design-system/design-system.css','ui/features/apps/app-run-header.js'].map(file=>/(?:^|[\/])app\.js$/.test(file)?appSource():fs.readFile(path.join(root,file),'utf8')));
  assert.match(navigation,/maintenance && safe === location\.origin \? mountAppRunHeader\(button\.closest\('\.ds-app-bar, \.top'\)\)/);
  assert.match(navigation,/disposeAppRun\(\)/);
  assert.match(app,/mountAppRunHeader\(document\.querySelector\('header\.top'\)\)/);
  assert.match(css,/body:not\(\.plugins-page\):not\(\.settings-page\) \.top \[data-app-run-header\] \{ display: none; \}/);
  assert.match(css,/body\[data-app-run="active"\]:not\(\[data-hands-session="live"\]\)/);
  // The HTTP response and discovery bypass are covered by plugin-discovery-deadline.test.ts.
  assert.match(header,/request\('\/api\/run\/state', \{ cache: 'no-store' \}\)/);
});

test('run controls pair Start/Stop with a fixed-width status whose tone follows the lifecycle',async()=>{
  const {runStatusTone}=await import('../ui/design-system/design-system.js');
  const captions=['Running','No hands','Waiting','Starting','Stopping','Failed','Busy','Stalled','Dropped','Ready','Stopped'],tones=['live','live','live','busy','stopping','err','warn','warn','warn','idle','idle'];
  assert.deepEqual(captions.map(runStatusTone),tones);
  assert.deepEqual(captions.map(caption=>runStatusTone(caption.toLowerCase())),tones,'tones match captions case-insensitively');
  const css=await fs.readFile(path.resolve(import.meta.dirname,'../ui/design-system/design-system.css'),'utf8');
  assert.match(css,/\.ds-run-status \{[^}]*padding-inline: var\(--ds-space-10\)/);
  assert.match(css,/\.ds-run-status::before \{[^}]*visibility: hidden/,'the font-sized reserve is invisible');
  // The list bulb is the design system's status dot, which the Debug test window shows too.
  assert.match(css,/\.run-dot:is\(\.launching, \.stopping, \.paused, \.plugin-issue\.warn\) \{ background: var\(--ds-warning\);/);
  assert.match(css,/\.run-dot\.running \{ background: var\(--ds-success\);/);
  assert.match(css,/\.ds-run-status\[hidden\] \{ display: grid !important; visibility: hidden; \}/,'the control keeps its size before the first state');
});

test('network failures do not erase the loaded plugins',async()=>{
  // Restart error routing is exercised by launch-blockers.test.ts and update-activation-browser.test.ts.
  const app=await appSource();
  assert.match(app,/state\.plugins = await api\('GET', '\/api\/plugins'\)\.catch\(\(\) => \{[^}]*return state\.plugins \?\? null; \}\);/);
});

// Intent: with Apps and another page open side by side, a run still starting whose page already draws read Running on
// Apps but Starting in the other page's header. Both read the caption from appRunStatusLabel.
test('the header reads a starting run that already draws as Running, like Apps',()=>{
  const run={phase:'starting',projectId:'launcher',projectName:'Launcher',startedMs:1,status:{pageFps:60}};
  assert.equal(appRunPresentation(run)?.status,'Running');
  assert.equal(appRunStatusLabel({...run,status:null},{pageFps:60}),'Running','Apps passes its latest status line');
  assert.equal(appRunPresentation({...run,status:null})?.status,'Launching');
});

test('the list bulb follows the header status in place and blinks only while starting or stopping',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [app,style]=await Promise.all(['pages/app.js','design-system/design-system.css'].map(file=>/(?:^|[\/])app\.js$/.test(file)?appSource():fs.readFile(path.join(ui,file),'utf8')));
  assert.match(app,/runDotPhase\(appRunStatusLabel\(r, state\.status\)\)/);
  assert.match(app,/setRunStatus\(runState, appRunStatusLabel\(r, s\), runningApp\(\)\?\.name\)/);
  assert.match(app,/renderStatsDock\(running \? \(r\.headset && !r\.headset\.frameReady \? null : s\) : null\);\r?\n\s*syncRunDot\(\);/);
  assert.match(style,/\.run-dot \{ display: block; width: 9px; height: 9px; border-radius: var\(--ds-radius-round\); \}\r?\n\.run-dot:is\(\.launching, \.stopping\) \{ animation: blink/);
});

test('Synthetic hands are offered on the Hands page and held still in an open pose',async()=>{
  const root=path.resolve(import.meta.dirname,'..');
  const [hands,providers,selection,native]=await Promise.all(['ui/pages/hands.ts','src/hand-providers.ts','src/hand-session-selection.ts','../../native/host/src/builtin_inputs.cpp'].map(file=>/(?:^|[\/])app\.js$/.test(file)?appSource():fs.readFile(path.join(root,file),'utf8')));
  assert.match(hands,/p\.owner\.startsWith\('workspace:'\) \|\| key\(p\) === 'core\/simulated' \|\| key\(p\) === selected/);
  assert.match(providers,/\['simulated', 'Synthetic hands', 'synthetic'\]/);
  assert.match(selection,/export const SYNTHETIC_HANDS = Object\.freeze\(\{ hands: 2, motion: false \}\);/);
  assert.match(selection,/else if \(row\.id === 'simulated'\) settings = \{ \.\.\.SYNTHETIC_HANDS, animation: expected\.animation \?\? 'still' \};/);
  assert.match(native,/std::string animation = jsonOr\(s->cfg, "animation", jsonOr\(s->cfg, "motion", true\) \? "circle" : "still"\);/);
  assert.match(native,/static const char\* const kClips\[\] = \{"circle", "still", "wave", "pinch", "grab", "point", "count"\};/);
});

test('Pause holds a native run and every run control shows it',async()=>{
  const {lifecycleStatusLabel,runStatusTone}=await import('../ui/design-system/design-system.js');
  assert.equal(lifecycleStatusLabel('running',{paused:true}),'Paused');
  assert.equal(lifecycleStatusLabel('idle',{paused:true}),'Ready','an ended run is never paused');
  assert.equal(runStatusTone('Paused'),'paused');
  const p=appRunPresentation({phase:'running',projectId:'launcher',projectName:'Launcher',startedMs:1,paused:true,channelUrl:'ws://127.0.0.1:1/?token=x'});
  assert.equal(p?.status,'Paused'); assert.equal(p?.paused,true); assert.equal(p?.pausable,true);
  const ui=path.resolve(import.meta.dirname,'../ui'), src=path.resolve(import.meta.dirname,'../src');
  const [app,debug,hands,session,runner,runRoutes]=await Promise.all([appSource(),fs.readFile(path.join(ui,'pages/debug.html'),'utf8'),fs.readFile(path.join(ui,'features/hands/hands-live-controls.js'),'utf8'),fs.readFile(path.join(ui,'features/hands/hands-session.js'),'utf8'),fs.readFile(path.join(src,'host-runner.ts'),'utf8'),fs.readFile(path.join(src,'features/run/routes.ts'),'utf8')]);
  assert.match(app,/api\('POST', '\/api\/run\/pause', \{ paused: !r\.paused \}\)/);
  assert.match(debug,/id="debug-start-stop"[\s\S]*?data-run-pause[\s\S]*?id="debug-live-state"/);
  assert.match(hands,/session\.setPaused\(!session\.paused\)/);
  assert.match(session,/if \(s\.muted \|\| s\.paused\) drainMuted\(s\);/, 'paused acquisition drains instead of entering the viewport branch');
  assert.match(session,/s\.clock\.admit\(s\.pending\)[\s\S]*?s\.lastHealthy = now\(\); discardPending\(s\);/, 'drain validates freshness and returns producer credit');
  assert.match(session,/s\.paused = status\.paused; view\.setFrozen\?\.\(s\.paused\); clearTimeout\(s\.freshness\);/, 'authenticated Pause freezes drawing without a stale-clear timer');
  assert.match(runner,/if \(patch\.phase === 'idle' \|\| patch\.phase === 'starting'\) patch = \{ \.\.\.patch, paused: false \};/);
  assert.match(runRoutes,/route\('POST', 'run\/pause',/);
});

test('the runtime holds animation frames while paused and runs them on resume',async()=>{
  const {installFramePause}=await import('@app/runtime/testing');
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
  const [view,session]=await Promise.all(['features/hands/hands-view.js','features/hands/hands-session.js'].map(file=>/(?:^|[\/])app\.js$/.test(file)?appSource():fs.readFile(path.join(ui,file),'utf8')));
  assert.match(view,/if \(!frozen\) \{ currentHands = stream\.active \? ingress\.sample\(now\) : \[\];/, 'pause gates the shared correction-aware sampler');
  assert.match(view,/setFrozen\(value\) \{ frozen = !!value && stream\.active; \}/);
  assert.match(session,/view\.setFrozen\?\.\(s\.paused\)/);
  assert.match(session,/s\.retired = true; s\.pending = null; view\.setFrozen\?\.\(false\);/);
});

test('the console forwards run pause state to its Debug client',async()=>{
  // Client pause/replay and board wiring are tested by the Debug owner's suite.
  // The console's Debug tab (every page) holds the running app's widgets while it is paused.
  assert.match(await fs.readFile(new URL('../ui/features/console/console-debug.js',import.meta.url),'utf8'),/view\.client\?\.setPaused\?\.\(!!run\?\.paused\);/);
});

test('Synthetic hands offer an animation choice that travels with Start',async()=>{
  const {SYNTHETIC_ANIMATIONS}=await import('../src/hand-session-selection.ts');
  assert.deepEqual([...SYNTHETIC_ANIMATIONS],['still','wave','pinch','grab','point','count','circle']);
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [html,live,session]=await Promise.all([handsMarkup(),fs.readFile(path.join(ui,'features/hands/hands-live-controls.js'),'utf8'),fs.readFile(path.resolve(import.meta.dirname,'../src/hand-session.ts'),'utf8')]);
  const options=html.match(/id="hands-animation"[^>]*>/)?.[0]??'',owner=html.slice(html.lastIndexOf('<div',html.indexOf('id="hands-animation"')));
  assert.ok(options,'the animation field is drawn');
  assert.match(owner,new RegExp(`data-options="${SYNTHETIC_ANIMATIONS.join('\\|')}"`));
  assert.match(html,/id="hands-animation-field" hidden="" class="ds-field-label">Animation/);
  assert.match(live,/key\(data\.selected\) === 'core\/simulated' \? \{ animation: animation\.value \|\| 'still' \} : \{\}/);
  assert.match(live,/patchAnimation\(\{ visible: provider\.value === 'core\/simulated' \}\)/);
  assert.match(session,/throw new HttpError\(400, 'Unknown synthetic animation'\)/);
});
