/** Capture-only guide admission. Transport and bounded holds are separate from length learning. */
import { add, sub, mul, norm, cross, rigidFit, rotate, conjugate, type Point, type Quaternion } from './hand-refiner-math.ts';
export interface PalmFrame { readonly origin:Point; readonly rotation:Quaternion }
export interface SupportedJoint { readonly local:Point; readonly sequence:number; readonly capturePageMs:number }
export interface GateState { readonly palm:PalmFrame; readonly palmSupportedMs:number; readonly history:readonly (SupportedJoint|null)[] }
export interface GuideInput { readonly joints:readonly Point[]; readonly scores:readonly (number|null)[]; readonly supported?:readonly (boolean|null)[];
  readonly captureTimeMs:number; readonly sequence:number }
export interface GuideResult { readonly guides:readonly Point[]; readonly accepted:readonly boolean[]; readonly reasons:readonly string[];
  readonly palmSupported:boolean; readonly state:GateState }
export const PALM_ANCHORS:readonly number[]=[0,5,9,13,17];
export const localPoint=(p:PalmFrame,v:Point):Point=>rotate(conjugate(p.rotation),sub(v,p.origin));
export const worldPoint=(p:PalmFrame,v:Point):Point=>add(p.origin,rotate(p.rotation,v));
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
  const x=mul(a,1/norm(a)), z=mul(cross(a,b),1/best), y=cross(z,x);
  const fit=rigidFit([[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],x,y],[1,1,1]);
  return fit ? {origin:[...joints[0]],rotation:fit.rotation}:null;
}
export function admitGuides(raw:GuideInput,_previous:GateState|null,_graceMs:number):GuideResult|null {
  const accepted=raw.joints.map((p,j)=>p.length===3 && p.every(Number.isFinite) && raw.scores[j]!==null && Number.isFinite(raw.scores[j]) && raw.scores[j]!>0 && raw.supported?.[j]!==false);
  const palm=coldPalm(raw.joints,accepted);
  if(!palm || accepted.some(ok=>!ok)) return null;
  return {guides:raw.joints.map(p=>[...p] as Point),accepted,reasons:accepted.map(()=>'observed'),palmSupported:true,
    state:{palm,palmSupportedMs:raw.captureTimeMs,history:raw.joints.map(p=>({local:localPoint(palm,p),sequence:raw.sequence,capturePageMs:raw.captureTimeMs}))}};
}
