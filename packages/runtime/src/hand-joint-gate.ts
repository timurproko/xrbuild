/** Gate-only capture correction. No learned anatomy, reconstruction or temporal filtering. */
import { admitGuides, type GateState, type GuideInput } from './hand-bone-gating.ts';
import { distance, finitePoint, type Point } from './hand-refiner-math.ts';
import { correctionCaptureOutput, type CorrectionCaptureInput, type CheckedCorrectionCapture } from './hand-correction.ts';
export interface JointGateFrame extends GuideInput {
  readonly handId:number; readonly handedness:'left'|'right'|'unknown'; readonly sourceId:string; readonly epoch:string|number;
  readonly geometryRevision:string|number; readonly configurationRevision?:string|number; readonly ingressRevision?:string|number; readonly clockRevision?:string|number;
}
export const JOINT_GATE_POLICY=Object.freeze({filteringPolicy:'pre-filter',graceMs:250,maxGraceMs:400,
  isolatedThresholdM:.025,isolatedSpeedMps:.25,palmInlierM:.008,releaseSamples:3,releaseSpanMs:30});
export interface JointGateState {
  readonly context:string; readonly captureTimeMs:number; readonly sequence:number; readonly graceMs:number; readonly gate:GateState;
}
export interface JointGateEvidence {
  readonly accepted:readonly boolean[]; readonly reasons:readonly string[];
  readonly heldFrom:readonly ({readonly sequence:number;readonly capturePageMs:number}|null)[];
  readonly observationAgeMs:readonly (number|null)[];
}
export interface JointGatePose extends JointGateEvidence {
  readonly available:true; readonly joints:readonly Point[]; readonly provenance:readonly ('observed'|'held')[];
  readonly residualM:readonly (number|null)[]; readonly state:JointGateState;
}
export type JointGateResult=JointGatePose|{readonly available:false;readonly reason:string;readonly state:JointGateState|null;readonly evidence?:JointGateEvidence};
const contextOf=(raw:JointGateFrame,graceMs:number)=>JSON.stringify([raw.sourceId,raw.epoch,raw.handId,raw.handedness,raw.geometryRevision,
  raw.configurationRevision??null,raw.ingressRevision??null,raw.clockRevision??null,graceMs]);
/** Treat state as immutable; stale captures never advance it. Unsupported wrists cannot be held. */
export function gateHandStep(raw:JointGateFrame,previous:JointGateState|null=null,options:{readonly graceMs?:number}={}):JointGateResult {
  const grace=options.graceMs??JOINT_GATE_POLICY.graceMs;
  if(!Number.isFinite(grace) || grace<0 || grace>400) throw new RangeError('graceMs must be in 0..400');
  if(raw.joints.length!==21 || raw.scores.length!==21 || raw.supported && raw.supported.length!==21 || !Number.isFinite(raw.captureTimeMs) ||
    !Number.isSafeInteger(raw.sequence) || raw.sequence<0 || !Number.isSafeInteger(raw.handId) || raw.handId<0 ||
    !['left','right','unknown'].includes(raw.handedness) || !raw.sourceId) throw new Error('Invalid joint gate frame');
  const context=contextOf(raw,grace);
  if(previous?.context!==context) previous=null;
  if(previous && (raw.captureTimeMs<=previous.captureTimeMs || raw.sequence<=previous.sequence)) return {available:false,reason:'stale-capture',state:previous};
  if(previous && raw.captureTimeMs-previous.captureTimeMs>grace) previous=null;
  const admission=admitGuides(raw,previous?.gate??null,grace,true);
  if(!admission) return {available:false,reason:'unsupported-or-expired',state:null};
  const state:JointGateState={context,captureTimeMs:raw.captureTimeMs,sequence:raw.sequence,graceMs:grace,gate:admission.state};
  const {accepted,reasons,guides:joints}=admission;
  const evidence:JointGateEvidence={accepted,reasons,
    heldFrom:accepted.map((ok,j)=>ok?null:admission.state.history[j]?{sequence:admission.state.history[j]!.sequence,capturePageMs:admission.state.history[j]!.capturePageMs}:null),
    observationAgeMs:admission.state.history.map(h=>h?raw.captureTimeMs-h.capturePageMs:null)};
  if(!admission.complete) return {available:false,reason:'missing-history',state,evidence};
  return {available:true,joints,...evidence,provenance:accepted.map(ok=>ok?'observed':'held'),
    residualM:joints.map((p,j)=>finitePoint(raw.joints[j])?distance(p,raw.joints[j]):null),state};
}

/** Already-checked capture conversion; this does not schedule or activate live ingress. */
export function jointGateCaptureFrame(input:CorrectionCaptureInput,index:number):JointGateFrame {
  const hand=input.hands[index];if(!hand) throw new RangeError('Missing capture hand');
  return {joints:hand.keypoints,scores:hand.observations.map(o=>o.score),supported:hand.observations.map(o=>o.supported),
    captureTimeMs:input.capturePageMs,sequence:input.token.sequence,handId:hand.id,handedness:hand.handedness===0?'left':hand.handedness===1?'right':'unknown',
    sourceId:input.token.provider,epoch:input.token.epoch,geometryRevision:input.token.geometryGeneration,
    configurationRevision:input.token.configurationGeneration,ingressRevision:input.token.ingressGeneration};
}
/** An unavailable or mismatched hand cannot be omitted, substituted or supplied with invented references. */
export function jointGateCaptureOutput(input:CorrectionCaptureInput,results:readonly JointGateResult[]):CheckedCorrectionCapture {
  if(results.length!==input.hands.length) throw new Error('Incomplete joint gate capture');
  const hands=results.map((r,i)=>{
    const frame=jointGateCaptureFrame(input,i);
    if(!r.available || r.state.context!==contextOf(frame,r.state.graceMs) || r.state.sequence!==input.token.sequence || r.state.captureTimeMs!==input.capturePageMs)
      throw new Error('Unavailable or mismatched joint gate capture');
    return {id:input.hands[i].id,handedness:input.hands[i].handedness,keypoints:r.joints,
      provenance:r.provenance.map((p,j)=>({kind:p==='held'?'held':'unchanged',reason:r.reasons[j],residualM:r.residualM[j],
        ...(p==='held'?{heldFrom:r.heldFrom[j]}:{})}))};
  });
  return correctionCaptureOutput(input,{version:1,token:input.token,hands});
}
