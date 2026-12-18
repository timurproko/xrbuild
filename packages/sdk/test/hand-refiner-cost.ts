/** Explicit offline cost companion. No timers are added to deterministic quality metrics. */
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { HandInput } from '../src/hands.ts';
import type { HandsMessage } from '../src/protocol.ts';
import { BUILTIN_VARIANTS, type Variant, type StabilizerEvidence } from './stability.ts';
import { DEFAULT_RECORDINGS } from './stability-bench.ts';
import { readHandsRecording } from './recording.ts';
import { faultSchedules, injectFault } from './stability-faults.ts';
import { variants as refinerVariants } from './hand-refiner-variants.ts';

function summary(times:number[]) {
  const sorted=[...times].sort((a,b)=>a-b), at=(p:number)=>sorted.length ? sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)] : null;
  return {calls:times.length,meanMs:times.length ? times.reduce((s,v)=>s+v,0)/times.length : null,p50Ms:at(.5),p95Ms:at(.95),p99Ms:at(.99)};
}
/** Inputs and faults must be pregenerated. Timed work is correction + optional SDK push/sample only. */
export function measureVariantCost(frames:HandsMessage[],variant:Variant<any>,leadMs=30) {
  const run=(measure:boolean)=>{
    const input=variant.sdk ? new HandInput(variant.options) : null;
    let state=variant.correction?.initialState(),last=-Infinity,roster='',start=0,hands=0,elapsed=0;
    const times:number[]=[], phases:{startup:number[];early:number[];steady:number[]}={startup:[],early:[],steady:[]};
    const calibrationPhases:{cold:number[];provisional:number[];mature:number[];unknown:number[]}={cold:[],provisional:[],mature:[],unknown:[]};
    const cpu=process.cpuUsage();
    for(const frame of frames) {
      const current=frame.hands.map(h=>`${h.id}:${h.handedness}`).sort().join(',');
      if(current!==roster || frame.captureTimeMs<=last || frame.captureTimeMs-last>50) {state=variant.correction?.initialState();start=frame.captureTimeMs;}
      roster=current;last=frame.captureTimeMs;
      const before=performance.now();
      let corrected=frame,calibration:Readonly<Record<number,StabilizerEvidence>>|undefined;
      if(variant.correction) {const next=variant.correction.step(frame,state);corrected=next.frame;state=next.state;calibration=next.stabilizer;}
      if(variant.correction?.display) variant.correction.display(state,frame,leadMs);
      if(input) {input.push(corrected,frame.captureTimeMs);input.sample(frame.captureTimeMs+leadMs);}
      const duration=performance.now()-before;
      if(measure && frame.hands.length) {
        hands+=frame.hands.length;elapsed+=duration;
        const perHand=duration/frame.hands.length;
        times.push(perHand);
        const age=frame.captureTimeMs-start;
        phases[age<=50 ? 'startup' : age<=500 ? 'early' : 'steady'].push(perHand);
        for(const hand of frame.hands) {
          const e=calibration?.[hand.id];
          calibrationPhases[!e?'unknown':age===0?'cold':e.available && e.stages.length && e.stages.every(s=>s==='mature')?'mature':'provisional'].push(perHand);
        }
      }
    }
    const used=process.cpuUsage(cpu);
    return {inputHandFrames:hands,elapsedMeanPerHandMs:hands ? elapsed/hands : null,
      processCpuMeanPerHandMs:hands ? (used.user+used.system)/1000/hands : null,
      perCallPerHand:summary(times),calibrationPhases:Object.fromEntries(Object.entries(calibrationPhases).map(([k,v])=>[k,summary(v)])),sourceWindowPhases:{startup:summary(phases.startup),early:summary(phases.early),steady:summary(phases.steady)}};
  };
  run(false); // Independent warm-up, no state shared with the measured stream.
  return run(true);
}
export async function main(args=process.argv.slice(2)) {
  let output:string|undefined,module:string|undefined;
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--json') output=args[++i];
    else if(args[i]==='--variants') module=args[++i];
    else throw new Error('Usage: node packages/sdk/test/hand-refiner-cost.ts --json PATH [--variants PATH]');
  }
  let extra=refinerVariants;
  if(module) {const loaded=await import(pathToFileURL(resolve(module)).href);if(!Array.isArray(loaded.variants)) throw new Error('Expected variants array');extra=loaded.variants;}
  const variants=[...BUILTIN_VARIANTS,...extra];
  const recordings=DEFAULT_RECORDINGS.map(file=>{
    const clean=readHandsRecording(file), schedules=faultSchedules(clean,12345,[1,3,10],30);
    const scenarios=[{name:'clean',frames:clean},...schedules.flatMap((s,i)=>s.status==='scheduled' ? [{name:`fault ${i}: ${s.kind} ${s.duration}f`,frames:injectFault(clean,s)}] : [])];
    return {file:file.split(/[\\/]/).at(-1),variants:variants.map(variant=>({name:variant.name,configuration:variant.configuration ?? null,
      scenarios:scenarios.map(s=>({name:s.name,...measureVariantCost(s.frames,variant)}))}))};
  });
  const report={environment:{node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length},
    units:'milliseconds per input hand per frame',seed:12345,leadMs:30,
    method:'Independent full-stream warm-up; correction callback/output assembly plus SDK push/sample timed. Excludes input generation/cloning, parsing, fault injection and metrics. CPU includes loop/GC; phase windows are capture age 0..50/50..500/>500 ms, not proof of anatomy calibration. No device, transport or rendering.',recordings};
  const json=JSON.stringify(report,null,2)+'\n';
  if(output) writeFileSync(output,json);else process.stdout.write(json);
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) main().catch(e=>{console.error(e);process.exitCode=1;});
