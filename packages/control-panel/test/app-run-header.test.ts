import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {DEBUG_RUN_ID,appRunPresentation} from '../ui/app-run-header.js';

test('a running app is shown with its status and Stop; idle and Debug runs are not',()=>{
  assert.equal(appRunPresentation(null),null);
  assert.equal(appRunPresentation({phase:'idle',projectId:'launcher',startedMs:1}),null);
  assert.equal(appRunPresentation({phase:'running',projectId:DEBUG_RUN_ID,projectName:'Debug background'}),null,'Debug owns its run and stops it on leave');
  assert.deepEqual(appRunPresentation({phase:'running',projectId:'launcher',projectName:'Launcher',startedMs:1}),{status:'running',name:'Launcher',tooltip:'Stop Launcher',disabled:false});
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
  assert.deepEqual(['running','no hands','waiting','starting','stopping','failed','busy','stalled','dropped','ready','stopped'].map(runStatusTone),
    ['live','live','live','busy','stopping','err','warn','warn','warn','idle','idle']);
  const css=await fs.readFile(path.resolve(import.meta.dirname,'../ui/design-system.css'),'utf8');
  assert.match(css,/\.xrb-run-status \{ display: block; width: calc\(7\.5ch \+ 24px\); padding: 0 12px; text-align: center;/);
  assert.doesNotMatch(css,/\.xrb-run-status::before/,'the status carries colour, not a dot');
  const style=await fs.readFile(path.resolve(import.meta.dirname,'../ui/style.css'),'utf8');
  assert.match(style,/\.run-dot\.launching \{ background: var\(--warn\);[\s\S]*?\.run-dot\.running \{ background: var\(--ok\);[\s\S]*?\.run-dot\.stopping \{ background: var\(--err\);/);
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
  assert.match(app,/runStatusTone\(lifecycleStatusLabel\(r\.phase, \{ startedMs: r\.startedMs, pageFps: state\.status\?\.pageFps \}\)\)/);
  assert.match(app,/renderStatsDock\(running \? s : null\);\n\s*syncRunDot\(\);/);
  assert.match(style,/\.run-dot \{ display: block; width: 9px; height: 9px; border-radius: 50%; \}\n\.run-dot:is\(\.launching, \.stopping\) \{ animation: blink/);
});

test('Synthetic hands are offered on the Hands page and held still in an open pose',async()=>{
  const root=path.resolve(import.meta.dirname,'..');
  const [hands,providers,selection,native]=await Promise.all(['ui/hands.js','src/hand-providers.ts','src/hand-session-selection.ts','../../native/host/src/builtin_inputs.cpp'].map(file=>fs.readFile(path.join(root,file),'utf8')));
  assert.match(hands,/p\.owner\.startsWith\('workspace:'\) \|\| key\(p\) === 'core\/simulated' \|\| key\(p\) === selected/);
  assert.match(providers,/\['simulated', 'Synthetic hands', 'synthetic'\]/);
  assert.match(selection,/export const SYNTHETIC_HANDS = Object\.freeze\(\{ hands: 2, motion: false \}\);/);
  assert.match(selection,/else if \(row\.id === 'simulated'\) settings = SYNTHETIC_HANDS;/);
  assert.match(native,/const bool motion = jsonOr\(s->cfg, "motion", true\);/);
  assert.match(native,/const double t = motion \? \(due - t0\) \/ 1000\.0 : 0\.0;/);
});
