import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {onTeardown} from '@xr-build/test-runner/temp';
import {freePort} from '../src/host-runner.ts';
import {createServer} from '../src/server.ts';
import {fixture,git,snapshot} from './helpers/update-fixture.ts';
import {restartPanelWhenIdle} from '../ui/features/shell/navigation.js';
import {RESTART_UNDELIVERED_CODE,RESTART_UNDELIVERED_MESSAGE} from '../ui/shared/models/panel-availability.ts';
import {UPDATE_STEPS,autoRestartsAfter,jobLineProgress,rebuildPresentation,restartsOnClose,rebuildRestartsAfter,reviewPresentation,reviewTitle,reviewedCommits,updateTooltip} from '../ui/features/console/rebuild-dialog.ts';
import { appSource } from './app-source.ts';

test('rebuild presentation has stable running, success and failure states',()=>{
  assert.deepEqual(rebuildPresentation(null),{
    state:'running',title:'Rebuilding',message:'Checking what changed…',output:'Waiting for build output…',progress:null,running:true,succeeded:false,
  });
  const lines=Array.from({length:25},(_,index)=>index===22?'plugin stereo-panel':`line ${index}`);
  const running=rebuildPresentation({id:4,state:'running',lines});
  assert.equal(running.message,'Build stereo-panel…');
  assert.equal(running.output,lines.join('\n'),'the whole log shows, not its last lines');
  const done=rebuildPresentation({id:4,state:'done',lines:['ready']});
  assert.equal(done.state,'done');assert.equal(done.title,'Rebuilt');assert.equal(done.succeeded,true);
  const failed=rebuildPresentation({id:4,state:'failed',error:'compile failed',lines:['error']});
  assert.equal(failed.state,'failed');assert.equal(failed.title,'Rebuild failed');assert.equal(failed.message,'Compile failed');assert.equal(failed.succeeded,false);
  const startFailure=rebuildPresentation(null,'request failed');
  assert.equal(startFailure.state,'failed');assert.equal(startFailure.output,'request failed');
});

test('update presentation follows its steps and reports Git refusals and the result',()=>{
  assert.deepEqual(UPDATE_STEPS.map(step=>step.title),['Check','Fetch','LFS','Pull','Dependencies','Rebuild']);
  const start=rebuildPresentation({kind:'update',state:'running',lines:[]});
  assert.equal(start.title,'Updating');assert.equal(start.step,'check');assert.equal(start.message,'Check core and workspace…');assert.deepEqual(start.progress,{at:1,total:6});
  const lfs=rebuildPresentation({id:7,kind:'update',state:'running',lines:['step check','step fetch','step lfs','Downloading LFS objects: 40% (2/5)']});
  assert.equal(lfs.step,'lfs');assert.equal(lfs.message,'Download LFS files…');assert.deepEqual(lfs.progress,{at:3,total:6});assert.match(lfs.output,/40% \(2\/5\)/);
  const plugin=rebuildPresentation({id:7,kind:'update',state:'running',lines:['step rebuild','plugin tracker']});
  assert.equal(plugin.message,'Rebuild tracker…');assert.deepEqual(plugin.progress,{at:6,total:6});
  const refused=rebuildPresentation({id:7,kind:'update',state:'failed',error:'Pull: Incoming source changes would overwrite local work in a.txt; preserve or reconcile that file and retry Update.',lines:['step check','step fetch','step lfs','step pull','error: Your local changes would be overwritten']});
  assert.equal(refused.title,'Update needs attention');assert.equal(refused.step,'pull');assert.match(refused.message,/a\.txt; preserve or reconcile/);assert.match(refused.output,/would be overwritten/);assert.equal(refused.succeeded,false);
  const recovery=rebuildPresentation({kind:'update',state:'failed',result:{repositories:[{role:'core',state:'failed'}]},lines:['failed']});
  assert.match(recovery.message,/See the output below for recovery details\./);
  assert.doesNotMatch(recovery.message,/View job/);
  const summary='Core: 1111111 → 2222222. Workspace: 3333333 → 4444444. Restart required; Update did not restart the panel.';
  const done=rebuildPresentation({id:7,kind:'update',state:'done',lines:['step rebuild'],result:{state:'updated',summary}});
  assert.equal(done.title,'Updated successfully');assert.equal(done.message,summary);assert.equal(done.succeeded,true);
  // A clean success restarts by itself: one line, no Restart action, nothing to ask.
  const needsRestart=rebuildPresentation({id:7,kind:'update',state:'done',lines:[],result:{restartRequired:true,title:'Updated, restart needed',repositories:[
    {role:'core',roles:['core'],state:'updated',from:'c2b3e6d0000',to:'634d5c10000'},{role:'workspace',roles:['workspace'],state:'up-to-date'}]}});
  assert.equal(needsRestart.title,'Updated successfully');assert.equal(needsRestart.message,'Core c2b3e6d → 634d5c1.','an unchanged repository is left out');
  assert.equal(needsRestart.succeeded,true);assert.equal(needsRestart.clean,true);assert.doesNotMatch(needsRestart.message,/\n|Restart/);
  const refusedRestart=rebuildPresentation({id:7,kind:'update',state:'done',lines:[],restartRefused:'Restart is turned off here',result:{restartRequired:true,title:'Updated, restart needed',repositories:[{role:'core',roles:['core'],state:'updated',from:'a',to:'b'}]}});
  assert.equal(refusedRestart.title,'Updated, restart needed');assert.equal(refusedRestart.message,'The panel could not restart by itself.','one short line, never the server wording');
  assert.equal(refusedRestart.succeeded,false,'a refused automatic restart keeps Restart as the main action');
  const stillOld=rebuildPresentation({id:7,kind:'update',state:'done',lines:[],result:{state:'up-to-date',restartRequired:true,title:'Updated, restart needed'}});
  assert.equal(stillOld.title,'Updated, restart needed','nothing new while old code still runs keeps the restart result');
  const attention=rebuildPresentation({id:7,kind:'update',state:'done',lines:[],result:{title:'Updated; preparation needs attention',nextAction:'Pending: Rebuild; retry Update.',repositoryLines:['Core: a → b.']}});
  assert.equal(attention.title,'Updated; preparation needs attention','anything left to do keeps the detailed result');assert.equal(attention.clean,undefined);
  const current=rebuildPresentation({id:7,kind:'update',state:'done',lines:['step fetch'],result:{state:'up-to-date',summary:'Workspace already up to date (1111111). Nothing was rebuilt.'}});
  assert.equal(current.title,'Already up to date','success refers to both repositories after fresh fetches');
  const notStarted=rebuildPresentation({kind:'update',state:'running',lines:[]},'The workspace is not a Git clone.');
  assert.equal(notStarted.title,'Update needs attention');assert.equal(notStarted.message,'The workspace is not a Git clone.');assert.equal(notStarted.output,'The workspace is not a Git clone.');
});

// OpenSpec (control-panel): Passive remote updates share maintenance indicators. The owner's later ask: Update shows only
// once the list it opens is read; that read fetches origin's default branch and moves nothing else.
test('the passive update hint reads the list Update opens, and it and local eligibility move nothing until the explicit action', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = await snapshot(dir), tip = await f.workspace.publish('shared.txt', 'New room defaults\n');
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: dir, workspaceKind: 'explicit', port: await freePort() });
  server.panel.updateDeps = { git: f.runner };
  onTeardown(t, () => server.close());
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await server.panel.remoteUpdates.check(true);
  const availability = await fetch(new URL('/api/update/available', server.url));
  assert.equal(availability.status, 200);
  const offer = await availability.json();
  assert.equal(offer.workspace.available, true);
  assert.equal(offer.workspace.tip, tip);
  const listed = await (await fetch(new URL('/api/update/incoming', server.url))).json();
  assert.deepEqual([listed.ready, listed.repositories.find((repo: {role: string}) => repo.role === 'workspace').changes.map((change: {sha: string}) => change.sha)], [true, [tip]],
    'the list Update opens is read before Update shows');
  assert.equal(git(dir, 'rev-parse', 'origin/main'), tip, "the read fetched origin's default branch into its tracking ref");
  const eligibility = await fetch(new URL('/api/update', server.url));
  assert.equal(eligibility.status, 200);
  assert.deepEqual(await snapshot(dir), before, 'no branch, index or working file moved');
  assert.deepEqual(server.panel.jobs.list(), []);
});

test('setup action descriptions use sentence capitalization without changing job metadata',()=>{
  for(const raw of ['install desktop build tools','install desktop build tools…']){
    const job={kind:'desktop-setup',title:raw,state:'running',id:1};
    assert.equal(rebuildPresentation(job).message,'Desktop build tools…');
    assert.equal(job.title,raw);
  }
  assert.equal(rebuildPresentation({kind:'desktop-setup',title:'install core native libraries',state:'running'}).message,'Core native libraries…');
  assert.equal(rebuildPresentation({kind:'desktop-setup',state:'running'}).message,'Desktop prerequisites…');
});

// Intent: every window that installs something is titled Installing while it runs, with its step count as Updating
// shows it when the install reports steps, and the line below names only the item; then Installed, Install failed or
// Cancelled.
test('an install window reads Installing with its counted step, then Installed, Install failed or Cancelled',()=>{
  const title='Install Packaging library (headset)';
  const counted=rebuildPresentation({id:1,kind:'packager-setup',title,state:'running',lines:['Step 1 of 3: library','npm warn deprecated glob@10.5.0']});
  assert.deepEqual([counted.title,counted.progress,counted.message],['Installing',{at:1,total:3},'Packaging library (headset)…']);
  const plain=rebuildPresentation({id:1,kind:'packager-setup',title,state:'running',lines:['npm warn deprecated glob@10.5.0']});
  assert.deepEqual([plain.title,plain.progress],['Installing',null],'an install without steps shows no count');
  const kept=rebuildPresentation({id:1,kind:'packager-setup',title,state:'running',counted:'Step 2 of 3: gradle-cache',lines:Array.from({length:200},(_,i)=>`> Task :app:${i}`)});
  assert.deepEqual(kept.progress,{at:2,total:3},'the count stays once long output pushes its line out of the last lines');
  assert.deepEqual(['done','failed','cancelled'].map(state=>rebuildPresentation({id:1,kind:'packager-setup',title,state:state as 'done',error:state==='done'?null:'stopped',cancelled:state==='cancelled'}).title),['Installed','Install failed','Cancelled']);
  assert.equal(rebuildPresentation({id:1,kind:'packager-setup',title,state:'cancelled',cancelled:true,error:'Job cancelled'}).message,'Packaging library (headset)');
  assert.deepEqual(['running','done','failed','cancelled'].map(state=>rebuildPresentation({id:2,kind:'desktop-setup',title:'install desktop build tools',state:state as 'done',error:state==='failed'?'broken':null,cancelled:state==='cancelled'}).title),['Installing','Installed','Install failed','Cancelled']);
  assert.equal(rebuildPresentation({id:2,kind:'desktop-setup',state:'done',result:{restartRequired:true}}).title,'Restart required','a result that asks for a restart keeps its own title');
});

// Asked for: after a Cancel no window shows a success title; every kind reads the one shared Cancelled, in its window
// and in its pop-up, with a line on how to start the work again.
test('a cancelled Rebuild, Update or Run reads Cancelled in its window and pop-up',async()=>{
  const stopped=(kind:string)=>rebuildPresentation({id:3,kind,title:kind,state:'cancelled',cancelled:true,error:'Job cancelled',lines:['CANCELLED: Job cancelled']});
  assert.deepEqual(['host-rebuild','update','run'].map(kind=>[stopped(kind).title,stopped(kind).message,stopped(kind).cancelled]),[
    ['Cancelled','Stopped. Rebuild again when ready.',true],
    ['Cancelled','Stopped. Completed source changes stay on disk; retry Update to finish interrupted work.',true],
    ['Cancelled','Stopped. Run again when ready.',true]]);
  assert.equal(rebuildPresentation({id:3,kind:'host-rebuild',state:'running',cancelling:true}).title,'Rebuilding','a job still stopping is not cancelled yet');
  const component=await fs.readFile(path.resolve(import.meta.dirname,'../ui/features/console/rebuild-dialog.ts'),'utf8');
  assert.match(component,/if \(cancelledJob\(job\)\) toast\(\{title: CANCELLED, tone: 'info', message: cancelledNote\(job\)\}\)/,'the pop-up reads the same Cancelled and line');
});

test('all host rebuild entry points consume one full dialog component',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [component,navigation,app,index,system,product]=await Promise.all(['features/console/rebuild-dialog.ts','features/shell/navigation.js','pages/app.js','pages/index.html','design-system/design-system.css','pages/style.css'].map(file=>/(?:^|[\/])app\.js$/.test(file)?appSource():fs.readFile(path.join(ui,file),'utf8')));
  const markup=await fs.readFile(path.join(ui,'design-system/composites/progress.tsx'),'utf8');
  assert.match(markup,/<Checkbox label="Autoclose on finish"/);
  assert.doesNotMatch(component,/data-xrb-rebuild-view|View job|onViewJob|setViewJob/);
  assert.match(markup,/data-away-safe="" \{\.\.\.\(parts\.dismiss as object\)\}>Close/);
  assert.match(markup,/<Icon name="check-circle"/);assert.match(markup,/<Icon name="error-circle"/);
  assert.match(component,/\(presentation\.cancelled \|\| presentation\.succeeded && !restartOnClose && autoclose\.checked && job\?\.kind !== 'update'\) && dialog\.open/);
  assert.match(component,/close\.classList\.toggle\('primary', restart\.hidden\)/);
  assert.match(component,/copyBlock\.hidden = output\.hidden = !!presentation\.outputHidden/);
  assert.match(navigation,/import \{rebuildHostInPlace,updateInPlace\} from '\.\.\/console\/rebuild-dialog\.ts'/);
  for(const name of['rebuildHostInPlace','updateInPlace','followStartedJobInPlace','jobLineProgress','reserveJobProgress'])assert.match(app,new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\.\\./console/rebuild-dialog\\.ts'`),`the page takes ${name} from the rebuild dialog`);
  assert.match(markup,/>Retry<\/Button>\s*<Button variant="primary"[^\n]*>Restart<\/Button>/,'the buttons keep one order: Cancel, Retry, Restart, Close');
  assert.doesNotMatch(component,/The job could not start\./);
  assert.doesNotMatch(navigation,/data-ds-rebuild-output|function rebuildDialog|function renderRebuild/);
  assert.doesNotMatch(app,/data-ds-rebuild-output|id="host-rebuilding"/);
  assert.doesNotMatch(index,/id="host-rebuilding"|data-ds-rebuild-dialog/);
  assert.match(system,/\.ds-progress-status-icon/);assert.match(system,/\.ds-progress-dialog \.ds-dialog-actions\.is-building button/);
  assert.doesNotMatch(product,/panel-rebuilding|rebuild-status-icon|rebuild-check|rebuild-error/);
});

test('only a successful Update that needs a restart restarts the panel by itself, never forcing active work',async()=>{
  assert.equal(autoRestartsAfter({kind:'update',state:'done',result:{restartRequired:true}}),true);
  assert.equal(autoRestartsAfter({kind:'update',state:'failed',result:{restartRequired:true}}),false,'a failed Update keeps its result readable');
  assert.equal(autoRestartsAfter({kind:'update',state:'done',result:{restartRequired:false}}),false);
  assert.equal(autoRestartsAfter({kind:'rebuild',state:'done',result:{restartRequired:true}}),false);
  assert.equal(autoRestartsAfter(null),false);
  const ui=path.resolve(import.meta.dirname,'../ui');
  const component = await fs.readFile(path.join(ui, 'features/console/rebuild-dialog.ts'), 'utf8');
  // Update closes its dialog and never polls or POSTs for restart. Rebuild still uses idle-only admission.
  assert.match(component,/if \(autoRestartsAfter\(job\)\) \{[^}]*progress\.close\(\{ restart: false \}\);/);
  assert.match(component,/else if \(job\.kind === 'host-rebuild'[^\n]*\{[\s\S]*restartPanelWhenIdle\(safe/);
  assert.match(component,/autoclose\.closest\('label'\)!\.hidden = job\?\.kind === 'update'/,'Update has no autoclose choice');
  assert.match(component,/close\.hidden = presentation\.running \|\| !restart\.hidden \|\|/,'a shown Restart is the only button');
  assert.match(component,/if \(outcome\?\.refused\) \{\s*if \(wasOpen && !progress\.hasOtherProgress\) progress\.show\(\{\.\.\.job, restartRefused: outcome\.refused\}\)/,'a refused automatic restart reopens only a dialog it owned before attempting restart');
  assert.doesNotMatch(component,/presentation\.clean \|\| !recovery\.restart/,'Restart is never hidden for a successful Update that still needs it');
  assert.doesNotMatch(component,/outcome === 'busy'\) progress\.show\(job\)/);
});

for (const replaced of [false, true]) test(replaced
  ? 'Rebuild follows the replacement panel without posting Restart again'
  : 'Rebuild waits for the same panel and never confirms stopping active work', async t => {
  const origin = 'http://127.0.0.1:5181';
  const priorDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let resumed = 0;
  const doc = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} }, querySelectorAll: () => [],
    defaultView: { MutationObserver: class { observe() {} disconnect() {} } },
    xrbUiRevision: 'same-assets', xrbPanelResume: () => { resumed++; },
  });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  t.after(() => {
    if (priorDocument) Object.defineProperty(globalThis, 'document', priorDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  const requests: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, init?: RequestInit) => {
    assert.equal(url.origin, origin);
    if (url.pathname === '/api/ping') return Response.json({
      app: 'ds-control-panel', instanceId: replaced && requests.length ? 'replacement' : 'original',
      ready: true, uiRevision: 'same-assets',
    });
    assert.equal(url.pathname, '/api/restart');
    assert.equal(init?.method, 'POST');
    requests.push(JSON.parse(String(init?.body)));
    return requests.length === 1 || replaced
      ? Response.json({ error: 'Build in progress', details: { retryWhenIdle: true } }, { status: 409 })
      : Response.json({ error: 'Restart is unavailable' }, { status: 409 });
  });
  const waits: string[] = [];
  const result = await restartPanelWhenIdle(origin, { pause: async () => {}, onWaiting: message => {
    waits.push(message);
    assert.equal(waits.length, 1, 'Rebuild must not ask the replacement to restart');
  } });
  assert.deepEqual(waits, ['Build in progress']);
  const idleRestart = { confirm: false, ifIdle: true, expectedInstanceId: 'original' };
  assert.deepEqual(requests, replaced ? [idleRestart] : [idleRestart, idleRestart]);
  assert.deepEqual(result, replaced ? 'resumed' : { refused: 'Restart is unavailable' });
  assert.equal(resumed, replaced ? 1 : 0);
});

// The panel's front answers this to a request it still held as XR Build restarted fully (panel-front.ts).
test('Rebuild follows a full restart that left its Restart request not started', async t => {
  const origin = 'http://127.0.0.1:5181';
  const priorDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let resumed = 0;
  const doc = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} }, querySelectorAll: () => [],
    defaultView: { MutationObserver: class { observe() {} disconnect() {} } },
    xrbUiRevision: 'same-assets', xrbPanelResume: () => { resumed++; },
  });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  t.after(() => {
    if (priorDocument) Object.defineProperty(globalThis, 'document', priorDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  let requests = 0, closedPings = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    if (url.pathname === '/api/ping') {
      // The old front closed its port with that answer; the new panel answers a moment later.
      if (requests && closedPings++ < 2) throw new TypeError('Failed to fetch');
      return Response.json({ app: 'ds-control-panel', instanceId: requests ? 'replacement' : 'original', ready: true, uiRevision: 'same-assets' });
    }
    if (url.pathname !== '/api/restart') return new Response(null, { status: 404 });
    requests++;
    return Response.json({ error: RESTART_UNDELIVERED_MESSAGE, details: { code: RESTART_UNDELIVERED_CODE } }, { status: 503 });
  });
  assert.equal(await restartPanelWhenIdle(origin, { pause: async () => {} }), 'resumed');
  assert.equal(requests, 1, 'the Restart request is never sent again');
  assert.equal(resumed, 1);
});

test('Update tooltip is quiet about ahead-only history and explains how divergence is handled', () => {
  const workspace = { available: true, ahead: 7, behind: 0, upstream: 'origin/main' };
  assert.match(updateTooltip({ workspace }), /no missing commits/);
  assert.doesNotMatch(updateTooltip({ workspace }), /ahead|7 commits|reconcile|attention/);
  assert.match(updateTooltip({ workspace: { ...workspace, behind: 1 } }), /histories differ.*merged pull request already carries.*names the ones it cannot place/);
});

// XR2-445: a held workspace names its conflicting files in the Update item's tooltip, even without an upstream.
test('Update tooltip names the files a conflicting merge held', () => {
  const workspace = { available: false, reason: 'The branch live has no upstream to update from.', held: ['projects/app/a.txt', 'shared.txt'] };
  for (const heldReason of ['merge', 'unsaved', 'commit']) {
    const text = updateTooltip({ workspace: { ...workspace, heldReason } });
    assert.match(text, /conflicting files unchanged: projects\/app\/a\.txt, shared\.txt\. Open Update to review them/);
  }
});

test('closing a finished Rebuild that needs a restart restarts the panel; other outcomes just close', async () => {
  assert.equal(restartsOnClose({kind:'host-rebuild',state:'done',result:{restart:true}}),true);
  assert.equal(restartsOnClose({kind:'host-rebuild',state:'done',result:{restartRequired:true}}),true);
  assert.equal(restartsOnClose({kind:'host-rebuild',state:'done',result:{}}),false);
  assert.equal(restartsOnClose({kind:'host-rebuild',state:'failed',result:{restart:true}}),false,'a failed Rebuild keeps its output readable');
  assert.equal(restartsOnClose({kind:'desktop-setup',state:'done',result:{restartRequired:true}}),false,'a Windows restart is never a panel restart');
  assert.equal(restartsOnClose(null),false);
  const source = await fs.readFile(new URL('../ui/features/console/rebuild-dialog.ts', import.meta.url), 'utf8');
  assert.match(source, /addEventListener\('close', \(\) => \{ if \(skipCloseRestart\) \{ skipCloseRestart = false; return; \} if \(dialog\.open \|\| !restartOnClose\) return; restartOnClose = false; void recovery\.restart\?\.\(\); \}\)/);
  // A successful Rebuild that needs a restart restarts by itself without forcing; autoclose never forces it.
  assert.match(source, /presentation\.succeeded && !restartOnClose && autoclose\.checked/);
  assert.equal(rebuildRestartsAfter({kind:'host-rebuild',state:'done',result:{restart:true}}),true);
  assert.equal(rebuildRestartsAfter({kind:'host-rebuild',state:'done',result:{}},{panelOutdated:true}),true,'changed panel code needs a restart too');
  assert.equal(rebuildRestartsAfter({kind:'host-rebuild',state:'done',result:{}}),false,'no restart when none is needed');
  assert.equal(rebuildRestartsAfter({kind:'host-rebuild',state:'failed',result:{restart:true}},{panelOutdated:true}),false,'failures never restart');
  assert.match(source, /else if \(job\.kind === 'host-rebuild'[^\n]*\{\s*const wasOpen = progress\.open;\s*progress\.close\(\{ restart: false \}\)/);
});

test('progress shows after a dialog title as the current step of the total, never a time or a percentage', async () => {
  const { progressLabel, stepProgress } = await import('../ui/design-system/design-system.js');
  assert.equal(progressLabel({ at: 4, total: 6 }), '(4/6)');
  assert.equal(progressLabel({ percent: 41.6 } as any), '', 'a percentage is never title progress');
  assert.equal(progressLabel({ text: '0:03' } as any), '', 'an elapsed time is never title progress');
  for (const invalid of [{ at: 0, total: 3 }, { at: 4, total: 3 }, { at: 1.5, total: 3 }, { at: 1, total: 0 }]) assert.equal(progressLabel(invalid), '', JSON.stringify(invalid));
  assert.equal(progressLabel(null), '');
  assert.deepEqual(stepProgress(['Installing X.', 'Step 1 of 3: download', 'download: 1.0 MB of 2.0 MB (50%)', 'Step 2 of 3: packages', 'packages: 3 of 9 (33%)']), { at: 2, total: 3, step: 'packages' });
  assert.equal(stepProgress(['download: 1.0 MB of 2.0 MB (50%)']), null);
  const done = rebuildPresentation({ id: 8, kind: 'update', state: 'done', lines: ['step check'], result: { summary: 'Updated' } });
  assert.equal(done.progress, null);
});

test('running job progress comes from its recent output: the package pipeline stage or a counted install step, never a percentage',()=>{
  assert.equal(jobLineProgress([]),null);
  assert.equal(jobLineProgress(['compiling','linking']),null);
  assert.equal(jobLineProgress(['download: 2 MB of 4 MB (50%)','unpacking']),null,'a percentage stays in the log');
  assert.deepEqual(jobLineProgress(['Step 2 of 3: packages',...Array.from({length:30},(_,i)=>`packages: ${i} of 30 (${i*3}%)`)]),{at:2,total:3},'a counted step lasts until the next, however long its log');
  assert.deepEqual(jobLineProgress(['packages: 1 of 3 (33%)','pipeline: verify']),{at:3,total:4},'the latest report wins');
  assert.deepEqual(jobLineProgress(['pipeline: target station']),{at:4,total:4});
  assert.equal(jobLineProgress(['pipeline: stage',...Array.from({length:20},(_,i)=>`line ${i}`)]),null,'an old pipeline stage does not stay in the title');
  assert.equal(rebuildPresentation({kind:'host-rebuild',state:'running',lines:['fetch (25%)']}).progress,null,'a rebuild percentage is log output only');
  assert.equal(rebuildPresentation({kind:'host-rebuild',state:'done',lines:['fetch (25%)']}).progress,null);
});

test('a Rebuild that loaded plugin services in place says so and does not restart', () => {
  const job = {kind:'host-rebuild',state:'done',lines:['Plugin services reloaded in place: Demo.'],result:{pluginsReloaded:['Demo']}};
  const view = rebuildPresentation(job);
  assert.equal(view.title,'Rebuilt'); assert.equal(view.succeeded,true);
  assert.equal(view.message,'The host and workspace plugins are ready. Plugin code loaded without a restart.');
  assert.equal(restartsOnClose(job),false);
  assert.equal(rebuildRestartsAfter(job),false,'loaded in place: no restart');
  assert.equal(rebuildRestartsAfter(job,{panelOutdated:true}),true,'the panel\'s own changed code still restarts');
  const fallback = {kind:'host-rebuild',state:'done',lines:[],result:{restartRequired:true}};
  assert.equal(rebuildPresentation(fallback).title,'Restart needed'); assert.equal(rebuildRestartsAfter(fallback),true);
  assert.equal(rebuildPresentation({kind:'host-rebuild',state:'done',lines:[],result:{}}).message,'The host and workspace plugins are ready.');
});

// OpenSpec (control-panel): both progress dialogs share one Autoclose setting; the older Rebuild value is carried over once.
test('Autoclose on finish is one setting; a value only the old Rebuild key holds moves to the surviving key once',async()=>{
  const {readAutoclose,writeAutoclose,subscribeAutoclose,PROGRESS_AUTOCLOSE_KEY,LEGACY_REBUILD_AUTOCLOSE_KEY}=await import('../ui/shared/progress-autoclose.js');
  const make=(seed:Record<string,string>)=>{const map=new Map(Object.entries(seed));return{map,getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>void map.set(k,v),removeItem:(k:string)=>void map.delete(k)};};
  assert.equal(PROGRESS_AUTOCLOSE_KEY,'panel.progressAutoclose');assert.equal(LEGACY_REBUILD_AUTOCLOSE_KEY,'panel.rebuildAutoclose');
  const old=make({'panel.rebuildAutoclose':'1'});
  assert.equal(readAutoclose(old),true,'a person who turned Autoclose on for Rebuild keeps it');
  assert.deepEqual([...old.map],[['panel.progressAutoclose','1']],'the old key is removed after the move');
  const both=make({'panel.rebuildAutoclose':'1','panel.progressAutoclose':'0'});
  assert.equal(readAutoclose(both),false,'the surviving key holds the later choice');
  assert.equal(both.map.has('panel.rebuildAutoclose'),false);
  const fresh=make({});assert.equal(readAutoclose(fresh),false);
  writeAutoclose(fresh,true);assert.equal(readAutoclose(fresh),true);
  assert.equal(readAutoclose(null),false);
  // Both progress dialogs live for the whole page: a choice made in one must reach the other.
  let heard=0;const stop=subscribeAutoclose(()=>heard++);
  writeAutoclose(fresh,false);assert.equal(heard,1);assert.equal(readAutoclose(fresh),false);
  stop();writeAutoclose(fresh,true);assert.equal(heard,1,'a dialog that unmounted no longer listens');
});

// Source: the XR2-1012 plan the captain approved: Update opens on what will come, and one primary Update starts it. The
// captain's later ask: a check looks like the small Loading dialog, a checkout with nothing new is not listed, and the line
// under the title drops the counts ("Checked origin just now.").
const NOW=Date.parse('2026-12-30T14:30:00+01:00');
const change=(sha:string,name:string,pull:number|null,at:string,body='')=>({sha,name,body,pull,at});
const core={role:'core',roles:['core'],state:'ok',error:null,defaultBranch:'main',tip:'a'.repeat(40),changes:[
  change('a'.repeat(40),'fix(debug): name each headset wait stage',688,'2026-12-30T14:19:00+01:00','The dialog names each stage.'),
  change('b'.repeat(40),'feat(tools): refuse a push with a personal address',690,'2026-12-30T14:18:00+01:00')]};
const workspace={role:'workspace',roles:['workspace'],state:'ok',error:null,defaultBranch:'main',tip:'c'.repeat(40),changes:[change('c'.repeat(40),'chore: direct push',null,'2026-12-17T10:00:00+01:00')]};
const read={checkedMs:NOW-30_000,repositories:[core,workspace]};

test('the review lists Core then Workspace with one primary Update and no Cancel',()=>{
  const view=reviewPresentation({phase:'result',read},NOW);
  assert.equal(view.state,'idle');assert.equal(view.title,'3 new changes');assert.equal(view.message,'Checked origin just now.');
  assert.deepEqual(view.groups.map(group=>[group.label,group.changes.map(item=>[item.pull,item.ago])]),[['Core',[[688,'11m ago'],[690,'12m ago']]],['Workspace',[[null,'13d ago']]]]);
  assert.deepEqual([view.update,view.retry,view.close],['ready',null,false],'Update is the one button: no Retry and no Close, and Cancel is not part of a review');
});

test('a checkout with nothing new is left out, heading included',()=>{
  const view=reviewPresentation({phase:'result',read:{...read,repositories:[{...core,changes:[core.changes[0]!]},{...workspace,changes:[]}]}},NOW);
  assert.deepEqual([view.title,view.message],['1 new change','Checked origin just now.']);
  assert.deepEqual(view.groups.map(group=>group.label),['Core'],'Workspace has no row and no heading');
});

// Source: the owner's ask that Update's badge show only once its list is read, so a click opens that list at once. That
// list was read before the dialog opened: the line under the title says when, until the quiet refresh replaces it.
test('a list read before the dialog opened says how long ago origin was checked',()=>{
  assert.equal(reviewPresentation({phase:'result',read:{...read,checkedMs:NOW-3*60_000}},NOW).message,'Checked origin 3m ago.');
});

// Source: the captain's ask that Update's tooltip say "X new change" as the header of its dialog does, in place of
// "New commits on core": the same words from the same list, over every checkout, and the header's own words before it is read.
test('the Update tooltip reads the header its dialog opens on',()=>{
  assert.equal(reviewTitle({...read,ready:true,repositories:[{...core,changes:[core.changes[0]!]}]}),'1 new change');
  assert.equal(reviewTitle({...read,ready:true}),'3 new changes','Core and Workspace count together');
  assert.equal(reviewTitle({...read,ready:true,repositories:[{...core,changes:[]},workspace]}),'1 new change','a change on Workspace alone');
  assert.equal(reviewTitle({...read,ready:false}),'Checking for updates','a list the badge did not wait for is not counted');
  assert.equal(reviewTitle(null),'Checking for updates');
});

test('while checking, only the header shows: no list and no buttons',()=>{
  const view=reviewPresentation({phase:'checking',cached:read},NOW);
  assert.deepEqual([view.state,view.title,view.message,view.update,view.retry,view.close],['running','Checking for updates','Refreshing from origin…',null,null,false]);
  assert.deepEqual(view.groups,[],'the last list is not drawn while it checks');
});

test('nothing new offers only Close',()=>{
  const view=reviewPresentation({phase:'result',read:{checkedMs:NOW,repositories:[{...core,changes:[]},{...workspace,changes:[]}]}},NOW);
  assert.deepEqual([view.state,view.title,view.message,view.update,view.retry,view.close],['done','Already up to date','Core and Workspace match origin/main, checked just now.',null,null,true]);
  assert.deepEqual(view.groups,[],'the header says it; no checkout is listed with "No new changes."');
  const one=reviewPresentation({phase:'result',read:{checkedMs:NOW,repositories:[{...core,roles:['core','workspace'],changes:[]}]}},NOW);
  assert.equal(one.message,'Core/Workspace match origin/main, checked just now.','a workspace that is the core checkout is one entry');
});

test('a failed read shows the last list under a warning with only a primary Retry',()=>{
  const failed=(repo:typeof core)=>({...repo,state:'failed',error:'Origin did not answer.',tip:null,changes:[]});
  const view=reviewPresentation({phase:'result',read:{checkedMs:NOW,repositories:[failed(core),failed(workspace)]},cached:{...read,checkedMs:NOW-2*3600_000}},NOW);
  assert.deepEqual([view.state,view.title,view.message,view.update,view.retry,view.close],['failed','Could not check for updates','Origin did not answer. The list shows the last check, 2h ago.',null,'primary',false]);
  assert.deepEqual(view.groups.map(group=>[group.label,group.warning,group.changes.length]),[['Core','Not refreshed: origin did not answer.',2],['Workspace','Not refreshed: origin did not answer.',1]]);
  const lastHadOne=reviewPresentation({phase:'result',read:{checkedMs:NOW,repositories:[failed(core),failed(workspace)]},cached:{...read,repositories:[core,{...workspace,changes:[]}]}},NOW);
  assert.deepEqual(lastHadOne.groups.map(group=>group.label),['Core'],'a checkout the last check found nothing new in is left out');
  assert.equal(reviewPresentation({phase:'result',error:'The check failed (409)'},NOW).message,'The check failed (409)');
});

test('one unreadable checkout keeps Update and adds Retry, and it is left out of the pin',()=>{
  const unread={...workspace,state:'failed',error:'Origin did not answer.',tip:null,changes:[]};
  const partial={checkedMs:NOW,repositories:[core,unread]};
  const view=reviewPresentation({phase:'result',read:partial},NOW);
  assert.deepEqual([view.title,view.message,view.update,view.retry],['2 new changes','Checked Core just now. Workspace could not be read.','ready','plain']);
  assert.deepEqual(view.groups.map(group=>[group.label,group.warning]),[['Core',undefined],['Workspace','Could not read Workspace: Origin did not answer. Update still tries it and reports what happens.']],
    'the unread checkout stays listed, with nothing to show but why it could not be read');
  assert.deepEqual(reviewedCommits(partial),{core:'a'.repeat(40)});
  assert.deepEqual(reviewedCommits(read),{core:'a'.repeat(40),workspace:'c'.repeat(40)},"the pin is each checkout's listed tip");
});

test('nothing new still offers Update while an earlier update has not finished its rebuild',()=>{
  const view=reviewPresentation({phase:'result',read:{checkedMs:NOW,repositories:[{...core,changes:[]},{...workspace,changes:[],unfinished:true}]}},NOW);
  assert.deepEqual([view.title,view.message,view.update,view.close],['Finish the last update','The last update did not finish its setup and rebuild for Workspace. Update finishes it.','ready',false]);
});
