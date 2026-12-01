/** Plain offline SDK composition; not the ingress hook's sample-time length restoration. */
import { gateHandStep, JOINT_GATE_POLICY, type JointGateState } from '../../runtime/src/hand-joint-gate.ts';
import type { Variant, JointGateEvidence } from './stability.ts';
import type { Vec3 } from '../src/protocol.ts';
export interface GateVariantState { readonly hands:Readonly<Record<string,JointGateState>>; readonly captureTimeMs:number }
export function makeJointGateVariant(name:string,sdk=false):Variant<GateVariantState> {
  return {name,sdk,configuration:{...JOINT_GATE_POLICY,captureOnly:true,sdkComposition:sdk,lengthReplacement:false},correction:{
    initialState:()=>({hands:{},captureTimeMs:-Infinity}),
    step:(frame,previous)=>{
      const discontinuity=frame.captureTimeMs<=previous.captureTimeMs || frame.captureTimeMs-previous.captureTimeMs>50;
      const hands:Record<string,JointGateState>={},supported:Record<number,readonly boolean[]>={},gate:Record<number,JointGateEvidence>={};
      const corrected=frame.hands.flatMap(hand=>{
        const key=`${hand.id}:${hand.handedness}`;
        const r=gateHandStep({joints:hand.keypoints,scores:hand.scores,captureTimeMs:frame.captureTimeMs,sequence:frame.seq,handId:hand.id,
          handedness:hand.handedness===0?'left':hand.handedness===1?'right':'unknown',sourceId:'offline-recording',epoch:1,geometryRevision:1},discontinuity?null:previous.hands[key]??null);
        if(r.state) hands[key]=r.state;
        const e=r.available?r:r.evidence;
        gate[hand.id]={available:r.available,reason:r.available?null:r.reason,sequence:frame.seq,accepted:e?.accepted??[],reasons:e?.reasons??[],
          heldFrom:e?.heldFrom??[],observationAgeMs:e?.observationAgeMs??[],residualM:r.available?r.residualM:[],
          exactObserved:r.available?r.joints.map((p,j)=>r.accepted[j] && p.every((v,k)=>Object.is(v,hand.keypoints[j][k]))):[]};
        if(!r.available) return [];
        supported[hand.id]=r.accepted;
        return [{...hand,keypoints:r.joints.map(p=>[...p] as Vec3),scores:[...hand.scores]}];
      });
      return {frame:{...frame,hands:corrected},state:{hands,captureTimeMs:frame.captureTimeMs},supported,gate};
    },
  }};
}
export const variants=[makeJointGateVariant('joint gate'),makeJointGateVariant('joint gate + SDK',true)];
