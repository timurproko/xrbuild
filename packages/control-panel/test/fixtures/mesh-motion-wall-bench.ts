/** Explicit disposable real HTTP/process/browser measurement. No camera or person's panel. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { createServer } from '../../src/server.ts';
import { freePort } from '../../src/host-runner.ts';
import { HandMeshRun } from '../../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES } from '../../../sdk/src/hand-mesh-protocol.ts';
import { MESH_RETENTION_POLICY } from '../../../sdk/src/hand-mesh-retention.ts';
import { decodeMessage } from '../../../sdk/src/protocol.ts';
import { handsMessage, openHand } from '../../../sdk/test/fixtures.ts';
import { poseAt } from '../../../sdk/test/mesh-motion-bench.ts';
import { summarizeMotion, rejectionReason, percentiles } from '../../../sdk/test/mesh-motion-metrics.ts';
import { withBrowser, sleep } from '../browser-fixture.ts';
const out = process.env.XRB_PROOF_DIR;
if (!out || !process.env.XRB_TEST_MESH_SUPERVISOR || !process.env.XRB_TEST_BROWSER) throw new Error('Explicit owned proof/test paths, fake supervisor and disposable browser required');
await fs.mkdir(out, { recursive: true });
const profile = process.env.XRB_BENCH_PROFILE ?? 'heavy', omissions = process.env.XRB_BENCH_OMISSIONS ?? 'none';
const seconds = Number(process.env.XRB_BENCH_SECONDS ?? 5);
const core = path.resolve(import.meta.dirname, '../../../..'), workspace = await fs.mkdtemp(path.join(out, 'wall-workspace-')), port = await freePort();
const app = createServer({ repo: core, workspace, port }); app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
const runs = Array.from({ length: 3 }, () => new HandMeshRun(() => [new URL(app.url).origin], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR }));
// Bench-only observation around actual dispatch/completion; no product telemetry or wire extension.
const workerRows: { policy: string; sequence: number; workerRoundTripMs: number }[] = [];
for (const [i, run] of runs.entries()) {
  const r = run as any, pump = r.pump.bind(r), finish = r.finishWork.bind(r), started = new WeakMap<object, number>();
  r.pump = () => { pump(); if (r.current && !started.has(r.current)) started.set(r.current, performance.now()); };
  r.finishWork = () => { const work = r.current, at = work && started.get(work); if (work && at !== undefined) workerRows.push({ policy: ['app-before', 'hands-before', 'current-hands'][i], sequence: work.frame.sequence, workerRoundTripMs: performance.now() - at }); finish(); };
}
const plugin = { owner: 'workspace:fixture', id: 'surface', label: 'Synthetic surface', available: true, reason: '', program: process.execPath,
  declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Synthetic surface', program: 'worker.exe', args: [fileURLToPath(new URL('./mesh-motion-worker.ts', import.meta.url)), profile, omissions], capabilities: MESH_CAPABILITIES, settingsVersion: 1, settings: [] }) };
try {
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const origin = new URL(app.url).origin, descriptors = await Promise.all(runs.map(r => r.start(plugin)));
  for (let i = 0; i < 1000 && runs.some(r => r.state().phase === 'Preparing'); i++) await sleep(10);
  if (runs.some(r => r.state().phase !== 'Ready')) throw new Error('Fake processor preparation failed');
  const baseline = process.env.XRB_BENCH_BASELINE;
  if (!baseline) throw new Error('Explicit XRB_BENCH_BASELINE client snapshot required');
  let source = stripTypeScriptTypes(await fs.readFile(baseline, 'utf8'), { mode: 'strip' });
  source = source.replace(/from 'file:[^']+(hand-mesh-(?:protocol|motion))\.ts'/g, `from '${origin}/sdk/$1.js'`);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await navigate(app.url + 'hands/', `document.body?.dataset.handsView === 'ready'`);
    await evaluate(`(async()=>{
      window.THREE=await import('three'); window.openHand=${openHand.toString()}; window.poseAt=${poseAt.toString()};
      window.rejectionReason=${rejectionReason.toString()}; window.meshMotion=(await import('/sdk/hand-mesh-motion.js')).meshMotion;
      window.rows=[];window.httpRows=[];window.motion='still';window.recording=false;window.seq=0;window.trace=[];
      const labels=['app-before','hands-before','current-hands'], descriptors=${JSON.stringify(descriptors)}, limits=[{maxAgeMs:100,maxResidualM:.01},{maxAgeMs:500,maxResidualM:.02},${JSON.stringify(MESH_RETENTION_POLICY)}];
      window.supply=Object.fromEntries(labels.map(k=>[k,{latest:new Map(),omitted:new Map(),history:new Map()}]));
      const decode=(await import('/sdk/hand-mesh-protocol.js')).decodeMeshResult, realFetch=fetch;
      window.fetch=async(...args)=>{
        const label=labels.find((_,i)=>String(args[0]).startsWith(descriptors[i].url));
        if(!label||!String(args[0]).endsWith('/frame'))return realFetch(...args);
        const started=performance.now(),frame=JSON.parse(args[1].body),phase=motion,measured=recording;
        const response=await realFetch(...args),headersMs=performance.now()-started;
        const bytes=await response.clone().arrayBuffer(),bodyMs=performance.now()-started;
        if(response.status===200){
          const result=decode(new Uint8Array(bytes)), state=supply[label];
          for(const pose of frame.hands){
            const missing=!result.meshes.some(s=>s.id===pose.id);state.omitted.set(pose.id,missing);
            if(!missing){const item={pose,at:frame.sampleMs};state.latest.set(pose.id,item);const history=state.history.get(pose.id)||[];history.push(item);if(history.length>100)history.shift();state.history.set(pose.id,history);}
          }
          if(measured)httpRows.push({policy:label,motion:phase,sequence:frame.sequence,headersMs,bodyMs,status:response.status,hands:frame.hands.length,omissions:frame.hands.length-result.meshes.length});
        }else if(measured)httpRows.push({policy:label,motion:phase,sequence:frame.sequence,headersMs,bodyMs,status:response.status,hands:frame.hands.length,omissions:null});
        return response;
      };
      window.v=(await import('/hands.js')).handsPage.view;
      const Before=(await import('data:text/javascript;base64,${Buffer.from(source).toString('base64')}')).HandMeshClient;
      window.clients=[new Before(descriptors[0]),new Before(descriptors[1])];clients[1].setDrawLimits({maxAgeMs:500,maxResidualM:.02,carryMs:250});
      const drawn=new WeakMap(),{HandVisual}=await import('/sdk/hand-visual.js'),draw=HandVisual.prototype.updateMeshes;
      window.picture='current-hands';
      HandVisual.prototype.updateMeshes=function(surfaces,panel){
        const at=performance.now(),lists=[...clients.map(c=>{c.observed(v.currentHands.map(h=>h.id));return c.update(v.currentHands,at);}),surfaces];
        if(v.currentHands.length===2)for(let i=0;i<3;i++)for(const h of v.currentHands){
          const label=labels[i],s=lists[i].find(m=>m.id===h.id),state=supply[label],latest=state.latest.get(h.id);
          if(s&&!drawn.has(s.positions)){const age=s.sourceAgeMs??0,history=state.history.get(h.id)||[];let best=null,error=Infinity;for(const item of history){const e=Math.abs((at-item.at)-age);if(e<error){best=item;error=e;}}if(best)drawn.set(s.positions,best);}
          const source=s?drawn.get(s.positions):latest,ageMs=source?at-source.at:null,residualM=source?meshMotion(source.pose,h)?.residualM??null:null;
          const attachmentErrorM=s&&source?new THREE.Vector3(...source.pose.keypoints[0]).applyMatrix4(new THREE.Matrix4().fromArray(s.transform)).distanceTo(new THREE.Vector3(...h.keypoints[0])):null;
          if(recording)rows.push({at,motion,policy:label,id:h.id,shown:!!s,ageMs,residualM,attachmentErrorM,workerOmitted:state.omitted.get(h.id)??false,reason:s?null:rejectionReason(ageMs,residualM,limits[i].maxAgeMs,limits[i].maxResidualM)});
        }
        draw.call(this,lists[labels.indexOf(picture)],panel);
      };
      await v.setProfile({appearance:{showJoints:false,showBones:false}});v.beginSession({epoch:'wall-fixture'});v.setMeshRuntime(descriptors[2]);
      window.frameTemplate=${JSON.stringify(decodeMessage(handsMessage([{ id: 1 }, { id: 2 }], 0)))};
      window.alive=true;window.motionStart=performance.now();
      function feed(at){if(!alive)return;const f=structuredClone(frameTemplate);f.hostTimeMs=f.captureTimeMs=at;f.hands.forEach((h,i)=>{h.keypoints=poseAt(at-motionStart,motion,i+1).keypoints;});v.pushFrame({epoch:'wall-fixture',sequence:seq++,frame:f,capturePageMs:at});requestAnimationFrame(feed);}requestAnimationFrame(feed);
    })()`);
    for (let i = 0; i < 100 && !await evaluate('v.meshState !== null'); i++) await sleep(20);
    if (!await evaluate('v.meshState !== null')) throw new Error('Mesh negotiation failed; missing connection is not motion evidence');
    for (const motion of ['still', 'normal', 'fast', 'articulation-stress']) {
      await evaluate(`motion=${JSON.stringify(motion)};motionStart=performance.now();recording=false`); await sleep(1500);
      await evaluate('recording=true'); await sleep(seconds * 1000); await evaluate('recording=false');
      for (const policy of ['app-before', 'hands-before', 'current-hands']) {
        await evaluate(`picture=${JSON.stringify(policy)}`); await sleep(100);
        const image = await send('Page.captureScreenshot', { format: 'png' }); await fs.writeFile(path.join(out, `${motion}-${policy}.png`), Buffer.from(image.data, 'base64'));
      }
      await evaluate(`picture='current-hands'`);
    }
    const data = await evaluate('({rows,httpRows})');
    const summaries = [];
    for (const policy of ['app-before', 'hands-before', 'current-hands']) for (const motion of ['still', 'normal', 'fast', 'articulation-stress']) {
      const rows = data.rows.filter((r: any) => r.policy === policy && r.motion === motion), http = data.httpRows.filter((r: any) => r.policy === policy && r.motion === motion);
      summaries.push({ policy, motion, ...summarizeMotion(rows), workerOmissionFraction: http.reduce((n: number, r: any) => n + (r.omissions ?? 0), 0) / http.reduce((n: number, r: any) => n + r.hands, 0),
        headersMs: percentiles(http.map((r: any) => r.headersMs)), bodyMs: percentiles(http.map((r: any) => r.bodyMs)), workerRoundTripMs: percentiles(workerRows.filter(r => r.policy === policy && http.some((h: any) => h.sequence === r.sequence)).map(r => r.workerRoundTripMs)), renderHz: rows.length / 2 / seconds });
    }
    await fs.writeFile(path.join(out, 'wall-motion-results.json'), JSON.stringify({ method: 'paired client snapshots and actual Hands viewport; real contained workers/pipes/HTTP/WebGL; response-clone decoding instrumentation included; no device/scanout/anatomical-fit claim', profile, omissions, summaries, workerRows, ...data }, null, 2));
    console.log(JSON.stringify(summaries, null, 2));
    await evaluate('alive=false;clients.forEach(c=>c.close());v.clearSession();dispatchEvent(new Event("pagehide"))');
  });
} finally {
  const stopped = await Promise.allSettled(runs.map(r => r.stop()));
  await app.close(); await fs.rm(workspace, { recursive: true, force: true });
  const failure = stopped.find(r => r.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
}
