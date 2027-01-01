// Synthetic published capabilities, deterministic time, real capture writer/reader. No native input/device.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createRecorderCapture } from '../recorder-capture.mjs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory, onTeardown } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
export const flush=()=>new Promise(resolve=>setImmediate(resolve));
export const pointer=(type='move',more={})=>({type,pointerId:1,button:['down','up'].includes(type)?0:-1,buttons:type==='down'?1:0,modifiers:0,mode:'absolute',x:.25,y:.75,viewport:{width:800,height:600,scale:1.25,generation:2},...more});
export const mouseTarget={targetId:'desktop',targetEpoch:'run',consumerEpoch:'doc',kind:'desktop',stateRecords:1,paused:true,supported:[{kind:'mouse',schema:'app-mouse-v1',mode:'default',enabled:true,available:true,reason:''}]};
export async function captureFixture(t,options={}){
  const home=await temporaryDirectory(t,{prefix:'mouse'});let now=1000,held=false,reservations=0,releases=0,finishes=0,nextTimer=0,mouseSequence=0,keySequence=0;
  const listeners=new Set(),handles=new Set(),intervals=new Set(),timers=new Map(),abort=new AbortController();
  const source={sourceId:'digital',sourceEpoch:'source',documentEpoch:'doc',runEpoch:'run',targetId:'app',surfaceId:'approved',captureReady:true,captureStage:'document-dispatch',supportedKinds:['mouse','keyboard'],documentGeneration:1,initialState:{known:false},documentClock:{offsetMs:2000,uncertaintyMs:0},enabledKinds:options.kinds??['mouse','keyboard'],available:true,reason:'',focused:true,lastSequence:0,clockMapping:{offsetMs:-1100,uncertaintyMs:0},control:{supported:true,known:true,paused:false,revision:0,commandId:null,appliedSequence:null}};
  const hand={sourceId:'hand',sourceEpoch:'hand-source',observationEpoch:'hand-track',targetId:'app',sessionId:'run',owner:'fixture:provider',provider:'native',providerVersion:'1',kind:'app',eligible:true,lastSequence:0,clockMapping:{offsetMs:900,uncertaintyMs:0}};
  let target={targetId:'app',targetEpoch:'run',sessionId:'run',headerId:'header',kind:'app',running:true,paused:false,pauseKnown:true,changedAtMs:1000,enabledKinds:[...source.enabledKinds],sources:source.enabledKinds.includes('hands')?[hand]:[],deliveredSources:[source]};
  const snapshot=()=>structuredClone({version:1,targets:[target]}),broadcast=()=>{for(const fn of listeners)fn(snapshot());};
  const open=(kind,s)=>{
    const queue=[];let waiting=null,closed=false;
    const h={kind,startAfterSequence:s.lastSequence,read(){if(queue.length)return Promise.resolve(queue.shift());if(closed)return Promise.resolve(null);if(waiting)throw Error('One pending read');return new Promise(resolve=>waiting=resolve);},close(){closed=true;handles.delete(h);waiting?.(null);waiting=null;},deliver(e){if(closed)return;if(waiting){const resolve=waiting;waiting=null;resolve(structuredClone(e));}else queue.push(structuredClone(e));}};
    handles.add(h);return h;
  };
  const capabilities={inputCaptureTargetsV1:{version:1,snapshot,subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}},inputActivityV1:{version:1,available:()=>!held,reserveCapture(){if(held)throw Error('busy');held=true;reservations++;return{release(){held=false;releases++;}};}},deliveredAppInputV1:{version:1,observe:s=>open('mouse',s)},rawHandPublicationsV1:{version:1,limits:{handles:8},observe:s=>open('hands',s)}};
  const deps={now:()=>now,createWriter:options.createWriter??(async(...args)=>{const writer=await createCaptureWriter(...args),finish=writer.finish;writer.finish=(...args)=>{finishes++;return finish(...args);};return writer;}),setInterval:fn=>{intervals.add(fn);return fn;},clearInterval:fn=>intervals.delete(fn),setTimeout:(fn,delay)=>{const id=++nextTimer;timers.set(id,{fn,at:now+delay});return id;},clearTimeout:id=>timers.delete(id)};
  const capture=createRecorderCapture({workspace:home,capabilities,settings:()=>({maxDurationSeconds:5}),signal:abort.signal},deps);
  onTeardown(t,()=>capture.close());
  const deliver=e=>{for(const h of handles)if(h.kind==='mouse')h.deliver(e);};
  const emit=(data=pointer(),o={})=>{const inputKind=o.inputKind??'mouse',sequence=++source.lastSequence,sourceSequence=inputKind==='mouse'?++mouseSequence:++keySequence;
    const e={...source,kind:'publication',inputKind,sequence,sourceSequence,sourceTimeMs:o.dispatch??now-900,eventTimeMs:o.eventTimeMs??77,observedMs:now+1100,arrivalMs:now,uncertaintyMs:o.uncertaintyMs??0,data};broadcast();deliver(e);return e;};
  const intent=paused=>{source.captureReady=false;source.captureBoundary={phase:'intent',atMs:now,afterSequence:source.lastSequence};source.control={...source.control,known:false,paused};broadcast();deliver({kind:'control',phase:'intent',afterSequence:source.lastSequence});};
  const applied=(paused,o={})=>{const sequence=++source.lastSequence;source.captureReady=true;source.captureBoundary={phase:'applied',atMs:o.atMs??now,afterSequence:sequence};source.control={supported:true,known:true,paused,revision:source.control.revision+1,commandId:'command',appliedSequence:sequence};broadcast();deliver({kind:'control',phase:'applied',sequence});};
  return {home,capture,source,hand,capabilities,abort,emit,intent,applied,broadcast,get now(){return now;},get target(){return target;},set target(v){target=v;broadcast();},get held(){return held;},get reservations(){return reservations;},get releases(){return releases;},get finishes(){return finishes;},get handles(){return handles.size;},start:()=>capture.start({commandId:'start',headerId:'header',targetEpoch:target.targetEpoch}),advance(ms){now+=ms;for(const fn of intervals)fn();for(const [id,timer]of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}},
    terminal(reason='transport-lost'){deliver({kind:'terminal',reason,lastAcceptedSequence:source.lastSequence,firstMissingSequence:null});},
    handEvent(dispatch=now-900){hand.lastSequence++;const frame={type:2,version:2,seq:hand.lastSequence,hostTimeMs:dispatch+1,captureTimeMs:dispatch,trackingHz:60,capabilities:{pinch:true,grab:true,palm:true},hands:[]};for(const h of handles)if(h.kind==='hands')h.deliver({kind:'publication',sequence:hand.lastSequence,captureTimeMs:dispatch,publishTimeMs:dispatch+1,frame});},
    async read(){const reader=await openRecording(path.join(home,'recordings',capture.status().latestSavedId+'.xrtake'));const events=[];for await(const e of reader.events())events.push(e);return {reader,events,header:reader.header,tracks:reader.tracks};},
  };
}
