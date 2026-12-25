/** Shared scalar calibration mechanics. No anatomy, solver, provider or temporal processing.
 * Refiner retains its upper-quartile/25% policy; the stabilizer uses median/1-mm steps.
 * Evidence is always admitted raw data, never a reconstructed or held measurement. */
import { clamp, medianOf, orderStatistic } from './hand-refiner-math.ts';

export const HAND_PARENTS: readonly number[] = Object.freeze([-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]);
export const HAND_ROOTS: readonly number[] = Object.freeze([1, 5, 9, 13, 17]);
export const HAND_SEGMENTS: readonly number[] = Object.freeze(HAND_PARENTS.flatMap((p,j)=>p>0 ? [j] : []));
export interface ScalarSample { readonly timeMs:number; readonly lengths:readonly (number|null)[]; readonly quality:readonly number[] }
export interface ShrinkTarget { readonly lengthM:number; readonly baselineQuality:number; readonly evidenceQuality:number }
let lengthScratch:Float64Array=new Float64Array(64), deviationScratch:Float64Array=new Float64Array(64), qualityScratch:Float64Array=new Float64Array(64);
const atLeast=(buf:Float64Array,n:number)=>n>buf.length ? new Float64Array(n) : buf;
export function quantile(values:readonly number[],p:number):number {
  const n=values.length;
  if(!n) return values[0];
  qualityScratch=atLeast(qualityScratch,n);
  for(let k=0;k<n;k++) qualityScratch[k]=values[k];
  return orderStatistic(qualityScratch,n,Math.min(n-1,Math.floor(n*p)));
}
export function calibrationWindow<S extends {readonly timeMs:number}>(previous:readonly S[], sample:S):readonly S[] {
  const prior=previous.filter(s=>sample.timeMs-s.timeMs<=600);
  return prior.length && sample.timeMs-prior.at(-1)!.timeMs<8 ? prior : [...prior,sample].slice(-64);
}
export function scalarEvidence<S extends ScalarSample>(window:readonly S[], dimension:number, recovery:boolean,last:number|null,timeMs=window.at(-1)?.timeMs ?? 0) {
  let samples:S[]=[];
  for(const s of window) if(s.lengths[dimension]!==null && (!recovery || last===null || s.timeMs>last)) samples.push(s);
  if(recovery && samples.length) {
    const best=quantile(samples.map(s=>s.quality[dimension]),.75), floor=Math.max(.35,best-.1);
    samples=samples.filter(s=>s.quality[dimension]>=floor);
  }
  const n=samples.length;
  lengthScratch=atLeast(lengthScratch,n); deviationScratch=atLeast(deviationScratch,n); qualityScratch=atLeast(qualityScratch,n);
  for(let k=0;k<n;k++) lengthScratch[k]=samples[k].lengths[dimension]!;
  const center=medianOf(lengthScratch,n);
  for(let k=0;k<n;k++) deviationScratch[k]=Math.abs(lengthScratch[k]-center);
  const deviation=medianOf(deviationScratch,n);
  const span=n ? timeMs-samples[0].timeMs : 0;
  const final=n>=8 && span>=150;
  const gate=final ? Math.max(.001,center*.03) : Math.max(.002,center*.08);
  const inliers:S[]=[];
  for(const s of samples) if(Math.abs(s.lengths[dimension]!-center)<=gate*3) {qualityScratch[inliers.length]=s.quality[dimension]; inliers.push(s);}
  return {samples,center,deviation,span,final,gate,inliers,
    evidenceSpan:inliers.length ? inliers.at(-1)!.timeMs-inliers[0].timeMs : 0,
    quality:medianOf(qualityScratch,inliers.length)};
}
export function persistentEvidence<S extends ScalarSample>(e:ReturnType<typeof scalarEvidence<S>>, current:number|null,timeMs:number,recovery:boolean,last:number|null):boolean {
  return current!==null && e.samples.length>=4 && e.evidenceSpan>=(recovery ? 250 : e.final ? 150 : 50) && e.deviation<=e.gate &&
    e.inliers.length>=e.samples.length*.75 && e.inliers.length>=(recovery || e.final ? 8 : 4) && Math.abs(current-e.center)<=e.gate*3 &&
    (!recovery || e.samples.length>=8 && timeMs-e.samples[0].timeMs>=250 && (last===null || timeMs-last>=1000) &&
      !e.inliers.some((s,k)=>k>0 && s.timeMs-e.inliers[k-1].timeMs>150) && timeMs-e.inliers.at(-1)!.timeMs<=75);
}
export function shrinkContinuation(pending:ShrinkTarget|null, old:number,center:number,target:number,gate:number,quality:number):boolean {
  return pending!==null && pending.lengthM<old-1e-12 && Math.abs(center-pending.lengthM)<=gate &&
    Math.abs(target-pending.lengthM)<=gate && quality>=pending.evidenceQuality-.05;
}
export function shrinkBlocked(target:number,highWater:number,recovery:boolean,count:number,span:number,quality:number,baseline:number):boolean {
  return highWater>target+1e-12 || recovery && (count<12 || span<500 || quality<.65 || quality<baseline+.1);
}
export const boundedLength = (target:number,old:number,fraction:number,maxStep=Infinity):number =>
  clamp(target,Math.max(old*(1-fraction),old-maxStep),Math.min(old*(1+fraction),old+maxStep));
