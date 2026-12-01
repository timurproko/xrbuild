/** Deterministic synthetic fixtures, independent of devices and the external stability harness. */
import { forwardHandKinematics, defaultHandAnatomy, neutralRefinerPose, type RefinedPose, type HandSide,
  type RawRefinerFrame, type FingerAngles, type Point, type HandAnatomy } from '../src/hand-refiner.ts';
import { fromRotationVector } from '../src/hand-refiner-math.ts';
export type Motion = 'open' | 'fist' | 'pinch' | 'pointing' | 'fast-turn';
export type Fault = 'noise' | 'teleport' | 'dropped' | 'garbage' | 'jump' | 'combined';
export const MOTIONS: readonly Motion[] = ['open','fist','pinch','pointing','fast-turn'];
export const FAULTS: readonly Fault[] = ['noise','teleport','dropped','garbage','jump','combined'];
export function motionPose(motion: Motion, timeMs: number): RefinedPose {
  const t=timeMs/1000, cycle=.5+.5*Math.sin(t*2*Math.PI*1.8), small=.03*Math.sin(t*4);
  let fingers: readonly FingerAngles[];
  if(motion==='open') fingers=[[.1+small,.04,0,0],...[0,1,2,3].map(f=>[small*(f-1.5),.06+small,.08,.03] as const)];
  else if(motion==='fist') fingers=[[1.4+small,.3,.5,.6],...[0,1,2,3].map(()=>[0,1.3+small,1.6,1] as const)];
  else if(motion==='pinch') fingers=[[.9+small,.6,0,.2],[0,.3,1.2,.5],[0,.5,.8,.4],[0,.6,.9,.4],[0,.7,1,.5]];
  else if(motion==='pointing') fingers=[[1.4,.3,.5,.6],[small,.05,0,0],...[0,1,2].map(()=>[0,1.3+small,1.6,1] as const)];
  else fingers=[[.3+1.3*cycle,.2+.2*cycle,.4*cycle,.4*cycle],...[0,1,2,3].map((f)=>[.07*Math.sin(t*7+f),.15+1.15*cycle,.1+1.4*cycle,.1+.9*cycle] as const)];
  const fast=motion==='fast-turn';
  // Migrate the original model fixtures by the isometry [x,y,z] -> [x,y,.6-z].
  // FK now bends toward -Z; reflect rigid motion AND perturbations below as well, so the
  // historical trials retain exactly the same noise/fault distances and difficulty.
  return {wrist:[.05+.08*Math.sin(t*(fast ? 5 : 1.5)),.12+.04*Math.cos(t*2),.3-.03*Math.sin(t*3)],
    rotation:fromRotationVector(fast ? [-1.1*Math.sin(t*5),-1.3*Math.sin(t*4),t*5] : [-.15*Math.sin(t),-.2*Math.cos(t),.3*Math.sin(t*2)]),fingers};
}
export function randomSource(seed=0x12345678): ()=>number {
  let x=seed>>>0;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
export interface FixtureSample { readonly raw: RawRefinerFrame; readonly truth: readonly Point[]; readonly pose: RefinedPose; readonly faulted: readonly number[] }
export function fixtureTrace(motion: Motion, side: HandSide, hz: number, fault: Fault | 'clean', durationMs=2000, anatomy:HandAnatomy=defaultHandAnatomy()): FixtureSample[] {
  const random=randomSource(), frames:FixtureSample[]=[];
  for(let i=0;i<Math.ceil(durationMs*hz/1000);i++) {
    const timeMs=i*1000/hz, pose=motionPose(motion,timeMs), truth=forwardHandKinematics(pose,anatomy,side);
    const joints=truth.map(p=>p.map((v,k)=>v+(fault!=='clean'&&timeMs>600 ? (k===2 ? -1 : 1)*(random()*2-1)*.0025 : 0)) as [number,number,number]);
    const scores=Array(21).fill(1), faulted:number[]=[];
    if(timeMs>650 && i%11===3 && fault!=='noise' && fault!=='clean') {
      const kind=fault==='combined' ? (['teleport','dropped','garbage','jump'] as const)[Math.floor(i/11)%4] : fault;
      if(kind==='teleport') {joints[8]=[truth[8][0]+.14,truth[8][1]-.08,truth[8][2]-.1];faulted.push(8);}
      if(kind==='dropped') {joints[7]=[0,0,.6];scores[7]=0;faulted.push(7);}
      if(kind==='garbage') {joints[12]=[8,-7,-8.4];scores[12]=0;faulted.push(12);}
      if(kind==='jump') {joints[11]=[truth[11][0]+.035,truth[11][1]-.02,truth[11][2]-.035];faulted.push(11);}
    }
    frames.push({raw:{joints,scores,captureTimeMs:timeMs,handId:1,handedness:side,sourceId:'synthetic-test',epoch:1,geometryRevision:1},truth,pose,faulted});
  }
  return frames;
}
export function localTruth(motion:Motion,timeMs:number,anatomy=defaultHandAnatomy()): Point[] {
  return forwardHandKinematics({...neutralRefinerPose(),fingers:motionPose(motion,timeMs).fingers},anatomy);
}
