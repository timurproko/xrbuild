/** Additive test-side diagnostics; original stability and fault definitions are unchanged. */
import { BONES, errors, finitePoint, groupTracks, percentile, skeletonMetrics, distance, type PoseFrame } from './stability.ts';
const cv=(xs:number[])=>{const mean=xs.reduce((s,n)=>s+n,0)/xs.length;return mean>0?Math.sqrt(xs.reduce((s,n)=>s+(n-mean)**2,0)/xs.length)/mean:null;};
const cvSummary=(xs:number[])=>({samples:xs.length,median:percentile(xs,.5),worst:xs.length?Math.max(...xs):null});
export function pinchMetrics(reference:PoseFrame[],shown:PoseFrame[]) {
  const thumb:number[]=[],index:number[]=[],midpoint:number[]=[],aperture:number[]=[];
  let eligible=0,missing=0;
  reference.forEach((f,i)=>f.hands.forEach(h=>{
    if(![4,8].every(j=>h.supported[j] && finitePoint(h.keypoints[j]))) return;
    eligible++;const other=shown[i]?.hands.find(o=>o.id===h.id && o.handedness===h.handedness);
    if(!other || ![4,8].every(j=>finitePoint(other.keypoints[j]))) {missing++;return;}
    thumb.push(distance(h.keypoints[4],other.keypoints[4]));index.push(distance(h.keypoints[8],other.keypoints[8]));
    const mid=(p:typeof h)=>p.keypoints[4].map((n,k)=>(n+p.keypoints[8][k])/2) as [number,number,number];
    midpoint.push(distance(mid(h),mid(other)));aperture.push(Math.abs(distance(h.keypoints[4],h.keypoints[8])-distance(other.keypoints[4],other.keypoints[8])));
  }));
  return {eligible,missing,thumb:errors(thumb),index:errors(index),midpoint:errors(midpoint),aperture:errors(aperture)};
}
export function rigidFaultResponse(clean:PoseFrame[],faulted:PoseFrame[],start:number,end:number,offset:readonly number[],handId:number) {
  const deviations:number[]=[];let missing=0;
  for(let i=start;i<=end;i++) for(const hand of clean[i].hands.filter(h=>h.id===handId)) {
    const other=faulted[i]?.hands.find(h=>h.id===hand.id && h.handedness===hand.handedness);
    hand.keypoints.forEach((p,j)=>{
      if(!other || !finitePoint(other.keypoints[j])) {missing++;return;}
      deviations.push(Math.hypot(...p.map((n,k)=>other.keypoints[j][k]-n-offset[k])));
    });
  }
  return {...errors(deviations),missing};
}
export function matchedAngles(sdk:PoseFrame[],shown:PoseFrame[]) {
  const intersect=(a:PoseFrame[],b:PoseFrame[])=>a.map((f,i)=>({t:f.t,hands:f.hands.map(h=>{
    const other=b[i]?.hands.find(o=>o.id===h.id && o.handedness===h.handedness);
    return {...h,supported:h.supported.map((s,j)=>s && !!other?.supported[j])};
  })}));
  return {sdk:skeletonMetrics(intersect(sdk,shown)).angleJumps,variant:skeletonMetrics(intersect(shown,sdk)).angleJumps};
}
export function stabilizerMetrics(reference:PoseFrame[],captureShown:PoseFrame[]) {
  let attempts=0,available=0,accepted=0,dependent=0,held=0,observed=0,corrected=0,maxLengthResidualM=0,lengthSamples=0;
  const rejections:Record<string,number>={},reasonCounts:Record<string,number>={},lengthReasonCounts:Record<string,number>={};
  const phases={cold:0,provisional:0,mature:0},events:unknown[]=[],revisions=new Map<string,number[]>();
  const count=(counts:Record<string,number>,key:string)=>{counts[key]=(counts[key]??0)+1;};
  for(const f of captureShown) for(const [id,e] of Object.entries(f.stabilizer??{})) {
    attempts++;if(e.available) available++;else count(rejections,e.reason??'unknown');
    phases[!e.stages.length?'cold':e.stages.every(s=>s==='mature')?'mature':'provisional']++;
    accepted+=e.accepted.filter(Boolean).length;dependent+=e.dependency.filter(s=>!s).length;
    held+=e.provenance.filter(p=>p==='held').length;observed+=e.provenance.filter(p=>p==='observed').length;corrected+=e.provenance.filter(p=>p==='corrected').length;
    e.reasons.forEach(r=>count(reasonCounts,r));e.lengthReasons.forEach(r=>count(lengthReasonCounts,r));
    events.push(...e.events.map(event=>({handId:Number(id),...event})));
  }
  for(const [track,samples] of groupTracks(captureShown)) for(const {hand:h,t,frame} of samples) {
    const e=captureShown[frame].stabilizer?.[h.id];if(!e) continue;
    BONES.forEach(([p,c],i)=>{
      const revision=e.boneRevisions[i],length=e.activeLengthsM[i];
      if(revision===null || length===null || !finitePoint(h.keypoints[p]) || !finitePoint(h.keypoints[c])) return;
      const measured=distance(h.keypoints[p],h.keypoints[c]);lengthSamples++;maxLengthResidualM=Math.max(maxLengthResidualM,Math.abs(measured-length));
      const key=`${track}:${c}:${revision}`;if(!revisions.has(key)) revisions.set(key,[]);revisions.get(key)!.push(measured);
    });
  }
  const perBoneRevisionCv=[...revisions].map(([key,xs])=>({key,samples:xs.length,cv:xs.length>=2?cv(xs):null}));
  const tracks=skeletonMetrics(captureShown).boneTracks;
  const subset=(segment:boolean)=>cvSummary(tracks.flatMap(t=>t.bones.flatMap((b,i)=>(i%4!==0)===segment && b.cv!==null?[b.cv]:[])));
  return {attempts,available,missing:attempts-available,rejections,phases,acceptedJointSamples:accepted,heldJointSamples:held,observedJointSamples:observed,
    correctedJointSamples:corrected,dependentJointSamples:dependent,reasonCounts,lengthReasonCounts,events,
    betweenUpdatesSegmentCv:cvSummary(perBoneRevisionCv.flatMap(x=>x.cv===null?[]:[x.cv])),perBoneRevisionCv,maxLengthResidualM:lengthSamples?maxLengthResidualM:null,
    segmentsCv:subset(true),spokesCv:subset(false),pinch:pinchMetrics(reference,captureShown)};
}
