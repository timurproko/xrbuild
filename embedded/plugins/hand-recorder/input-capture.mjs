import { randomUUID } from 'node:crypto';
import { createCaptureWriter } from './capture-writer.mjs';
import { INPUT_LIMITS } from './input-format.mjs';
import { clipLimit } from './format.mjs';

const sameTarget = (a,b) => a && b && a.targetId===b.targetId && a.targetEpoch===b.targetEpoch && a.sessionId===b.sessionId && a.headerId===b.headerId;
const policy = t => JSON.stringify([...t.enabledKinds].sort());
const nullClocks = () => ({captureMs:null,publishMs:null,arrivalMs:null});
// A take is named after the app it was recorded in, as its photos are. The writer refuses a name over 100 characters or
// with control characters, which would lose the take, so the app's name is made to fit. Without an app (a standalone
// Hands session) it is undefined, so the writer keeps its Untitled take.
const appTakeName = target => typeof target.appName==='string' && target.appName.replace(/[\x00-\x1f]/g,' ').trim().slice(0,100).trim() || undefined;
// Metadata belongs inside [0, frontier), including a take saved while paused at that frontier.
const before = ms => { if(!(ms>0))return null;const v=new DataView(new ArrayBuffer(8));v.setFloat64(0,ms);v.setBigUint64(0,v.getBigUint64(0)-1n);return v.getFloat64(0); };

/** Optional, passive until start(). The injected seams are local synthetic-test dependencies, never HTTP options. */
export function createInputCapture({workspace,capabilities={},settings=()=>({}),signal},{adapters,capabilityReason,unsupportedReason,deferredKinds=[]},deps={}) {
  const now=deps.now??(()=>performance.now()),interval=deps.setInterval??setInterval,cancelInterval=deps.clearInterval??clearInterval;
  const timeout=deps.setTimeout??setTimeout,cancelTimeout=deps.clearTimeout??clearTimeout,makeWriter=deps.createWriter??createCaptureWriter;
  const targets=capabilities.inputCaptureTargetsV1,activity=capabilities.inputActivityV1,log=capabilities.panelActivityV1?.version===1?capabilities.panelActivityV1:null;
  const registry=new Map(adapters.map(adapter=>[adapter.kind,adapter]));
  if(!registry.size||registry.size!==adapters.length)throw new Error('Invalid capture adapter registry');
  const supported=targets?.version===1&&activity?.version===1&&adapters.some(a=>a.supported);
  // A take may be limited to one group of kinds (Hands alone), so a run that also enables Mouse still offers a Hands-only take.
  const groupOf=kind=>registry.get(kind)?.group??kind;
  const view=(t,only)=>!t||!only?t:{...t,enabledKinds:t.enabledKinds.filter(k=>groupOf(k)===only)};
  const currentOf=t=>view(snapshot.targets.find(x=>sameTarget(x,t.target)),t.only);
  const selected=t=>adapters.filter(a=>t.enabledKinds.includes(a.kind));
  const sources=t=>selected(t).flatMap(adapter=>adapter.sources(t).map(source=>({adapter,source})));
  const match=(reader,entry)=>reader.adapter===entry.adapter&&reader.adapter.sourceKey(reader.source)===entry.adapter.sourceKey(entry.source);
  let take=null,closed=false,unsubscribe=()=>{},latestSavedId=null,latestSavedPartialReason=null,saveSerial=0,error='',snapshot={targets:[]},timer,closeWork=null;
  const commands=new Map();
  const normalize=value=>({...value,targets:value.targets.map(t=>adapters.reduce((target,a)=>a.targetState?.(target)??target,t))});
  const refresh=()=>{if(supported&&!signal?.aborted)try{snapshot=normalize(targets.snapshot());}catch{}return snapshot;};
  const frontiers=t=>Object.fromEntries(sources(t).flatMap(({adapter,source})=>{const f=adapter.frontier?.(source);return f?[[adapter.sourceKey(source),f.exclusive]]:[];}));
  const invalidate=t=>{for(const r of t.readers)r.adapter.invalidate?.(r.state);};
  const elapsed=(t,wall=now())=>Math.min(t.maxMs,t.intervals.reduce((sum,i)=>sum+Math.max(0,Math.min(wall,i.end??wall)-i.start),0));
  const offset=(t,wall)=>{const i=t.intervals.find(i=>wall>=i.start&&(i.end===null||wall<i.end));return i?{ms:i.activeStart+wall-i.start,interval:i.index}:null;};
  const busy=()=>!!take&&(['arming','recording','saving'].includes(take.phase)||take.cleanupBlocked);
  function unavailable(t,ignoreActivity=false) {
    if(!supported)return capabilityReason;
    if(closed||signal?.aborted)return 'Recorder is closed.';
    if(!t?.running)return 'Start this target before recording.';
    if(!Array.isArray(t.enabledKinds)||!t.enabledKinds.length)return 'Enabled input policy is unavailable.';
    if(t.enabledKinds.some(k=>!registry.has(k)&&!deferredKinds.includes(k))||!selected(t).length)return unsupportedReason;
    if(selected(t).some(a=>!a.supported))return capabilityReason;
    if(t.pauseKnown===false)return 'The target Pause application is unverified.';
    if(t.paused)return 'Resume this target before recording.';
    for(const adapter of selected(t)){const reason=adapter.unavailable(t);if(reason)return reason;}
    if(sources(t).length>INPUT_LIMITS.tracks)return 'No supported bounded input source set is available.';
    if(!ignoreActivity&&activity.available?.()===false)return 'Recording or playback already owns this workspace, or its activity lock requires explicit recovery.';
    return '';
  }
  function status() {
    refresh();const active=busy(),t=take;
    return {phase:t?.phase??'idle',busy:active,error,latestSavedId,latestSavedPartialReason,saveSerial,
      targets:snapshot.targets.map(target=>({...(target.platform?{platform:target.platform}:{}),targetId:target.targetId,targetEpoch:target.targetEpoch,headerId:target.headerId,eligible:!active&&!unavailable(target),reason:active?'Another take is recording or saving.':unavailable(target),
        groups:Object.fromEntries([...new Set(target.enabledKinds.map(groupOf))].map(g=>[g,active?'Another take is recording or saving.':unavailable(view(target,g))]))})),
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
    const current=currentOf(t);
    if(!current?.running||policy(current)!==policy(t.target)) {
      if(t.phase==='arming'){t.cancelStart=true;return;}
      void finish(current?.running?'input-policy-changed':'target-stopped',current?.changedAtMs??now(),!current||!!current.running);return;
    }
    if(t.phase==='arming')return;
    if(current.pauseKnown===false){
      if(!t.pauseUncertain){
        const wall=Math.min(now(),Math.max(t.intervals.at(-1).start,current.changedAtMs));
        if(!t.paused){t.intervals.at(-1).end=wall;t.intervals.at(-1).ends=frontiers(current);}
        invalidate(t);t.paused=true;t.pauseUncertain=true;clearDeadline(t);
        t.uncertainTimer=timeout(()=>{t.uncertainTimer=null;if(t.phase==='recording'&&t.pauseUncertain)void finish('pause-unverified',now(),true);},5000);t.uncertainTimer?.unref?.();
        // The newly closed interval is half-open: its frontier and later offsets are unverified.
        if(t.readers.some(r=>r.lastOffset>=elapsed(t,wall)))void finish('pause-unverified',wall,true);
        else if(t.phase==='recording')boundary(t,current,elapsed(t,wall));
      }
      return;
    }
    if(t.pauseUncertain||t.paused!==current.paused){
      const wall=Math.min(now(),Math.max(t.intervals.at(-1).start,current.changedAtMs));
      if(!current.paused&&t.intervals.length>=128){void finish('pause-boundary-limit',wall,true);return;}
      if(current.paused){if(!t.paused){t.intervals.at(-1).end=wall;t.intervals.at(-1).ends=frontiers(current);boundary(t,current,elapsed(t,wall));}invalidate(t);}
      else {invalidate(t);t.intervals.push({start:Math.max(wall,current.resumeNotBeforeMs??wall),end:null,activeStart:elapsed(t,wall),index:t.intervals.length,starts:frontiers(current)});}
      t.paused=current.paused;t.pauseUncertain=false;clearUncertainty(t);
      if(!t.paused)for(const r of t.readers)r.resumeAfter=sources(current).find(s=>match(r,s))?.source.lastSequence??r.lastRead;
      armDeadline(t);
    }
    const currentSources=sources(current);
    if(currentSources.length!==t.readers.length||t.readers.some(r=>!currentSources.some(s=>match(r,s)))){void finish('source-retired',now(),true);return;}
    for(const r of t.readers){
      const s=currentSources.find(s=>match(r,s)).source;
      if(r.handle&&s.clockMapping&&Math.abs(s.clockMapping.offsetMs-r.offsetMs)>r.uncertaintyMs+s.clockMapping.uncertaintyMs+.001){void finish('clock-discontinuity',now(),true);return;}
      if(!r.handle&&r.adapter.eligible(s))arm(t,r,s);
    }
  }
  function event(t,r,ms,data,clocks=nullClocks(),sourceSequence=null,uncertaintyMs=null,origin='boundary') {
    const ok=t.writer.enqueue({trackId:r.track.trackId,trackSequence:++r.sequence,offsetMs:ms,sourceSequence,clocks,uncertaintyMs,origin,data},++t.ordinal);
    if(ok)r.lastOffset=ms;
    if(!ok)void finish(t.writer.status.terminal?.reason??'capture-overflow',now(),true);
    return ok;
  }
  // Source callbacks may precede the async read pump: drain all pre-frontier publications first.
  // Only metadata is queued here; payload queues and durability remain owned by the bounded writer.
  function flushBoundaries(t,r) {
    while(r.boundaries?.length&&r.lastRead>=r.boundaries[0].through){
      const b=r.boundaries.shift();
      if(!event(t,r,b.at,r.adapter.discontinuity(b.reason)))return;
      r.discontinuous=true;r.adapter.invalidate?.(r.state);
      if(r.adapter.checkpoint&&!event(t,r,b.at,r.adapter.checkpoint(r.state)))return;
    }
  }
  function discontinuity(t,r,frontier,through,reason='capture-interval-excluded',interval=t.intervals.at(-1).index,until=frontier) {
    if(!r.adapter.discontinuity)return;
    const pending=r.boundaries??[],overlaps=b=>b.interval===interval&&frontier<=b.until&&b.cut<=until;
    // A queued publication can extend a pending Pause exclusion backwards even after a prior
    // publication re-armed local state. Merge before applying the already-disarmed shortcut.
    if(!pending.some(overlaps)&&(r.discontinuous||r.lastInputOffset===undefined)&&through<=r.lastRead)return;
    const at=before(frontier);if(at===null||r.lastOffset>at){t.lossAt=frontier;void finish('pause-unverified',now(),true);return;}
    const next={at,cut:frontier,until:Math.max(frontier,until),through,reason,interval};
    let merged;
    do{merged=false;for(let i=pending.length-1;i>=0;i--){const b=pending[i];
      if(b.interval!==next.interval||b.cut>next.until||next.cut>b.until)continue;
      if(b.cut<next.cut)next.reason=b.reason;
      next.at=Math.min(next.at,b.at);next.cut=Math.min(next.cut,b.cut);next.until=Math.max(next.until,b.until);next.through=Math.max(next.through,b.through);
      pending.splice(i,1);merged=true;
    }}while(merged);
    if(pending.length>=128){void finish('pause-boundary-limit',now(),true);return;}
    // Offset order is independent of notification/read order. A merged interval must drain its
    // entire source fence; no later pre-frontier publication may re-enter that cancelled interval.
    pending.push(next);pending.sort((a,b)=>a.at-b.at||a.through-b.through);r.boundaries=pending;
    r.discontinuous=true;flushBoundaries(t,r);
  }
  function boundary(t,current,frontier) {
    for(const r of t.readers){const entry=sources(current).find(s=>match(r,s));if(entry)discontinuity(t,r,frontier,(r.adapter.frontier?.(entry.source)?.exclusive??entry.source.lastSequence+1)-1);}
  }
  function exclude(t,r,e) {
    r.adapter.invalidate?.(r.state);
    const mapped=offset(t,e.sourceTimeMs+r.offsetMs);
    const frontier=Math.min(mapped?.ms??elapsed(t),elapsed(t),t.duration??t.maxMs);
    discontinuity(t,r,frontier,e.sequence,'capture-interval-excluded',mapped?.interval??t.intervals.at(-1).index,frontier+r.uncertaintyMs+(e.uncertaintyMs??0));
  }
  function arm(t,r,source) {
    if(r.handle||t.phase!=='recording')return;
    try{r.handle=r.adapter.observe(source);r.source=source;r.lastRead=r.handle.startAfterSequence;r.resumeAfter=r.lastRead;r.offsetMs=source.clockMapping.offsetMs;r.uncertaintyMs=source.clockMapping.uncertaintyMs;r.state=r.adapter.createState?.(source);r.work=pump(t,r);}
    catch{void finish('source-retired',now(),true);}
  }
  async function pump(t,r) {
    try{
      while(r.handle){
        flushBoundaries(t,r);
        if(t.phase==='saving'&&r.lastRead>=r.through)break;
        const e=r.adapter.record(await r.handle.read());if(!e)break;
        if(e.kind==='terminal'){
          if(!r.controlClose&&!e.drainComplete){if(e.firstMissingSequence!==undefined&&e.firstMissingSequence!==null)t.unknownFrontier=true;t.partialReason??=e.reason??'source-retired';void finish(t.partialReason,now(),true);}
          break;
        }
        if(t.phase==='saving'&&e.sequence>r.through)break;
        r.lastRead=e.kind==='gap'?e.throughSequence:e.sequence;
        if(e.kind==='skip')continue;
        if(e.kind==='gap'){
          const wall=e.sourceTimeMs===null?null:e.sourceTimeMs+r.offsetMs,loss=wall===null?null:offset(t,wall);
          if(wall!==null&&(!loss||t.nativeDrain&&loss.ms>=t.duration)||wall===null&&t.paused&&!t.nativeDrain)continue;
          t.lossAt=loss?.ms??null;t.unknownFrontier=wall===null;
          void finish('input-gap',wall??now(),true);break;
        }
        if(e.kind!=='publication'){void finish('invalid-input',now(),true);break;}
        if(e.sequence<=r.resumeAfter){exclude(t,r,e);continue;}
        const mappedWall=e.sourceTimeMs+r.offsetMs,mapped=offset(t,mappedWall),uncertainty=r.uncertaintyMs+(e.uncertaintyMs??0);
        if(!mapped||mapped.ms<0||mapped.ms>=t.maxMs||t.endWall!==null&&mapped.ms>=t.duration){exclude(t,r,e);continue;}
        const span=t.intervals[mapped.interval],key=r.adapter.sourceKey(r.source);
        if(mappedWall-uncertainty<span.start||span.end!==null&&mappedWall+uncertainty>=span.end||span.ends?.[key]!==undefined&&e.sequence>=span.ends[key]||span.starts?.[key]!==undefined&&e.sequence<=span.starts[key]){exclude(t,r,e);continue;}
        if(r.boundaries?.some(b=>b.interval===mapped.interval&&e.sequence<=b.through&&mapped.ms>=b.cut)){exclude(t,r,e);continue;}
        const refusal=r.adapter.refusal?.(e);
        if(refusal){discontinuity(t,r,mapped.ms,e.sequence,refusal,mapped.interval);t.lossAt=mapped.ms;void finish(refusal,mappedWall,true);break;}
        if(e.sourceTimeMs+r.offsetMs>now()+r.uncertaintyMs+50){void finish('clock-discontinuity',now(),true);break;}
        if(r.lastInterval!==mapped.interval){
          r.lastInterval=mapped.interval;
          if(!event(t,r,mapped.ms,{type:'clock-segment',mapping:{segment:++r.segment,sourceOriginMs:e.sourceTimeMs,offsetOriginMs:mapped.ms,scale:1,uncertaintyMs:uncertainty}}))break;
          if(r.adapter.checkpoint&&!event(t,r,mapped.ms,r.adapter.checkpoint(r.state)))break;
        }
        if(!event(t,r,mapped.ms,e.data,e.clocks,e.sourceSequence,uncertainty,e.origin))break;
        r.lastInputOffset=mapped.ms;r.discontinuous=false;r.adapter.admitted?.(r.state,e);
        if(r.adapter.checkpoint&&(r.lastStateCheckpoint===undefined||mapped.ms>=r.lastStateCheckpoint+250)){
          if(!event(t,r,mapped.ms,r.adapter.checkpoint(r.state)))break;r.lastStateCheckpoint=mapped.ms;
        }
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
  async function start({commandId,headerId,targetEpoch,only}) {
    if(typeof commandId!=='string'||commandId.length>80||!commandId)throw new Error('Invalid capture command');
    if(commands.has(commandId))return commands.get(commandId);
    if(busy())throw new Error('A take is already recording or saving');
    if(only!==undefined&&(typeof only!=='string'||!adapters.some(a=>(a.group??a.kind)===only)))throw new Error('Invalid capture selection');
    refresh();const target=view(snapshot.targets.find(t=>t.headerId===headerId&&t.targetEpoch===targetEpoch),only),reason=unavailable(target);
    if(reason)throw new Error(reason);
    const maxMs=clipLimit(settings().maxDurationSeconds??120)*1000;
    const lease=activity.reserveCapture(),t={id:randomUUID(),target:structuredClone(target),only:only??null,phase:'arming',paused:false,pauseUncertain:false,startWall:null,endWall:null,maxMs,lease,
      intervals:[],readers:[],ordinal:0,latenessMs:500,deadline:null,uncertainTimer:null,checkpoint:null,lastCheckpoint:0,partialReason:null,cleanupBlocked:false,cancelStart:false};
    take=t;error='';
    const work=(async()=>{
      try{
        t.readers=sources(target).map(({adapter,source},i)=>({adapter,source,track:adapter.descriptor(source,i),handle:null,work:null,sequence:0,segment:0,lastInterval:-1,lastRead:0,through:Infinity,controlClose:false}));
        t.writer=await makeWriter(workspace,{id:t.id,platform:t.target.platform,tracks:t.readers.map(r=>r.track),maxDurationSeconds:maxMs/1000,latenessMs:t.latenessMs});
        refresh();const current=currentOf(t);
        if(t.cancelStart||closed||signal?.aborted||unavailable(current,true)||sources(current).some(s=>!t.readers.some(r=>match(r,s))))throw new Error('Capture target changed while arming');
        t.startWall=now();t.intervals=[{start:t.startWall,end:null,activeStart:0,index:0,starts:frontiers(current)}];t.phase='recording';
        for(const r of t.readers){const s=sources(current).find(s=>match(r,s))?.source;if(s&&r.adapter.eligible(s))arm(t,r,s);}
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
    if(t.finishWork){if(partial&&t.phase==='saving')t.partialReason??=reason;return t.finishWork;}
    if(t.phase!=='recording')return Promise.resolve(status());
    t.phase='saving';t.endWall=Math.max(t.startWall,Math.min(now(),wall));t.duration=Math.max(.001,elapsed(t,t.endWall));
    if(t.pauseUncertain||partial)t.partialReason??=t.pauseUncertain?'pause-unverified':reason;
    clearDeadline(t);clearUncertainty(t);
    if(t.pauseUncertain)t.lossAt=Math.min(t.lossAt??Infinity,elapsed(t,t.endWall));
    refresh();const current=currentOf(t);
    const requestFrontier=t.nativeDrain=!t.partialReason&&current?.running&&current.kind==='hands'&&['user','maximum'].includes(reason)&&t.readers.every(r=>typeof r.handle?.frontier==='function');
    const observed=t.readers.map(r=>(current?sources(current).find(s=>match(r,s))?.source.lastSequence:null)??r.lastRead);
    for(const [i,r] of t.readers.entries())r.through=requestFrontier?Infinity:observed[i];
    const closeReader=r=>{r.controlClose=true;r.handle?.close();};
    const drain=async()=>{
      let verified=requestFrontier;
      if(requestFrontier)await Promise.all(t.readers.map(async(r,i)=>{
        const through=await r.handle.frontier().catch(()=>null);
        if(Number.isSafeInteger(through)&&through>=observed[i]&&through>=r.lastRead)r.through=through;
        else{verified=false;r.through=Math.max(observed[i],r.lastRead);}
        if(r.lastRead>=r.through)closeReader(r);
      }));
      else for(const r of t.readers)if(r.lastRead>=r.through)closeReader(r);
      await Promise.all(t.readers.map(r=>r.work));
      if(t.readers.some(r=>r.lastRead<r.through))t.partialReason??='drain-incomplete';
      if(!verified)t.partialReason??=`${reason}-prefix`;
    };
    t.finishWork=(async()=>{
      let drainTimer;try{
        await Promise.race([drain(),new Promise(resolve=>{drainTimer=timeout(()=>{t.partialReason??='drain-incomplete';resolve();},1000);})]);
        cancelTimeout(drainTimer);for(const r of t.readers)closeReader(r);
        await Promise.all(t.readers.map(r=>r.work));await t.checkpoint;
        for(const r of t.readers)flushBoundaries(t,r);
        if(t.partialReason)t.writer.sealPartial(t.partialReason,t.unknownFrontier?null:t.lossAt??t.duration);
        const saved=await t.writer.finish(t.duration,reason,appTakeName(t.target));
        latestSavedId=saved.id;latestSavedPartialReason=t.writer.status.terminal?.reason??null;saveSerial++;t.phase='saved';
      }catch(e){t.phase='error';error=e.message;}
      finally{
        cancelTimeout(drainTimer);for(const r of t.readers){r.controlClose=true;r.handle?.close();}
        if(t.writer.status.cleanupVerified)t.lease.release();else{t.cleanupBlocked=true;error||='Writer cleanup is unverified; this workspace remains busy.';}
        // A take can end without the person (the headset sleeps, the time limit, the app stops): Logs says how each one ended.
        log?.append(`Recorder: take ${t.id} ended by ${reason} after ${(t.duration/1000).toFixed(1)} s (partial: ${t.partialReason??'none'})${t.phase==='error'?`; not saved: ${error}`:''}`,t.phase==='error'?'warn':'info');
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
  if(supported&&!signal?.aborted)unsubscribe=targets.subscribe(value=>{snapshot=normalize(value);updateTarget();});
  timer=interval(tick,25);timer?.unref?.();signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)void close();
  return {status,start,finish,close,get busy(){return busy();},get activeId(){return busy()?take.id:null;}};
}
