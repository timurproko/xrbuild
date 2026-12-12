import { randomUUID } from 'node:crypto';
import { createCaptureWriter } from './capture-writer.mjs';
import { INPUT_LIMITS, SCHEMAS } from './input-format.mjs';
import { clipLimit } from './format.mjs';

const sourceKey = s => JSON.stringify([s.sourceId,s.sourceEpoch,s.observationEpoch]);
const sameTarget = (a,b) => a && b && a.targetId===b.targetId && a.targetEpoch===b.targetEpoch && a.sessionId===b.sessionId && a.headerId===b.headerId;
const policy = t => JSON.stringify([...t.enabledKinds].sort());
const nullClocks = () => ({captureMs:null,publishMs:null,arrivalMs:null});
function descriptor(s,i) {
  return {trackId:`hands-${i}`,kind:'hands',schema:{id:SCHEMAS.hands,version:1},
    source:{owner:s.owner,id:s.provider,sourceEpoch:s.sourceEpoch,trackEpoch:s.observationEpoch,sessionId:s.sessionId,providerVersion:s.providerVersion||null},
    capture:{stage:'provider-publication',fidelity:'original-provider-published'},units:'panel-metres:x-right,y-up,z-viewer',
    clock:{domain:'windows-qpc-ms',mappings:[{segment:0,sourceOriginMs:0,offsetOriginMs:0,scale:1,uncertaintyMs:null}]},
    initialState:{known:false},bounds:{eventBytes:INPUT_LIMITS.eventBytes,stateItems:255,textBytes:0}};
}

/** Optional, passive until start(). The injected seams are local synthetic-test dependencies, never HTTP options. */
export function createHandsCapture({workspace,capabilities={},settings=()=>({}),signal},deps={}) {
  const now=deps.now??(()=>performance.now()),interval=deps.setInterval??setInterval,cancelInterval=deps.clearInterval??clearInterval;
  const timeout=deps.setTimeout??setTimeout,cancelTimeout=deps.clearTimeout??clearTimeout,makeWriter=deps.createWriter??createCaptureWriter;
  const targets=capabilities.inputCaptureTargetsV1,raw=capabilities.rawHandPublicationsV1,activity=capabilities.inputActivityV1;
  const supported=targets?.version===1&&raw?.version===1&&activity?.version===1;
  let take=null,closed=false,unsubscribe=()=>{},latestSavedId=null,latestSavedPartialReason=null,saveSerial=0,error='',snapshot={targets:[]},timer,closeWork=null;
  const commands=new Map();
  const refresh=()=>{if(supported&&!signal?.aborted)try{snapshot=targets.snapshot();}catch{}return snapshot;};
  const elapsed=(t,wall=now())=>Math.min(t.maxMs,t.intervals.reduce((sum,i)=>sum+Math.max(0,Math.min(wall,i.end??wall)-i.start),0));
  const offset=(t,wall)=>{const i=t.intervals.find(i=>wall>=i.start&&(i.end===null||wall<i.end));return i?{ms:i.activeStart+wall-i.start,interval:i.index}:null;};
  const busy=()=>!!take&&(['arming','recording','saving'].includes(take.phase)||take.cleanupBlocked);
  function unavailable(t,ignoreActivity=false) {
    if(!supported)return 'Capture requires compatible target, raw-hand and activity capabilities.';
    if(closed||signal?.aborted)return 'Recorder is closed.';
    if(!t?.running)return 'Start this target before recording.';
    if(!Array.isArray(t.enabledKinds)||!t.enabledKinds.length)return 'Enabled input policy is unavailable.';
    if(t.enabledKinds.some(k=>k!=='hands'))return 'Digital clip integration unavailable: this app enables mouse or keyboard input, which recordings cannot hold yet.';
    if(t.pauseKnown===false)return 'The target Pause application is unverified.';
    if(t.paused)return 'Resume this target before recording.';
    if(!t.sources.length||t.sources.length>Math.min(INPUT_LIMITS.tracks,raw.limits?.handles??8))return 'No supported bounded hand source set is available.';
    if(!t.sources.some(s=>s.eligible&&s.clockMapping))return 'Wait for fresh raw hand publications with a synchronized clock.';
    if(!ignoreActivity&&activity.available?.()===false)return 'Recording or playback already owns this workspace, or its activity lock requires explicit recovery.';
    return '';
  }
  function status() {
    refresh();const active=busy(),t=take;
    return {phase:t?.phase??'idle',busy:active,error,latestSavedId,latestSavedPartialReason,saveSerial,
      targets:snapshot.targets.map(target=>({targetId:target.targetId,targetEpoch:target.targetEpoch,headerId:target.headerId,eligible:!active&&!unavailable(target),reason:active?'Another take is recording or saving.':unavailable(target)})),
      take:t?{id:t.id,headerId:t.target.headerId,targetEpoch:t.target.targetEpoch,elapsedMs:t.startWall===null?0:elapsed(t,t.endWall??now()),maxMs:t.maxMs,paused:t.paused,pauseKnown:!t.pauseUncertain}:null};
  }
  function clearDeadline(t){if(t.deadline!==null){cancelTimeout(t.deadline);t.deadline=null;}}
  function clearUncertainty(t){if(t.uncertainTimer!==null){cancelTimeout(t.uncertainTimer);t.uncertainTimer=null;}}
  function armDeadline(t) {
    clearDeadline(t);if(t.phase!=='recording'||t.paused)return;
    t.deadline=timeout(()=>{t.deadline=null;tick();if(t.phase==='recording'&&!t.paused)armDeadline(t);},Math.max(0,t.maxMs-elapsed(t)));
    t.deadline?.unref?.();
  }
  function updateTarget() {
    const t=take;if(!t||!['arming','recording'].includes(t.phase))return;
    const current=snapshot.targets.find(x=>sameTarget(x,t.target));
    if(!current?.running||policy(current)!==policy(t.target)) {
      if(t.phase==='arming'){t.cancelStart=true;return;}
      void finish(current?.running?'input-policy-changed':'target-stopped',current?.changedAtMs??now(),!current||!!current.running);return;
    }
    if(t.phase==='arming')return;
    if(current.pauseKnown===false){
      if(!t.pauseUncertain){
        const wall=Math.min(now(),Math.max(t.intervals.at(-1).start,current.changedAtMs));
        if(!t.paused)t.intervals.at(-1).end=wall;
        t.paused=true;t.pauseUncertain=true;clearDeadline(t);
        t.uncertainTimer=timeout(()=>{t.uncertainTimer=null;if(t.phase==='recording'&&t.pauseUncertain)void finish('pause-unverified',now(),true);},5000);t.uncertainTimer?.unref?.();
        // The newly closed interval is half-open: its frontier and later offsets are unverified.
        if(t.readers.some(r=>r.lastOffset>=elapsed(t,wall)))void finish('pause-unverified',wall,true);
      }
      return;
    }
    if(t.pauseUncertain||t.paused!==current.paused){
      const wall=Math.min(now(),Math.max(t.intervals.at(-1).start,current.changedAtMs));
      if(!current.paused&&t.intervals.length>=128){void finish('pause-boundary-limit',wall,true);return;}
      if(current.paused){if(!t.paused)t.intervals.at(-1).end=wall;}
      else t.intervals.push({start:wall,end:null,activeStart:elapsed(t,wall),index:t.intervals.length});
      t.paused=current.paused;t.pauseUncertain=false;clearUncertainty(t);
      if(!t.paused)for(const r of t.readers)r.resumeAfter=current.sources.find(s=>sourceKey(s)===sourceKey(r.source))?.lastSequence??r.lastRead;
      armDeadline(t);
    }
    if(current.sources.length!==t.readers.length||t.readers.some(r=>!current.sources.some(s=>sourceKey(s)===sourceKey(r.source)))){void finish('source-retired',now(),true);return;}
    for(const r of t.readers){
      const s=current.sources.find(s=>sourceKey(s)===sourceKey(r.source));
      if(r.handle&&s.clockMapping&&Math.abs(s.clockMapping.offsetMs-r.offsetMs)>r.uncertaintyMs+s.clockMapping.uncertaintyMs+.001){void finish('clock-discontinuity',now(),true);return;}
      if(!r.handle&&s?.eligible&&s.clockMapping)arm(t,r,s);
    }
  }
  function event(t,r,ms,data,clocks=nullClocks(),sourceSequence=null,uncertaintyMs=null,origin='boundary') {
    const ok=t.writer.enqueue({trackId:r.track.trackId,trackSequence:++r.sequence,offsetMs:ms,sourceSequence,clocks,uncertaintyMs,origin,data},++t.ordinal);
    if(ok)r.lastOffset=ms;
    if(!ok)void finish(t.writer.status.terminal?.reason??'capture-overflow',now(),true);
    return ok;
  }
  function arm(t,r,source) {
    if(r.handle||t.phase!=='recording')return;
    try{r.handle=raw.observe(source);r.source=source;r.lastRead=r.handle.startAfterSequence;r.resumeAfter=r.lastRead;r.offsetMs=source.clockMapping.offsetMs;r.uncertaintyMs=source.clockMapping.uncertaintyMs;r.work=pump(t,r);}
    catch{void finish('source-retired',now(),true);}
  }
  async function pump(t,r) {
    try{
      while(r.handle){
        if(t.phase==='saving'&&r.lastRead>=r.through)break;
        const e=await r.handle.read();if(!e)break;
        if(e.kind==='terminal'){
          if(!r.controlClose&&!e.drainComplete){t.partialReason??=e.reason??'source-retired';void finish(t.partialReason,now(),true);}
          break;
        }
        if(t.phase==='saving'&&e.sequence>r.through)break;
        r.lastRead=e.kind==='gap'?e.throughSequence:e.sequence;
        if(e.kind==='gap'){
          const wall=e.captureTimeMs===null?null:e.captureTimeMs+r.offsetMs,loss=wall===null?null:offset(t,wall);
          if(wall!==null&&!loss||wall===null&&t.paused)continue;
          t.lossAt=loss?.ms??null;t.unknownFrontier=wall===null;
          void finish('input-gap',wall??now(),true);break;
        }
        if(e.kind!=='publication'){void finish('invalid-input',now(),true);break;}
        if(e.sequence<=r.resumeAfter)continue;
        const mappedWall=e.captureTimeMs+r.offsetMs,mapped=offset(t,mappedWall);
        if(!mapped||mapped.ms<0||mapped.ms>=t.maxMs||t.endWall!==null&&mapped.ms>=t.duration)continue;
        const span=t.intervals[mapped.interval];
        if(mappedWall-r.uncertaintyMs<span.start||span.end!==null&&mappedWall+r.uncertaintyMs>=span.end)continue;
        if(e.captureTimeMs+r.offsetMs>now()+r.uncertaintyMs+50){void finish('clock-discontinuity',now(),true);break;}
        if(r.lastInterval!==mapped.interval){
          r.lastInterval=mapped.interval;
          if(!event(t,r,mapped.ms,{type:'clock-segment',mapping:{segment:++r.segment,sourceOriginMs:e.captureTimeMs,offsetOriginMs:mapped.ms,scale:1,uncertaintyMs:r.uncertaintyMs}}))break;
        }
        if(!event(t,r,mapped.ms,{type:'publication',sample:{sequence:e.sequence,captureTimeMs:e.captureTimeMs,publishTimeMs:e.publishTimeMs,frame:e.frame}},
          {captureMs:e.captureTimeMs,publishMs:e.publishTimeMs,arrivalMs:null},e.sequence,r.uncertaintyMs,'physical'))break;
      }
    }catch{if(!r.controlClose)void finish('source-read-failed',now(),true);}
    finally{r.handle?.close();}
  }
  function tick() {
    refresh();updateTarget();const t=take;if(!t||t.phase!=='recording')return;
    const active=elapsed(t);
    if(active>=t.maxMs){void finish('maximum',now());return;}
    const watermark=active-t.latenessMs;
    if(watermark<0||t.checkpoint||watermark<t.lastCheckpoint+250)return;
    t.lastCheckpoint=watermark;
    t.checkpoint=t.writer.checkpoint(watermark).catch(()=>{void finish('storage-write-failed',now(),true);}).finally(()=>{t.checkpoint=null;});
  }
  async function start({commandId,headerId,targetEpoch}) {
    if(typeof commandId!=='string'||commandId.length>80||!commandId)throw new Error('Invalid capture command');
    if(commands.has(commandId))return commands.get(commandId);
    if(busy())throw new Error('A take is already recording or saving');
    refresh();const target=snapshot.targets.find(t=>t.headerId===headerId&&t.targetEpoch===targetEpoch),reason=unavailable(target);
    if(reason)throw new Error(reason);
    const maxMs=clipLimit(settings().maxDurationSeconds??120)*1000;
    const lease=activity.reserveCapture(),t={id:randomUUID(),target:structuredClone(target),phase:'arming',paused:false,pauseUncertain:false,startWall:null,endWall:null,maxMs,lease,
      intervals:[],readers:[],ordinal:0,latenessMs:500,deadline:null,uncertainTimer:null,checkpoint:null,lastCheckpoint:0,partialReason:null,cleanupBlocked:false,cancelStart:false};
    take=t;error='';
    const work=(async()=>{
      try{
        t.readers=target.sources.map((s,i)=>({source:s,track:descriptor(s,i),handle:null,work:null,sequence:0,segment:0,lastInterval:-1,lastRead:0,through:Infinity,controlClose:false}));
        t.writer=await makeWriter(workspace,{id:t.id,tracks:t.readers.map(r=>r.track),maxDurationSeconds:maxMs/1000,latenessMs:t.latenessMs});
        refresh();const current=snapshot.targets.find(x=>sameTarget(x,t.target));
        if(t.cancelStart||closed||signal?.aborted||unavailable(current,true)||current.sources.some(s=>!t.readers.some(r=>sourceKey(s)===sourceKey(r.source))))throw new Error('Capture target changed while arming');
        t.startWall=now();t.intervals=[{start:t.startWall,end:null,activeStart:0,index:0}];t.phase='recording';
        for(const r of t.readers){const s=current.sources.find(s=>sourceKey(s)===sourceKey(r.source));if(s?.eligible&&s.clockMapping)arm(t,r,s);}
        armDeadline(t);return status();
      }catch(e){
        if(t.writer)await t.writer.abandon().catch(()=>{});
        if(t.writer?.status.cleanupVerified||e.cleanupVerified===true)t.lease.release();else t.cleanupBlocked=true;
        t.phase='error';error=e.message;throw e;
      }
    })();
    t.startWork=work;commands.set(commandId,work);while(commands.size>8)commands.delete(commands.keys().next().value);
    return work;
  }
  function finish(reason='user',wall=now(),partial=false) {
    const t=take;if(!t)return Promise.resolve(status());
    if(t.phase==='arming'){t.cancelStart=true;return t.startWork.catch(()=>{}).then(()=>finish(reason,wall,partial));}
    if(t.finishWork)return t.finishWork;
    if(t.phase!=='recording')return Promise.resolve(status());
    t.phase='saving';t.endWall=Math.max(t.startWall,Math.min(now(),wall));t.duration=Math.max(.001,elapsed(t,t.endWall));t.partialReason??=t.pauseUncertain?'pause-unverified':partial?reason:`${reason}-prefix`;clearDeadline(t);clearUncertainty(t);
    if(t.pauseUncertain)t.lossAt=Math.min(t.lossAt??Infinity,elapsed(t,t.endWall));
    refresh();const current=snapshot.targets.find(x=>sameTarget(x,t.target));
    for(const r of t.readers){r.through=current?.sources.find(s=>sourceKey(s)===sourceKey(r.source))?.lastSequence??r.lastRead;if(r.lastRead>=r.through){r.controlClose=true;r.handle?.close();}}
    t.finishWork=(async()=>{
      let drainTimer;try{
        await Promise.race([Promise.all(t.readers.map(r=>r.work)),new Promise(resolve=>{drainTimer=timeout(()=>{t.partialReason??='drain-incomplete';resolve();},1000);})]);
        cancelTimeout(drainTimer);for(const r of t.readers){r.controlClose=true;r.handle?.close();}
        await Promise.all(t.readers.map(r=>r.work));await t.checkpoint;
        if(t.partialReason)t.writer.sealPartial(t.partialReason,t.unknownFrontier?null:t.lossAt??t.duration);
        const saved=await t.writer.finish(t.duration,reason);
        latestSavedId=saved.id;latestSavedPartialReason=t.writer.status.terminal?.reason??null;saveSerial++;t.phase='saved';
      }catch(e){t.phase='error';error=e.message;}
      finally{
        cancelTimeout(drainTimer);for(const r of t.readers){r.controlClose=true;r.handle?.close();}
        if(t.writer.status.cleanupVerified)t.lease.release();else{t.cleanupBlocked=true;error||='Writer cleanup is unverified; this workspace remains busy.';}
      }
      return status();
    })();return t.finishWork;
  }
  function close(){
    if(closeWork)return closeWork;closed=true;unsubscribe();cancelInterval(timer);signal?.removeEventListener('abort',onAbort);
    const done=finish('owner-retired',now(),true);
    closeWork=(async()=>{let deadline;try{await Promise.race([done,new Promise(resolve=>{deadline=timeout(resolve,5000);})]);}finally{cancelTimeout(deadline);}})();
    return closeWork;
  }
  const onAbort=()=>{void close();};
  if(supported&&!signal?.aborted)unsubscribe=targets.subscribe(value=>{snapshot=value;updateTarget();});
  timer=interval(tick,25);timer?.unref?.();signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)void close();
  return {status,start,finish,close,get busy(){return busy();},get activeId(){return busy()?take.id:null;}};
}
