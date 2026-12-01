/** Explicit offline comparison only. Not correction-plugin activation or a display-time adapter. */
import { refineHandStep, type RawRefinerFrame, type RefinerOptions, type RefinerState, type Point } from '../../runtime/src/hand-refiner.ts';
import type { Vec3 } from '../src/protocol.ts';
import type { Variant, AnatomyEvidence } from './stability.ts';

export interface KernelResult<S> {
  readonly available: boolean;
  readonly state: S | null;
  readonly joints?: readonly Point[];
  readonly provenance?: readonly string[];
  readonly calibrationDiagnostics?: AnatomyEvidence;
}
export type RefinerKernel<S> = (frame:RawRefinerFrame,previous:S|null,options:RefinerOptions)=>KernelResult<S>;
export interface RefinerVariantState<S> { readonly hands: Readonly<Record<string,S>>; readonly captureTimeMs:number;
  readonly rejections:readonly { readonly handId:number; readonly reason:string }[] }
export const REFINER_CONFIGURATION={graceMs:250,maxIterations:60,limits:true,temporalPrior:true,articulationContinuity:true,
  noiseModel:'adaptive',noiseDefaultM:.004,noiseMinM:.004,noiseMaxM:.012,noiseSamples:31,noiseMinimumSamples:8,huberNormalizedKnee:2,
  noiseRadialMedianFactor:1.538,noiseMaxModelAccelerationM:.003,noiseMaxInnovationM:.025,
  anatomySeedSamples:4,anatomySeedSpanMs:50,anatomyFinalSamples:8,anatomyFinalSpanMs:150,anatomyScoreMin:.35,
  anatomySeedMadM:.002,anatomySeedMadRelative:.08,anatomyFinalMadM:.001,anatomyFinalMadRelative:.03,anatomyWindowMs:600,anatomyWindowSamples:64,
  anatomyRecoverySamples:8,anatomyRecoverySpanMs:250,anatomyRecoveryMaxGapMs:150,anatomyRecoveryFreshMs:75,
  anatomyRecoveryRelativeTrigger:.08,anatomyRecoveryAbsoluteTriggerM:.002,anatomyRecoveryCooldownMs:1000,anatomyInitialCooldownMs:100,
  anatomyInitialMaxStep:.5,anatomyRecoveryMaxStep:.25,anatomyRecoveryQualityBand:.1,anatomyRecoveryLengthQuantile:.75,
  anatomyShrinkSamples:12,anatomyShrinkSpanMs:500,anatomyGoodQuality:.65,anatomyShrinkQualityGain:.1,
  anatomyShrinkContinuationQualitySlack:.05,anatomyVectorRecoveryMinFraction:.75,
  anatomyDirectionOnlyHoldsRadius:true,anatomyDirectionOnlyPreservesRadialEvidence:true,
  recoveryPersistenceMs:20,recoveryPriorMultiplier:.05,recoveryRelativeImprovement:.02,unsupportedVelocityTimeConstantMs:80,palmRankTwoRatio:1e-4} as const;

/** A kernel argument permits exact-revision before comparisons without vendoring old project source. */
export function makeRefinerVariant<S=RefinerState>(name:string, options:RefinerOptions={graceMs:250}, sdk=false,
  kernel:RefinerKernel<S>=refineHandStep as unknown as RefinerKernel<S>):Variant<RefinerVariantState<S>> {
  return {name,sdk,configuration:{...REFINER_CONFIGURATION,...options,captureOnly:true,sdkComposition:sdk,scorePolicy:'omit hand outside refiner score domain 0..1; never clamp provider scores'},correction:{
    initialState:()=>({hands:{},captureTimeMs:-Infinity,rejections:[]}),
    step:(frame,previous)=>{
      const hands:Record<string,S>={},supported:Record<number,readonly boolean[]>={},anatomy:Record<number,AnatomyEvidence>={},rejections:{handId:number;reason:string}[]=[];
      const discontinuity=frame.captureTimeMs<=previous.captureTimeMs || frame.captureTimeMs-previous.captureTimeMs>50;
      const corrected=frame.hands.flatMap(hand=>{
        const key=`${hand.id}:${hand.handedness}`;
        if(hand.scores.some(s=>!Number.isFinite(s) || s<0 || s>1)) {rejections.push({handId:hand.id,reason:'score-outside-domain'});return [];}
        const raw:RawRefinerFrame={joints:hand.keypoints,scores:hand.scores,captureTimeMs:frame.captureTimeMs,handId:hand.id,
          handedness:hand.handedness===0 ? 'left' : hand.handedness===1 ? 'right' : 'unknown',sourceId:'offline-recording',epoch:1,geometryRevision:1};
        const result=kernel(raw,discontinuity ? null : previous.hands[key] ?? null,options);
        if(result.state) hands[key]=result.state;
        if(!result.available || !result.joints) {rejections.push({handId:hand.id,reason:'refiner-unavailable'});return [];} // Never raw/expired substitution.
        if(result.calibrationDiagnostics) anatomy[hand.id]=result.calibrationDiagnostics;
        supported[hand.id]=result.provenance?.map(p=>p!=='held') ?? hand.scores.map(s=>s>0);
        return [{...hand,keypoints:result.joints.map(p=>[...p] as Vec3),scores:[...hand.scores]}];
      });
      return {frame:{...frame,hands:corrected},state:{hands,captureTimeMs:frame.captureTimeMs,rejections},supported,anatomy};
    },
  }};
}
export const variants:Variant<any>[]=[
  makeRefinerVariant('refiner fixed 8 mm',{graceMs:250,noiseModel:'fixed-8mm'}),
  makeRefinerVariant('refiner adaptive',{graceMs:250,noiseModel:'adaptive'}),
  makeRefinerVariant('refiner no continuity',{graceMs:250,noiseModel:'adaptive',articulationContinuity:false}),
  makeRefinerVariant('refiner fixed + SDK',{graceMs:250,noiseModel:'fixed-8mm'},true),
  makeRefinerVariant('refiner adaptive + SDK',{graceMs:250,noiseModel:'adaptive'},true),
];
