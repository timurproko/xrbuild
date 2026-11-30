/** Explicit cost runner, not a correctness test. Input generation is outside all measured regions. */
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { refineHandStep, type RefinerState, type RefinerOptions } from '../src/hand-refiner.ts';
import { fixtureTrace, type FixtureSample } from './hand-refiner-fixtures.ts';

const count=Number(process.argv.find(a=>a.startsWith('--frames='))?.split('=')[1] ?? 2400);
if(!Number.isSafeInteger(count) || count<100 || count>30000) throw new RangeError('--frames must be 100..30000');
const stream=fixtureTrace('fast-turn','right',60,'combined',(count+60)*1000/60);
const cold=fixtureTrace('fast-turn','right',60,'clean',500*1000/60);
const calibration=fixtureTrace('fast-turn','right',60,'clean',600);
function step(sample:FixtureSample,state:RefinerState|null,options:RefinerOptions):RefinerState {
  const result=refineHandStep(sample.raw,state,options);
  if(!result.available) throw new Error(result.reason);
  return result.state;
}
function measure(action:(record:(action:()=>void)=>void)=>void) {
  const times:number[]=[], cpu=process.cpuUsage();
  action(fn=>{const start=performance.now();fn();times.push(performance.now()-start);});
  const elapsedCpu=process.cpuUsage(cpu), sorted=[...times].sort((a,b)=>a-b);
  const percentile=(p:number):number=>sorted[Math.min(sorted.length-1,Math.ceil(p*sorted.length)-1)];
  return {frames:times.length,meanMs:times.reduce((a,b)=>a+b,0)/times.length,p50Ms:percentile(.5),p95Ms:percentile(.95),
    p99Ms:percentile(.99),cpuMeanMs:(elapsedCpu.user+elapsedCpu.system)/1000/times.length};
}
console.log(JSON.stringify({environment:{runtime:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,
  logicalCpus:os.cpus().length},units:'milliseconds per hand per frame',method:'warmed JIT, pregenerated inputs; per-call elapsed percentiles and aggregate process CPU mean; no device, transport or rendering'},null,2));
for(const limits of [true,false]) for(const shapeConsistency of [true,false]) {
  const options={graceMs:250,limits,shapeConsistency};
  let warm:RefinerState|null=null;
  for(const sample of stream.slice(0,240)) warm=step(sample,warm,options);
  const coldState=measure(record=>{for(const sample of cold) record(()=>{step(sample,null,options);});});
  const calibrationState=measure(record=>{for(let repeat=0;repeat<10;repeat++) {
    let state:RefinerState|null=null;for(const sample of calibration) record(()=>{state=step(sample,state,options);});
  }});
  let state:RefinerState|null=null;
  for(const sample of stream.slice(0,60)) state=step(sample,state,options);
  if(!state?.calibrated) throw new Error('Expected calibrated steady-state anatomy');
  const steadyState=measure(record=>{for(const sample of stream.slice(60,60+count)) record(()=>{state=step(sample,state,options);});});
  console.log(JSON.stringify({limits,shapeConsistency,coldState,calibrationState,steadyState},null,2));
}
