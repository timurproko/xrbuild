/** Stabilizer policy over shared raw scalar evidence. No corrected positions enter here. */
import { calibrationWindow, scalarEvidence, persistentEvidence, boundedLength, shrinkContinuation, shrinkBlocked, type ScalarSample, type ShrinkTarget } from './hand-calibration.ts';
export type LengthStage = 'provisional'|'seeded'|'mature';
interface PendingLengthTarget extends ShrinkTarget { readonly provisionalAuthorization:boolean }
export interface BoneLengthState {
  readonly length:number|null; readonly revision:number; readonly stage:LengthStage; readonly updatedMs:number|null;
  readonly quality:number; readonly highWater:number; readonly pending:PendingLengthTarget|null;
}
export interface LengthEvent {
  readonly bone:number; readonly timeMs:number; readonly kind:LengthStage|'reestimate'; readonly revision:number;
  readonly oldLengthM:number|null; readonly newLengthM:number; readonly targetLengthM:number;
  readonly count:number; readonly spanMs:number; readonly madM:number; readonly quality:number; readonly shrinkBaseline:number|null;
}
export interface LengthLearning { readonly bones:readonly BoneLengthState[]; readonly window:readonly ScalarSample[] }
export function learnBoneLengths(sample:ScalarSample, previous:LengthLearning|null) {
  const window=calibrationWindow(previous?.window ?? [],sample), events:LengthEvent[]=[], reasons:string[]=[];
  const bones=sample.lengths.map((measurement,i):BoneLengthState=>{
    const old=previous?.bones[i] ?? {length:null,revision:0,stage:'provisional',updatedMs:null,quality:0,highWater:0,pending:null};
    const record=(length:number,target:number,stage:LengthStage,count:number,span:number,mad:number,quality:number,pending:PendingLengthTarget|null):BoneLengthState=>{
      const revision=old.revision+(old.length!==length ? 1:0);
      events.push({bone:i,timeMs:sample.timeMs,kind:old.stage==='mature'?'reestimate':stage,revision,oldLengthM:old.length,newLengthM:length,
        targetLengthM:target,count,spanMs:span,madM:mad,quality,shrinkBaseline:pending?.baselineQuality ?? null});
      return {length,revision,stage,updatedMs:sample.timeMs,quality,highWater:stage==='mature' && quality>=.65 ? Math.max(old.highWater,target):old.highWater,pending};
    };
    if(old.length===null) {
      reasons[i]=measurement===null?'no-supported-pair':'provisional';
      return measurement===null ? old : record(measurement,measurement,'provisional',1,0,0,sample.quality[i],null);
    }
    const recovery=old.stage==='mature';
    const fresh=old.updatedMs===null ? window : window.filter(s=>s.timeMs>old.updatedMs!);
    const e=scalarEvidence(fresh,i,recovery,old.updatedMs,sample.timeMs);
    if(!persistentEvidence(e,measurement,sample.timeMs,recovery,old.updatedMs)) {reasons[i]='insufficient-persistence';return old;}
    if(old.updatedMs!==null && sample.timeMs-old.updatedMs<(recovery?1000:100)) {reasons[i]='cooldown';return old;}
    if(!recovery && old.stage==='seeded' && !e.final) {reasons[i]='awaiting-mature-window';return old;}
    let target=e.center;
    const continuation=old.pending!==null && Math.abs(e.center-old.pending.lengthM)<=e.gate && e.quality>=old.pending.evidenceQuality-.05;
    if(continuation) target=old.pending!.lengthM;
    if(recovery && !continuation && Math.abs(e.center-old.length)<Math.max(.002,old.length*.08)) {reasons[i]='discrepancy-deadband';return old;}
    const shrinking=target<old.length-1e-12;
    const continuingShrink=shrinking && shrinkContinuation(old.pending,old.length,e.center,target,e.gate,e.quality);
    const baseline=continuingShrink ? old.pending!.baselineQuality:old.quality;
    const provisionalContinuation=continuingShrink && old.pending!.provisionalAuthorization;
    const blocked=provisionalContinuation ? old.highWater>target+1e-12 || recovery && (e.inliers.length<12 || e.evidenceSpan<500 || e.quality<.65) :
      shrinkBlocked(target,old.highWater,recovery,e.inliers.length,e.evidenceSpan,e.quality,baseline);
    if(shrinking && blocked) {reasons[i]='shrink-protected';return old;}
    const length=boundedLength(target,old.length,recovery ? .05 : .1,recovery ? .001 : .002);
    const pending=Math.abs(length-target)>1e-12 ? {lengthM:target,baselineQuality:baseline,evidenceQuality:continuation?Math.max(old.pending!.evidenceQuality,e.quality):e.quality,
      provisionalAuthorization:!recovery || continuation && old.pending!.provisionalAuthorization}:null;
    reasons[i]='accepted';
    return record(length,target,e.final?'mature':'seeded',e.inliers.length,e.evidenceSpan,e.deviation,e.quality,pending);
  });
  return {state:{bones,window} satisfies LengthLearning,events,reasons};
}
