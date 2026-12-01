/** Raw evidence admission and bounded palm-local transport, independent of active bone lengths. */
import { add, sub, mul, norm, dot, distance, finitePoint, median, cross, rigidFit, rotate, conjugate, product, normalizeQ, type Point, type Quaternion } from './hand-refiner-math.ts';
import { HAND_PARENTS, HAND_ROOTS, HAND_SEGMENTS } from './hand-calibration.ts';
export interface PalmFrame { readonly origin:Point; readonly rotation:Quaternion }
export interface SupportedJoint { readonly local:Point; readonly sequence:number; readonly capturePageMs:number }
interface Candidate { readonly directions:readonly Point[]; readonly lengths:readonly number[]; readonly sinceMs:number; readonly count:number }
export interface GateState { readonly palm:PalmFrame; readonly palmSupportedMs:number; readonly captureTimeMs:number;
  readonly history:readonly (SupportedJoint|null)[]; readonly directions:readonly (SupportedJoint|null)[]; readonly candidates:readonly (Candidate|null)[] }
export interface GuideInput { readonly joints:readonly Point[]; readonly scores:readonly (number|null)[]; readonly supported?:readonly (boolean|null)[];
  readonly captureTimeMs:number; readonly sequence:number }
export interface GuideResult { readonly complete:boolean; readonly guides:readonly Point[]; readonly accepted:readonly boolean[]; readonly reasons:readonly string[];
  readonly directions:readonly (Point|null)[]; readonly directionSupported:readonly boolean[]; readonly palmSupported:boolean; readonly state:GateState }
export const PALM_ANCHORS:readonly number[]=Object.freeze([0,5,9,13,17]);
// Topology never changes. Avoid rebuilding 21 adjacency lists on every capture.
const NEIGHBORS=HAND_PARENTS.map((_,j)=>HAND_PARENTS.flatMap((p,k)=>p===j?[k]:[]).concat(j?[HAND_PARENTS[j]]:[]));
const INCIDENT_EDGES=HAND_PARENTS.map((_,j)=>HAND_PARENTS.flatMap((p,k)=>p===j?[k]:[]).concat(HAND_PARENTS[j]>0?[j]:[]));
export const localPoint=(p:PalmFrame,v:Point):Point=>rotate(conjugate(p.rotation),sub(v,p.origin));
export const worldPoint=(p:PalmFrame,v:Point):Point=>add(p.origin,rotate(p.rotation,v));
const unit=(v:Point)=>mul(v,1/norm(v));
const validLength=(l:number)=>Number.isFinite(l) && l>=.003 && l<=.12;
export function coldPalm(joints:readonly Point[],accepted:readonly boolean[]):PalmFrame|null {
  if(!accepted[0]) return null;
  let best=0, pair:[number,number]|null=null;
  for(const a of PALM_ANCHORS.slice(1)) for(const b of PALM_ANCHORS.slice(1)) if(a<b && accepted[a] && accepted[b]) {
    const area=norm(cross(sub(joints[a],joints[0]),sub(joints[b],joints[0])));
    if(area>best) {best=area;pair=[a,b];}
  }
  if(!pair || best<1e-8) return null;
  const a=sub(joints[pair[0]],joints[0]), b=sub(joints[pair[1]],joints[0]);
  if(best/(norm(a)*norm(b))<.01) return null;
  const x=unit(a), z=mul(cross(a,b),1/best), y=cross(z,x);
  const fit=rigidFit([[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],x,y],[1,1,1]);
  return fit ? {origin:[...joints[0]],rotation:fit.rotation}:null;
}
function palmTransport(raw:GuideInput,previous:GateState,eligible:readonly boolean[],grace:number) {
  const source=PALM_ANCHORS.map(j=>previous.history[j]?worldPoint(previous.palm,previous.history[j]!.local):[0,0,0] as Point);
  const target=PALM_ANCHORS.map(j=>raw.joints[j]);
  const weights=PALM_ANCHORS.map(j=>eligible[j] && previous.history[j] && raw.captureTimeMs-previous.history[j]!.capturePageMs<=grace ? 1:0);
  let best:ReturnType<typeof rigidFit>=null, bestCount=0,bestResidual=Infinity,bestMask:number[]=[];
  for(let omit=-1;omit<PALM_ANCHORS.length;omit++) {
    const fit=rigidFit(source,target,weights.map((w,i)=>i===omit?0:w));if(!fit) continue;
    const residual=source.map((p,i)=>weights[i]?distance(add(fit.translation,rotate(fit.rotation,p)),target[i]):Infinity);
    const mask=residual.map((r,i)=>weights[i] && r<=.008?1:0), count=mask.reduce<number>((s,n)=>s+n,0), center=median(residual.filter((_,i)=>weights[i]));
    if(count>=3 && (count>bestCount || count===bestCount && center<bestResidual)) {best=fit;bestCount=count;bestResidual=center;bestMask=mask;}
    // If the full least-squares fit already admits every eligible anchor, every winning
    // candidate refits that identical set. Avoid redundant leave-one-out solves.
    if(omit===-1 && count>=3 && mask.every((w,i)=>w===weights[i])) return fit;
  }
  return best ? rigidFit(source,target,bestMask):null;
}
/** gateOnly omits anatomical range admission and reconstruction-only direction work. */
export function admitGuides(raw:GuideInput,previous:GateState|null,graceMs:number,gateOnly=false):GuideResult|null {
  const eligible=raw.joints.map((p,j)=>finitePoint(p) && raw.scores[j]!==null && Number.isFinite(raw.scores[j]) && raw.scores[j]!>0 && (raw.supported===undefined || raw.supported[j]===true));
  if(!eligible[0]) return null; // Capture wrist cannot be replaced under the correction contract.
  const fit=previous?palmTransport(raw,previous,eligible,graceMs):null;
  const initial=previous?null:coldPalm(raw.joints,eligible);
  const palmSupported=!!fit || !!initial;
  if(!palmSupported && (!previous || raw.captureTimeMs-previous.palmSupportedMs>=graceMs)) return null;
  const rotation=fit && previous?normalizeQ(product(fit.rotation,previous.palm.rotation)):initial?.rotation ?? previous!.palm.rotation;
  const palm:PalmFrame={origin:[...raw.joints[0]],rotation};
  const transported=previous?.history.map(h=>h && (fit?add(fit.translation,rotate(fit.rotation,worldPoint(previous.palm,h.local))):worldPoint(palm,h.local)));
  const motion=raw.joints.map((p,j)=>eligible[j] && transported?.[j]?distance(p,transported[j]!):null);
  const threshold=.025+.25*Math.max(0,raw.captureTimeMs-(previous?.captureTimeMs??raw.captureTimeMs))/1000;
  const reasons:string[]=eligible.map(ok=>ok?'observed':'unsupported'), rejected=eligible.map(()=>false);
  if(fit) {
    for(let j=0;j<21;j++) {
      const neighbors=NEIGHBORS[j];
      const near=neighbors.flatMap(k=>motion[k]===null?[]:[motion[k]!]);
      if(motion[j]!==null && motion[j]!>threshold && near.some(r=>r<threshold/2) && median(near)<motion[j]!/2) {rejected[j]=true;reasons[j]='isolated-jump';}
    }
    for(const root of HAND_ROOTS) if(motion[root]!==null && motion[root]!>threshold && PALM_ANCHORS.filter(j=>j!==root && motion[j]!==null && motion[j]!<=.008).length>=3) {
      const coherent=[1,2,3].every(k=>eligible[root+k] && transported?.[root+k] && transported?.[root] &&
        distance(sub(raw.joints[root+k],raw.joints[root]),sub(transported[root+k]!,transported[root]!))<=.008);
      if(coherent) for(let j=root;j<=root+3;j++) {rejected[j]=true;reasons[j]='translated-digit';}
    }
  }
  // Persistent candidates compare to each other, not to the possibly wrong held position.
  const candidates:(Candidate|null)[]=Array(21).fill(null);
  for(let j=1;j<21;j++) if(eligible[j] && rejected[j]) {
    const edges=INCIDENT_EDGES[j];
    const valid=edges.length>0 && edges.every(k=>eligible[k] && eligible[HAND_PARENTS[k]] && validLength(distance(raw.joints[k],raw.joints[HAND_PARENTS[k]])));
    if(!valid) continue;
    const lengths=edges.map(k=>distance(raw.joints[k],raw.joints[HAND_PARENTS[k]]));
    const directions=edges.map(k=>rotate(conjugate(rotation),unit(sub(raw.joints[k],raw.joints[HAND_PARENTS[k]]))));
    const old=previous?.candidates[j];
    const consistent=old && raw.captureTimeMs-previous!.captureTimeMs<=50 && old.directions.length===directions.length && directions.every((d,i)=>
      dot(d,old.directions[i])>=Math.cos(20*Math.PI/180) && Math.abs(lengths[i]-old.lengths[i])<=Math.max(.003,old.lengths[i]*.1));
    const candidate={directions,lengths,sinceMs:consistent?old.sinceMs:raw.captureTimeMs,count:consistent?old.count+1:1};
    if(candidate.count>=3 && raw.captureTimeMs-candidate.sinceMs>=30) {rejected[j]=false;reasons[j]='persistent-recovery';}
    else candidates[j]=candidate;
  }
  if(rejected[0]) return null;
  const accepted=eligible.map((ok,j)=>ok && !rejected[j]);
  for(const root of gateOnly?[]:HAND_ROOTS) if(accepted[root] && distance(raw.joints[root],raw.joints[0])>.18) {accepted[root]=false;reasons[root]='root-out-of-range';}
  // Do not condemn a healthy proximal joint because its distal neighbour is garbage.
  for(const j of gateOnly?[]:HAND_SEGMENTS) if(accepted[j] && accepted[HAND_PARENTS[j]] && !validLength(distance(raw.joints[j],raw.joints[HAND_PARENTS[j]]))) {
    accepted[j]=false;reasons[j]='edge-out-of-range';
  }
  let complete=true;
  const history=raw.joints.map((p,j):SupportedJoint|null=>{
    if(accepted[j]) return {local:localPoint(palm,p),sequence:raw.sequence,capturePageMs:raw.captureTimeMs};
    const old=previous?.history[j]??null;
    if(!old) complete=false;
    return old;
  });
  // An expired old joint cannot be reused or keep the calibration alive indefinitely.
  if(history.some((h,j)=>!accepted[j] && h && raw.captureTimeMs-h.capturePageMs>=graceMs)) return null;
  const guides=history.map((h,j):Point=>accepted[j]?[...raw.joints[j]]:h?worldPoint(palm,h.local):[0,0,0]);
  const directions:(Point|null)[]=Array(21).fill(null), directionSupported=accepted.slice(), savedDirections=[...(previous?.directions??Array(21).fill(null))];
  for(const j of gateOnly?[]:HAND_SEGMENTS) {
    const p=HAND_PARENTS[j],length=distance(guides[j],guides[p]);
    directionSupported[j]=accepted[j] && accepted[p] && validLength(length);
    if(history[j] && history[p] && validLength(length)) directions[j]=unit(sub(guides[j],guides[p]));
    else {
      const old=savedDirections[j];
      if(old && raw.captureTimeMs-old.capturePageMs<graceMs) directions[j]=rotate(rotation,old.local);
      else complete=false;
      directionSupported[j]=false;
    }
    if(directionSupported[j]) savedDirections[j]={local:rotate(conjugate(rotation),directions[j]!),sequence:raw.sequence,capturePageMs:raw.captureTimeMs};
  }
  return {complete,guides,directions,directionSupported,accepted,reasons,palmSupported,
    state:{palm,palmSupportedMs:palmSupported?raw.captureTimeMs:previous!.palmSupportedMs,captureTimeMs:raw.captureTimeMs,history,directions:savedDirections,candidates}};
}
