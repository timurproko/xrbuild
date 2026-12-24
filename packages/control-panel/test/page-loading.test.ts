import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageLoading, PAGE_LOADING_DELAY_MS } from '../ui/features/shell/page-loading.js';

const tick = () => new Promise(resolve=>setImmediate(resolve));
function fixture(resourcesReady: Promise<void> = Promise.resolve()) {
  let time=0,next=0;const timers=new Map<number,{at:number;fn:()=>void}>(),attributes=new Map<string,string>();
  const target={inert:false,setAttribute(key:string,value:string){attributes.set(key,value)},removeAttribute(key:string){attributes.delete(key)}};
  const indicator={hidden:true};const view={performance:{now:()=>time},setTimeout(fn:()=>void,delay:number){const id=++next;timers.set(id,{at:time+delay,fn});return id},clearTimeout(id:number){timers.delete(id)},addEventListener(){},removeEventListener(){}};
  const doc={defaultView:view,readyState:'complete',querySelectorAll:()=>[target],querySelector:()=>null,images:[] as any[],fonts:{ready:Promise.resolve()}};
  const loading=createPageLoading({doc:doc as any,indicator:indicator as any,resourcesReady,sinceNavigation:false});
  return{loading,indicator,target,attributes,timers,doc,advance(ms:number){time+=ms;for(const [id,timer]of timers)if(timer.at<=time){timers.delete(id);timer.fn();}}};
}

test('quick pages never display Loading, and the shared threshold is 400ms',async()=>{
  assert.equal(PAGE_LOADING_DELAY_MS,400);const f=fixture();f.advance(399);assert.equal(f.indicator.hidden,true);await f.loading.finish();f.advance(1000);assert.equal(f.indicator.hidden,true);assert.equal(f.target.inert,false);assert.equal(f.attributes.has('data-page-pending'),false);
});
test('slow pages show Loading only at the threshold and retain it until resources and content settle',async()=>{
  let ready!:()=>void;const f=fixture(new Promise<void>(resolve=>{ready=resolve}));f.advance(399);assert.equal(f.indicator.hidden,true);f.advance(1);assert.equal(f.indicator.hidden,false);
  const finished=f.loading.finish();await tick();assert.equal(f.indicator.hidden,false,'content completion alone does not hide the loader');ready();await finished;assert.equal(f.indicator.hidden,true);assert.equal(f.target.inert,false);
});
test('late images and fonts remain part of readiness, including failed images',async()=>{
  const f=fixture();let readyFont!:()=>void;f.doc.fonts.ready=new Promise<void>(resolve=>{readyFont=resolve});
  const image=Object.assign(new EventTarget(),{complete:false,currentSrc:'/late-image.png',loading:'eager'});f.doc.images=[image];
  f.advance(400);const finished=f.loading.finish();await tick();image.complete=true;image.dispatchEvent(new Event('error'));await tick();assert.equal(f.indicator.hidden,false,'font readiness still holds the loader after an image error');readyFont();await finished;assert.equal(f.indicator.hidden,true);
});
test('re-rendered detached images cannot leave page readiness stuck',async()=>{
  const f=fixture();let changed!:()=>void;(f.doc as any).body=f.target;
  (f.doc.defaultView as any).MutationObserver=class{constructor(callback:()=>void){changed=callback}observe(){}disconnect(){}};
  const image=Object.assign(new EventTarget(),{complete:false,currentSrc:'/replaced.png',loading:'auto',isConnected:true});f.doc.images=[image];
  const finished=f.loading.finish();await tick();image.isConnected=false;f.doc.images=[];changed();await finished;assert.equal(f.indicator.hidden,true);
});
test('overlapping loads and errors cannot hide a newer page load; disposal clears delayed work',async()=>{
  const f=fixture();await f.loading.finish();let first!:()=>void,second!:()=>void;
  const older=f.loading.track(()=>new Promise<void>(resolve=>{first=resolve})),newer=f.loading.track(()=>new Promise<void>(resolve=>{second=resolve}));f.advance(400);assert.equal(f.indicator.hidden,false);first();await older;assert.equal(f.indicator.hidden,false);second();await newer;assert.equal(f.indicator.hidden,true);
  await assert.rejects(f.loading.track(async()=>{throw new Error('load failed')}),/load failed/);assert.equal(f.indicator.hidden,true);
  const pending=f.loading.track(()=>new Promise<void>(()=>{}));void pending;f.loading.dispose();f.advance(1000);assert.equal(f.indicator.hidden,true);assert.equal(f.timers.size,0);assert.equal(f.target.inert,false);
});
