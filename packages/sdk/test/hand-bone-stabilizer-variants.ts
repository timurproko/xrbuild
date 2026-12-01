/** Explicit offline seam only: no plugin activation, ingress or display-time adapter. */
import { stabilizeHandStep, STABILIZER_POLICY, type StabilizerState } from '../../runtime/src/hand-bone-stabilizer.ts';
import { HAND_SEGMENTS } from '../../runtime/src/hand-calibration.ts';
import type { Variant, StabilizerEvidence } from './stability.ts';
import type { Vec3 } from '../src/protocol.ts';
export interface BoneVariantState { readonly hands:Readonly<Record<string,StabilizerState>>; readonly sequence:number; readonly captureTimeMs:number;
  readonly rejections:readonly {handId:number;reason:string}[] }
export function makeBoneStabilizerVariant(name:string,sdk=false):Variant<BoneVariantState> {
  return {name,sdk,configuration:{...STABILIZER_POLICY,captureOnly:true,sdkComposition:sdk,targetQuantile:.5,
    palmPolicy:'provider roots unchanged; fifteen segments only',scorePolicy:'positive finite scores retained; learning threshold 0.35; unknown is unsupported'},correction:{
    initialState:()=>({hands:{},sequence:0,captureTimeMs:-Infinity,rejections:[]}),
    step:(frame,previous)=>{
      const discontinuity=frame.captureTimeMs<=previous.captureTimeMs || frame.captureTimeMs-previous.captureTimeMs>50;
      const hands:Record<string,StabilizerState>={},supported:Record<number,readonly boolean[]>={},stabilizer:Record<number,StabilizerEvidence>={};
      const rejections:{handId:number;reason:string}[]=[], sequence=previous.sequence+1;
      const corrected=frame.hands.flatMap(hand=>{
        const key=`${hand.id}:${hand.handedness}`;
        const r=stabilizeHandStep({joints:hand.keypoints,scores:hand.scores,captureTimeMs:frame.captureTimeMs,sequence,handId:hand.id,
          handedness:hand.handedness===0?'left':hand.handedness===1?'right':'unknown',sourceId:'offline-recording',epoch:1,geometryRevision:1},discontinuity?null:previous.hands[key]??null);
        if(r.state) hands[key]=r.state;
        const boneRevisions:(number|null)[]=Array(20).fill(null),activeLengthsM:(number|null)[]=Array(20).fill(null);
        r.state?.learning.bones.forEach((b,i)=>{boneRevisions[HAND_SEGMENTS[i]-1]=b.revision;activeLengthsM[HAND_SEGMENTS[i]-1]=b.length;});
        stabilizer[hand.id]={available:r.available,reason:r.available?null:r.reason,boneRevisions,activeLengthsM,
          stages:r.state?.learning.bones.map(b=>b.stage)??[],events:r.lengthEvents??[],
          provenance:r.available?r.provenance:[],accepted:r.available?r.accepted:[],dependency:r.available?r.supported:[],
          reasons:r.available?r.reasons:[],lengthReasons:r.lengthReasons??[],heldFrom:r.available?r.heldFrom:[],observationAgeMs:r.available?r.observationAgeMs:[]};
        if(!r.available) {rejections.push({handId:hand.id,reason:r.reason});return [];}
        supported[hand.id]=r.supported;
        return [{...hand,keypoints:r.joints.map(p=>[...p] as Vec3),scores:[...hand.scores]}];
      });
      return {frame:{...frame,hands:corrected},state:{hands,sequence,captureTimeMs:frame.captureTimeMs,rejections},supported,stabilizer};
    },
  }};
}
export const variants=[makeBoneStabilizerVariant('bone stabilizer'),makeBoneStabilizerVariant('bone stabilizer + SDK',true)];
