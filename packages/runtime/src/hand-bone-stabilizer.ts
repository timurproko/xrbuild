/** Opt-in capture mathematics only. No live ingress, plugin activation or display prediction. */
import { HAND_PARENTS, HAND_SEGMENTS } from './hand-calibration.ts';
import { learnBoneLengths, type LengthLearning, type LengthEvent } from './hand-bone-lengths.ts';
import { admitGuides, type GateState, type GuideInput } from './hand-bone-gating.ts';
import { add, mul, distance, finitePoint, type Point } from './hand-refiner-math.ts';
import { correctionCaptureOutput, type CorrectionCaptureInput, type CheckedCorrectionCapture } from './hand-correction.ts';
export type { Point } from './hand-refiner-math.ts';
export interface StabilizerFrame extends GuideInput {
  readonly handId:number; readonly handedness:'left'|'right'|'unknown'; readonly sourceId:string; readonly epoch:string|number;
  readonly geometryRevision:string|number; readonly configurationRevision?:string|number; readonly ingressRevision?:string|number; readonly clockRevision?:string|number;
}
export interface StabilizerOptions { readonly graceMs?:number }
export const STABILIZER_POLICY=Object.freeze({graceMs:250,maxGraceMs:400,scoreThreshold:.35,minSegmentM:.003,maxSegmentM:.12,maxRootM:.18,
  windowMs:600,windowSamples:64,sampleIntervalMs:8,seedSamples:4,seedSpanMs:50,matureSamples:8,matureSpanMs:150,
  initialMaxStepM:.002,initialFraction:.1,initialCooldownMs:100,matureMaxStepM:.001,matureFraction:.05,matureCooldownMs:1000,
  persistenceMs:250,shrinkPersistenceMs:500,isolatedThresholdM:.025,isolatedSpeedMps:.25,palmInlierM:.008,releaseSamples:3,releaseSpanMs:30,
  seedMadMinM:.002,seedMadFraction:.08,matureMadMinM:.001,matureMadFraction:.03,inlierFraction:.75,inlierWidth:3,
  bestQualityQuantile:.75,bestQualityBand:.1,reestimateDiscrepancyM:.002,reestimateDiscrepancyFraction:.08,reestimateInliers:8,
  evidenceMaxGapMs:150,evidenceFreshnessMs:75,shrinkMinSamples:12,shrinkMinQuality:.65,shrinkQualityGain:.1,continuationQualityTolerance:.05,
  releaseDirectionDeg:20,releaseLengthDeltaM:.003,releaseLengthFraction:.1,releaseMaxGapMs:50,palmMinTriangleAreaM2:1e-8,palmMinSine:.01});
export interface StabilizerState {
  readonly context:string; readonly captureTimeMs:number; readonly sequence:number; readonly graceMs:number; readonly gate:GateState|null; readonly learning:LengthLearning;
}
export interface StabilizerPose {
  readonly available:true; readonly joints:readonly Point[]; readonly provenance:readonly ('observed'|'corrected'|'held')[];
  readonly residualM:readonly (number|null)[]; readonly accepted:readonly boolean[]; readonly supported:readonly boolean[];
  readonly reasons:readonly string[]; readonly heldFrom:readonly ({readonly sequence:number;readonly capturePageMs:number}|null)[];
  readonly lengthEvents:readonly LengthEvent[]; readonly lengthReasons:readonly string[]; readonly displacementBoundsM:readonly number[];
  readonly observationAgeMs:readonly (number|null)[]; readonly state:StabilizerState;
}
export type StabilizerResult=StabilizerPose|{readonly available:false;readonly reason:string;readonly state:StabilizerState|null;readonly lengthEvents?:readonly LengthEvent[];readonly lengthReasons?:readonly string[]};
const contextOf=(raw:StabilizerFrame,graceMs:number)=>JSON.stringify([raw.sourceId,raw.epoch,raw.handId,raw.handedness,raw.geometryRevision,
  raw.configurationRevision??null,raw.ingressRevision??null,raw.clockRevision??null,graceMs]);
/** Treat returned state as immutable. Every changed object/array is newly owned; no previous-state writes. */
export function stabilizeHandStep(raw:StabilizerFrame,previous:StabilizerState|null=null,options:StabilizerOptions={}):StabilizerResult {
  const grace=options.graceMs??STABILIZER_POLICY.graceMs;
  if(!Number.isFinite(grace) || grace<0 || grace>400) throw new RangeError('graceMs must be in 0..400');
  if(raw.joints.length!==21 || raw.scores.length!==21 || raw.supported && raw.supported.length!==21 || !Number.isFinite(raw.captureTimeMs) ||
    !Number.isSafeInteger(raw.sequence) || raw.sequence<0 || !Number.isSafeInteger(raw.handId) || raw.handId<0 ||
    !['left','right','unknown'].includes(raw.handedness) || !raw.sourceId) throw new Error('Invalid stabilizer frame');
  const context=contextOf(raw,grace);
  if(previous?.context!==context) previous=null;
  if(previous && (raw.captureTimeMs<=previous.captureTimeMs || raw.sequence<=previous.sequence)) return {available:false,reason:'stale-capture',state:previous};
  if(previous && raw.captureTimeMs-previous.captureTimeMs>grace) previous=null;
  const admission=admitGuides(raw,previous?.gate??null,grace);
  if(!admission) return {available:false,reason:'unsupported-or-expired',state:null};
  const {guides,accepted}=admission;
  const dependency=accepted.slice();
  for(const j of HAND_SEGMENTS) dependency[j]=dependency[j] && dependency[HAND_PARENTS[j]] && admission.directionSupported[j];
  const lengths=HAND_SEGMENTS.map(j=>accepted[j] && accepted[HAND_PARENTS[j]] && dependency[j] && admission.palmSupported &&
    raw.scores[j]!==null && raw.scores[j]!>=.35 && raw.scores[HAND_PARENTS[j]]!==null && raw.scores[HAND_PARENTS[j]]!>=.35 ? distance(raw.joints[j],raw.joints[HAND_PARENTS[j]]):null);
  const learning=learnBoneLengths({timeMs:raw.captureTimeMs,lengths,quality:HAND_SEGMENTS.map((j,i)=>lengths[i]===null?0:Math.min(raw.scores[j]!,raw.scores[HAND_PARENTS[j]]!))},previous?.learning??null);
  const state:StabilizerState={context,captureTimeMs:raw.captureTimeMs,sequence:raw.sequence,graceMs:grace,gate:admission.state,learning:learning.state};
  if(!admission.complete || learning.state.bones.some(b=>b.length===null)) return {available:false,reason:'unlearned-segment',state,lengthEvents:learning.events,lengthReasons:learning.reasons};
  const joints=guides.map(p=>[...p] as Point), bounds=Array<number>(21).fill(0);
  HAND_SEGMENTS.forEach((j,i)=>{
    const p=HAND_PARENTS[j], ell=distance(guides[j],guides[p]), length=learning.state.bones[i].length!;
    joints[j]=add(joints[p],mul(admission.directions[j]!,length));
    bounds[j]=bounds[p]+Math.abs(length-ell);
  });
  // Mark exact equality only; floating-point displacement is still a correction.
  const residualM=joints.map((p,j)=>finitePoint(raw.joints[j])?distance(p,raw.joints[j]):null);
  return {available:true,joints,residualM,provenance:joints.map((p,j)=>!accepted[j]?'held':p.every((v,k)=>v===raw.joints[j][k])?'observed':'corrected'),
    accepted:[...accepted],supported:dependency,reasons:accepted.map((ok,j)=>!ok?admission.reasons[j]:!dependency[j]?'held-dependency':admission.reasons[j]!=='observed'?admission.reasons[j]:residualM[j]===0?'observed':'length-stabilized'),
    heldFrom:accepted.map((ok,j)=>ok?null:admission.state.history[j] ? {sequence:admission.state.history[j]!.sequence,capturePageMs:admission.state.history[j]!.capturePageMs}:null),
    observationAgeMs:admission.state.history.map(h=>h?raw.captureTimeMs-h.capturePageMs:null),lengthEvents:learning.events,lengthReasons:learning.reasons,
    displacementBoundsM:bounds,state};
}

/** Adapt an already checked capture; this never admits live frames or starts a plugin. */
export function stabilizerCaptureFrame(input:CorrectionCaptureInput,index:number):StabilizerFrame {
  const hand=input.hands[index];if(!hand) throw new RangeError('Missing capture hand');
  return {joints:hand.keypoints,scores:hand.observations.map(o=>o.score),supported:hand.observations.map(o=>o.supported),
    captureTimeMs:input.capturePageMs,sequence:input.token.sequence,handId:hand.id,handedness:hand.handedness===0?'left':hand.handedness===1?'right':'unknown',
    sourceId:input.token.provider,epoch:input.token.epoch,geometryRevision:input.token.geometryGeneration,
    configurationRevision:input.token.configurationGeneration,ingressRevision:input.token.ingressGeneration};
}
/** Complete finite capture conversion only; unavailable hands are never substituted or omitted. */
export function stabilizerCaptureOutput(input:CorrectionCaptureInput,results:readonly StabilizerResult[]):CheckedCorrectionCapture {
  if(results.length!==input.hands.length) throw new Error('Incomplete stabilizer capture');
  const hands=results.map((result,i)=>{
    const frame=stabilizerCaptureFrame(input,i);
    if(!result.available || result.state.context!==contextOf(frame,result.state.graceMs) || result.state.sequence!==input.token.sequence || result.state.captureTimeMs!==input.capturePageMs)
      throw new Error('Unavailable or mismatched stabilizer capture');
    return {id:input.hands[i].id,handedness:input.hands[i].handedness,keypoints:result.joints,provenance:result.provenance.map((p,j)=>({
      kind:p==='held'?'held':p==='observed'?'unchanged':result.supported[j]?'constrained':'inferred',reason:result.reasons[j],residualM:result.residualM[j],
      ...(p==='held'?{heldFrom:result.heldFrom[j]}:{})}))};
  });
  return correctionCaptureOutput(input,{version:1,token:input.token,hands});
}
