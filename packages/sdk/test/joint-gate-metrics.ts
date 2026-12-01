/** Capture-stage gate audit, independent of subsequent SDK coordinate filtering. */
import type { HandsMessage } from '../src/protocol.ts';
import type { PoseFrame } from './stability.ts';
export function jointGateMetrics(input:HandsMessage[],capture:PoseFrame[]) {
  let handFrames=0,jointFrames=0,eligibleJointFrames=0,available=0,gated=0,gatedEligible=0,observed=0,exactObserved=0,unclassified=0;
  const unavailable: {frame:number;sequence:number;handId:number;reason:string}[]=[];
  const events:{frame:number;sequence:number;captureTimeMs:number;handId:number;handedness:number;joint:number;reason:string;
    eligible:boolean;available:boolean;heldFrom:{readonly sequence:number;readonly capturePageMs:number}|null;ageMs:number|null;displacementM:number|null}[]=[];
  input.forEach((f,i)=>f.hands.forEach(h=>{
    const e=capture[i]?.gate?.[h.id];if(!e) return;
    handFrames++;jointFrames+=21;available+=Number(e.available);
    if(!e.available) unavailable.push({frame:i,sequence:f.seq,handId:h.id,reason:e.reason??'unknown'});
    h.keypoints.forEach((p,j)=>{
      const eligible=h.scores[j]>0 && Number.isFinite(h.scores[j]) && p.every(Number.isFinite);
      if(eligible) eligibleJointFrames++;
      if(e.accepted[j]===undefined) {unclassified++;return;}
      if(e.accepted[j]) {observed++;exactObserved+=Number(e.exactObserved[j]===true);return;}
      gated++;if(eligible) gatedEligible++;
      events.push({frame:i,sequence:f.seq,captureTimeMs:f.captureTimeMs,handId:h.id,handedness:h.handedness,joint:j,reason:e.reasons[j],eligible,available:e.available,
        heldFrom:e.heldFrom[j]??null,ageMs:e.observationAgeMs[j]??null,displacementM:e.residualM[j]??null});
    });
  }));
  return {handFrames,jointFrames,eligibleJointFrames,availableHandFrames:available,unavailableHandFrames:handFrames-available,
    gatedJointFrames:gated,gatedEligibleJointFrames:gatedEligible,gatedFraction:jointFrames?gated/jointFrames:null,
    gatedEligibleFraction:eligibleJointFrames?gatedEligible/eligibleJointFrames:null,observedJointFrames:observed,exactObservedJointFrames:exactObserved,
    exactnessFailures:observed-exactObserved,unclassifiedJointFrames:unclassified,events,unavailable};
}
