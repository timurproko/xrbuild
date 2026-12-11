import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTrack, validateEvent, validateInputHeader, owned, progress } from '../input-format.mjs';
import { boundedJSONSize } from '../input-bounds.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header } from './storage-fixtures.mjs';

test('bounded sizing matches raw encoding without copying oversized strings or invoking accessors', () => {
  for(const value of [null,true,-0,[],{},'a\\n\\t\\"\\\\文字😀\\ud800',{empty:[],nested:[-0,'é',null,{text:'\\u0001'}]},event(track())]){
    const bytes=Buffer.byteLength(rawJSON(value)); assert.equal(boundedJSONSize(value,bytes),bytes); assert.throws(()=>boundedJSONSize(value,bytes-1));
  }
  const huge='x'.repeat(16*1024*1024); assert.throws(()=>owned({text:huge}));
  let accessed=false;assert.throws(()=>owned({get text(){accessed=true;return huge;}}));assert.equal(accessed,false);
  const array=[1];array.map=()=>{accessed=true;return huge;};assert.throws(()=>owned(array));assert.equal(accessed,false);
  const t=track('mouse'),e=event(t);e.data.type='wheel';Object.defineProperty(e.data,'wheel',{get(){accessed=true;return huge;}});assert.throws(()=>validateEvent(t,e));assert.equal(accessed,false);
});

test('typed schemas preserve owned signed zero, empty hands and typing', () => {
  validateInputHeader(header());
  for (const kind of ['hands','mouse','keyboard']) { const t = track(kind); validateTrack(t); const e = event(t); validateEvent(t, e); const copy = owned(e); assert.notEqual(copy, e); assert.ok(Object.isFrozen(copy.data)); if (kind === 'mouse') assert.ok(Object.is(copy.data.x, -0)); }
});
test('unknown fields, codecs, clocks, nonfinite values, relative modes and replay origins refuse', () => {
  for (const mutate of [t => t.profile = {}, t => t.schema.version = 2, t => t.bounds.eventBytes = Infinity, t => t.initialState = { known: false, held: [] }]) { const t = track(); mutate(t); assert.throws(() => validateTrack(t)); }
  for (const mutate of [e => e.origin = 'replay', e => e.offsetMs = NaN, e => e.clocks.publishMs += 200, e => e.data.mode = 'relative', e => e.data.secret = 'no']) { const t = track('mouse'), e = event(t); mutate(e); assert.throws(() => validateEvent(t, e)); }
});
test('checkpoint/gap and monotonic text transaction routes are checked', () => {
  const t = track('keyboard'), p = progress(); const e = event(t); e.data.phase = 'intent'; validateEvent(t,e,p);
  const next = event(t, 1, 2); next.data.transactionId = e.data.transactionId; next.data.transactionSequence = 1; next.data.phase = 'commit'; validateEvent(t,next,p);
  const duplicate = event(t, 2, 3); duplicate.data.transactionSequence = 1; assert.throws(() => validateEvent(t,duplicate,p));
  const checkpoint = event(t, 3, 3, 3, { type: 'checkpoint', state: { known: true, held: ['ShiftLeft'], modifiers: 1, focus: true, capture: null, composition: null } }); validateEvent(t,checkpoint,p);
  validateEvent(t,event(t,4,4,4,{type:'gap',throughSequence:9,reason:'lost'}),p);
  validateEvent(t,event(t,5,10,5,{type:'cancel',reason:'blur'}),p);
});
