// Real capture -> v3 clip -> sole reader -> normalizer/preflight -> production mouse state.
// Synthetic capabilities only; this is not native/physical delivery evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { playbackNormalizer } from '../playback-normalize.mjs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { captureFixture,flush,pointer,mouseTarget } from './mouse-capture.fixture.mjs';
const apiFile=process.env.XRB_PLUGIN_API;
async function consume(t,f){
  const api=await import(pathToFileURL(apiFile).href),{RecordedMouseState,recordedMouseRefusal}=await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing')).href);
  const saved=await f.read();t.after(()=>saved.reader.close());
  const bridge=playbackNormalizer(api,saved.reader,mouseTarget),model=new RecordedMouseState(),trace=[];
  model.restore(saved.tracks.find(t=>t.kind==='mouse').initialState);
  for(const record of saved.events){
    const e=bridge.event(record);
    if(e.data.type==='pointer')assert.equal(recordedMouseRefusal(e.data),null);
    const effects=e.data.type==='state'?model.state(e.data):model.apply(e.data);
    trace.push({record,event:e,effects,state:model.snapshot()});
  }
  return {saved,bridge,model,trace,recordedMouseRefusal};
}
const pointerEffects=trace=>trace.flatMap(t=>t.effects.filter(e=>e.type==='pointer'));
for(const edge of ['paused','pause-uncertain','resume-uncertain'])test(`release excluded while ${edge} cancels at the frontier and re-arms without an invented up`,{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));await flush();f.advance(10);f.intent(true);
  if(edge==='pause-uncertain'){f.advance(100);f.emit(pointer('up'));await flush();f.applied(true);}else f.applied(true);
  f.advance(100);if(edge==='paused'){f.emit(pointer('up'));await flush();}
  f.intent(false);if(edge==='resume-uncertain'){f.advance(100);f.emit(pointer('up'));await flush();}f.applied(false);
  f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));await flush();f.advance(10);f.emit(pointer('up'));await flush();f.advance(10);await f.capture.finish();
  const {saved,model,trace}=await consume(t,f),cancel=trace.find(t=>t.event.data.type==='state'&&t.event.data.action==='cancel');
  assert.ok(cancel,'the persisted track must cancel replay, not just invalidate capture-local state');
  assert.ok(cancel.record.offsetMs<30&&30-cancel.record.offsetMs<1e-10,'boundary metadata is immediately before the exclusive frontier');
  assert.equal(cancel.state.buttons,0);assert.deepEqual(cancel.effects,[{type:'cancel',reason:'capture-interval-excluded'}]);
  const effects=pointerEffects(trace);assert.deepEqual(effects.filter(e=>e.input.action==='down').map(e=>e.input.buttons),[1,1]);assert.equal(effects.filter(e=>e.input.action==='up').length,1,'only the later fresh up is an action');
  const resumed=trace.find(t=>t.record.offsetMs>=40&&t.event.data.type==='pointer'&&t.event.data.action==='move');assert.ok(resumed);assert.ok(resumed.effects.every(e=>e.type!=='pointer'||e.input.buttons===0));
  assert.equal(model.snapshot().buttons,0);assert.ok(saved.events.every(e=>e.offsetMs<saved.header.durationMs));
});
test('saving while paused retains a replay-effective cancel inside the exclusive final frontier',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));await flush();f.advance(10);f.intent(true);f.applied(true);await f.capture.finish();
  const {saved,model,trace}=await consume(t,f);assert.equal(saved.header.durationMs,30);assert.equal(model.snapshot().buttons,0);assert.ok(trace.some(t=>t.effects.some(e=>e.type==='cancel')));assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,0);
});
test('a held snapshot after an excluded interval cannot re-press before neutral evidence and a fresh down',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));await flush();f.advance(10);f.intent(true);f.applied(true);f.advance(100);f.intent(false);f.applied(false);
  for(const d of [pointer('move',{buttons:1}),pointer('up'),pointer(),pointer('down'),pointer('up')]){f.advance(10);f.emit(d);await flush();}f.advance(10);await f.capture.finish();
  const {trace,model}=await consume(t,f);assert.equal(model.snapshot().buttons,0);assert.deepEqual(pointerEffects(trace).filter(e=>e.input.action==='down').map(e=>e.input.buttons),[1,1]);assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,1);
});
test('queued pre-frontier publications drain before the cancellation metadata without offset inversion',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));f.advance(10);f.intent(true);f.applied(true);await flush();f.advance(100);f.intent(false);f.applied(false);f.advance(10);f.emit();await flush();f.advance(10);await f.capture.finish();
  const {saved,model,trace}=await consume(t,f);assert.equal(saved.header.integrity.reason,'user-prefix');assert.ok(pointerEffects(trace).some(e=>e.input.action==='down'));assert.equal(model.snapshot().buttons,0);assert.ok(trace.some(t=>t.effects.some(e=>e.type==='cancel')));
});
test('the first queued neutral/down pair is cancelled even before capture has admitted any input',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();f.advance(10);f.emit(pointer('down'));f.advance(10);f.intent(true);f.applied(true);await flush();await f.capture.finish();
  const {saved,model,trace}=await consume(t,f);assert.equal(saved.header.durationMs,30);assert.ok(pointerEffects(trace).some(e=>e.input.action==='down'));assert.equal(model.snapshot().buttons,0);assert.ok(trace.some(t=>t.effects.some(e=>e.type==='cancel')));
});
test('an excluded per-event uncertainty interval also cancels a held replay pointer',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));await flush();f.advance(10);f.emit(pointer('up'),{uncertaintyMs:40});await flush();f.advance(10);f.emit();await flush();f.advance(10);await f.capture.finish();
  const {model,trace}=await consume(t,f);assert.equal(model.snapshot().buttons,0);assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,0);assert.ok(trace.some(t=>t.effects.some(e=>e.type==='cancel')));
});
for(const tail of [false,true])test(`queued uncertainty overlapping Pause coalesces before Resume${tail?' with a remaining pre-frontier publication':''}`,{skip:!apiFile},async t=>{
  const attempts=[];const f=await captureFixture(t,{createWriter:async(...args)=>{const writer=await createCaptureWriter(...args),enqueue=writer.enqueue;writer.enqueue=(e,ordinal)=>{const ok=enqueue(e,ordinal);if(e.data.type==='cancel')attempts.push({at:e.offsetMs,ok});return ok;};return writer;}});
  await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('down'));f.advance(9);f.emit(pointer('up'),{uncertaintyMs:2});
  if(tail){f.advance(.5);f.emit();f.advance(.5);}else f.advance(1);
  f.intent(true);f.applied(true);await flush();assert.equal(f.capture.status().phase,'recording','overlapping exclusions must not finish the take');
  f.advance(100);f.intent(false);f.applied(false);f.advance(10);f.emit();await flush();f.advance(10);await f.capture.finish();
  const {saved,model,trace}=await consume(t,f);assert.equal(saved.header.durationMs,50);assert.equal(saved.header.integrity.reason,'user-prefix');assert.equal(model.snapshot().buttons,0);
  assert.equal(attempts.length,1,'one cancelled interval, not two overlapping metadata barriers');assert.ok(attempts[0].ok);assert.ok(attempts[0].at<29&&29-attempts[0].at<1e-10);
  assert.ok(saved.events.some(e=>e.data.type==='move'&&e.offsetMs===40),'Resume input is retained');assert.ok(!saved.events.some(e=>e.offsetMs===29.5),'the merged excluded interval cannot admit a later pre-frontier sample');assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,0);
});
test('non-overlapping exclusions remain separate and retain valid publications between their cuts',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();f.advance(5);f.emit();await flush();f.advance(3);f.emit(pointer('down'));f.advance(2);f.emit(pointer('up'),{uncertaintyMs:20});f.advance(25);f.emit();f.advance(5);f.emit(pointer('down'));f.advance(10);f.intent(true);f.applied(true);await flush();
  assert.equal(f.capture.status().phase,'recording');f.advance(100);f.intent(false);f.applied(false);f.advance(10);f.emit();await flush();f.advance(10);await f.capture.finish();
  const {saved,model,trace}=await consume(t,f);assert.equal(saved.header.durationMs,70);assert.equal(saved.header.integrity.reason,'user-prefix');assert.equal(model.snapshot().buttons,0);
  assert.equal(saved.events.filter(e=>e.data.type==='cancel').length,2);assert.ok(saved.events.some(e=>e.data.type==='move'&&e.offsetMs===35));assert.deepEqual(pointerEffects(trace).filter(e=>e.input.action==='down').map(e=>e.input.buttons),[1,1]);assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,0);
});
test('seeded queued-publication and Pause interleavings keep cancellation offsets monotonic and survive to their end',{skip:!apiFile},async t=>{
  for(let seed=1;seed<=24;seed++)await t.test(`seed ${seed}`,async t=>{
    let state=seed,active=0;const random=n=>{state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)%n;},attempts=[];
    const f=await captureFixture(t,{createWriter:async(...args)=>{const writer=await createCaptureWriter(...args),enqueue=writer.enqueue;writer.enqueue=(e,ordinal)=>{const ok=enqueue(e,ordinal);if(e.data.type==='cancel')attempts.push({at:e.offsetMs,ok});return ok;};return writer;}});
    const advance=ms=>{active+=ms;f.advance(ms);};await f.start();
    for(let cycle=0;cycle<6;cycle++){
      advance(2+random(5));f.emit();if(random(2))await flush();advance(2+random(5));f.emit(pointer('down'));if(random(2))await flush();
      advance(2+random(5));f.emit(pointer('up'),{uncertaintyMs:1+random(5)});if(random(2)){advance(.5);f.emit();}advance(1+random(2));f.intent(true);f.advance(random(4));f.applied(true);await flush();
      assert.equal(f.capture.status().phase,'recording',`seed ${seed}, cycle ${cycle}: paused take survives`);
      f.advance(10+random(100));if(random(2))f.emit(pointer('up'));f.intent(false);f.advance(random(4));if(random(2))f.emit(pointer('up'));f.applied(false);
      advance(2+random(5));f.emit();await flush();assert.equal(f.capture.status().phase,'recording',`seed ${seed}, cycle ${cycle}: resumed take survives`);
    }
    advance(10);await f.capture.finish();const {saved,model}=await consume(t,f);
    assert.equal(saved.header.integrity.reason,'user-prefix');assert.equal(saved.header.durationMs,active);assert.equal(model.snapshot().buttons,0);assert.ok(attempts.length>0);
    assert.ok(attempts.every((e,i)=>e.ok&&(i===0||e.at>=attempts[i-1].at)),'all cancellation enqueue attempts are accepted in monotonic offset order');
    const cancels=saved.events.filter(e=>e.data.type==='cancel');assert.ok(cancels.every((e,i)=>i===0||e.offsetMs>=cancels[i-1].offsetMs));
  });
});
test('literal delivered chord trace is refused before the changed-button move, with a neutral verified prefix',{skip:!apiFile},async t=>{
  const f=await captureFixture(t);await f.start();
  for(const d of [pointer(),pointer('down'),pointer('move',{button:2,buttons:3}),pointer('move',{button:0,buttons:2}),pointer('up',{button:2,buttons:0})]){f.advance(10);f.emit(d);await flush();}
  f.advance(10);await f.capture.finish();const {saved,model,trace,bridge,recordedMouseRefusal}=await consume(t,f);
  assert.equal(saved.header.integrity.reason,'unsupported-button-transition');assert.equal(saved.header.durationMs,30);assert.equal(model.snapshot().buttons,0);assert.equal(pointerEffects(trace).filter(e=>e.input.action==='up').length,0);assert.ok(!saved.events.some(e=>e.data.type==='move'&&e.data.button>=0));
  const base=trace.find(t=>t.event.data.type==='pointer');
  for(const d of [pointer('move',{button:2,buttons:3}),pointer('move',{button:0,buttons:2})]){
    assert.throws(()=>bridge.event({...base.record,data:d}),/button transition/i,'reader-supported storage data is refused by playback normalization');
    assert.equal(recordedMouseRefusal({...base.event.data,action:'move',button:d.button,buttons:d.buttons}),'unsupported-button-transition','runtime/sink preflight uses the same refusal');
  }
});
