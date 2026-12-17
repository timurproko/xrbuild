#pragma once
// Private factory: neither the publisher nor lifecycle functions are installed on the page global.
// MSVC refuses one string literal above 16380 bytes (C2026); the script is split into adjacent raw
// literals at line boundaries, which the compiler concatenates into the same bytes.
inline constexpr const char* kDeliveredObserver = R"app((function(publish,hostNow,fault){
'use strict';
const apply=Reflect.apply,desc=Object.getOwnPropertyDescriptor,keys=Object.keys,create=Object.create,setProto=Object.setPrototypeOf,
 stringify=JSON.stringify,parse=JSON.parse,finite=Number.isFinite,add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener,
 push=Array.prototype.push,hasOwn=Object.hasOwn,later=setTimeout.bind(window),cancelLater=clearTimeout.bind(window),perf=performance,perfNow=performance.now,encoder=new TextEncoder(),encode=TextEncoder.prototype.encode,slice=Array.prototype.slice;
const getter=(p,k)=>{const d=desc(p,k);if(!d||!d.get)throw Error('Missing native event accessor');return e=>apply(d.get,e,[]);};
const type=getter(Event.prototype,'type'),stamp=getter(Event.prototype,'timeStamp'),prevented=getter(Event.prototype,'defaultPrevented'),hasFocus=Document.prototype.hasFocus,
 locked=getter(Document.prototype,'pointerLockElement'),compositionData=getter(CompositionEvent.prototype,'data'),inputData=getter(InputEvent.prototype,'data'),inputType=getter(InputEvent.prototype,'inputType'),composing=getter(InputEvent.prototype,'isComposing'),clipboard=getter(ClipboardEvent.prototype,'clipboardData'),transfer=DataTransfer.prototype.getData;
const key={},mouse={};for(const k of ['code','key','location','repeat','shiftKey','ctrlKey','altKey','metaKey'])key[k]=getter(KeyboardEvent.prototype,k);
for(const k of ['clientX','clientY','button','buttons','shiftKey','ctrlKey','altKey','metaKey'])mouse[k]=getter(MouseEvent.prototype,k);
const pointerId=getter(PointerEvent.prototype,'pointerId'),wheel={};for(const k of ['deltaX','deltaY','deltaZ','deltaMode'])wheel[k]=getter(WheelEvent.prototype,k);
const keyMod=KeyboardEvent.prototype.getModifierState,mouseMod=MouseEvent.prototype.getModifierState;
const windowValue=k=>{const d=desc(window,k);if(!d||!d.get)throw Error('Missing native viewport accessor');return()=>apply(d.get,window,[]);};
const width=windowValue('innerWidth'),height=windowValue('innerHeight'),scale=windowValue('devicePixelRatio');
let active=false,stopped=false,focused=false,sequence=0,transaction=0,tx=null,inComposition=false,generation=0,held=create(null),heldCount=0,allowed=create(null),cancelTimer=null,nativeEnds=[],domEnded=false,pendingEnds=[],transitions=0,losses=[],nativeStarts=0,claimedStarts=0;
const counts={mouse:0,keyboard:0},listeners=[];
// Private document frame hold for Pause: installed before app scripts and kept for the document's lifetime (observation
// retirement neither releases nor freezes frames). Same semantics as the runtime's frame pause: held callbacks are
// requested again on Resume and the last frame stays on screen. Native never sends this document the runtime Pause.
const frameRequest=window.requestAnimationFrame,frameCancel=window.cancelAnimationFrame;
let framePaused=false,frameNext=-1,frameHeld=create(null),frameScheduled=create(null),applied={paused:false,revision:0,commandId:null};
function requestFrame(callback){const id=frameNext--;frameScheduled[id]=apply(frameRequest,window,[t=>{delete frameScheduled[id];if(framePaused)frameHeld[id]=callback;else callback(t);}]);return id;}
function cancelFrame(id){if(hasOwn(frameScheduled,id)){apply(frameCancel,window,[frameScheduled[id]]);delete frameScheduled[id];return;}if(hasOwn(frameHeld,id)){delete frameHeld[id];return;}apply(frameCancel,window,[id]);}
function holdFrames(value){if(value===framePaused)return;framePaused=value;if(value)return;const list=frameHeld,ids=keys(list);frameHeld=create(null);for(let i=0;i<ids.length;i++)requestFrame(list[ids[i]]);}
window.requestAnimationFrame=requestFrame;window.cancelAnimationFrame=cancelFrame;
const p=apply(perfNow,perf,[]),h0=hostNow(),p1=apply(perfNow,perf,[]),h1=hostNow();
const clock={offsetMs:(h0+h1-p-p1)/2,uncertaintyMs:Math.max((h1-h0)/2,Math.abs(p1-p)/2)};
function clean(v){if(v&&typeof v==='object'){setProto(v,null);const list=keys(v);for(let i=0;i<list.length;i++)clean(v[list[i]]);}return v;}
function stop(){if(stopped)return;active=false;stopped=true;for(let i=0;i<listeners.length;i++)apply(remove,window,[listeners[i][0],listeners[i][1],true]);held=create(null);tx=null;if(cancelTimer!==null)cancelLater(cancelTimer);nativeEnds=[];domEnded=false;pendingEnds=[];losses=[];}
function fail(reason){if(stopped)return;fault(reason);stop();}
function trusted(e){return e&&e.isTrusted===true;}
function mods(e,read,method){return (read.shiftKey(e)?1:0)|(read.ctrlKey(e)?2:0)|(read.altKey(e)?4:0)|(read.metaKey(e)?8:0)|(apply(method,e,['CapsLock'])?16:0);}
function emit(kind,data,e,boundary=false){
 if(!active||stopped||!allowed[kind]||!boundary&&(!focused||!apply(hasFocus,document,[])))return;
 const sourceTimeMs=apply(perfNow,perf,[]),eventTimeMs=e?stamp(e):null,observedMs=hostNow();
 if(!finite(sourceTimeMs)||sourceTimeMs<0||sourceTimeMs+clock.offsetMs>observedMs+clock.uncertaintyMs+50){fail('clock-discontinuity');return;}
 if(typeof data.text==='string'&&(data.text.length>65536||apply(encode,encoder,[data.text]).length>65536)){fail('producer-overflow');return;}
 if(sequence>=Number.MAX_SAFE_INTEGER||counts[kind]>=Number.MAX_SAFE_INTEGER){fail('producer-overflow');return;}
 const value=clean({kind:'publication',sequence:++sequence,sourceSequence:++counts[kind],inputKind:kind,sourceTimeMs,eventTimeMs,observedMs,uncertaintyMs:clock.uncertaintyMs,boundary,data});
 const text=stringify(value);
 // Escaping can grow bounded text past the envelope: retire explicitly, never as a silently dead source.
 if(text.length>122000||apply(encode,encoder,[text]).length>122000){fail('producer-overflow');return;}
 if(publish(text)!==true)fail('producer-overflow');
}
// An applied Pause/Resume edge: the next document sequence with per-kind watermarks, so the frontier is half-open.
function controlRecord(){
 if(!active||stopped)return 0;
 if(sequence>=Number.MAX_SAFE_INTEGER){fail('producer-overflow');return 0;}
 const value=clean({kind:'control',phase:'applied',sequence:++sequence,commandId:applied.commandId,revision:applied.revision,paused:applied.paused,sourceSequences:{mouse:counts.mouse,keyboard:counts.keyboard},sourceTimeMs:apply(perfNow,perf,[]),observedMs:hostNow()});
 if(publish(stringify(value))!==true){fail('producer-overflow');return 0;}
 return value.sequence;
}
function listen(name,fn){apply(add,window,[name,fn,true]);apply(push,listeners,[[name,fn]]);}
function newTransaction(route='native-default'){if(transaction>=Number.MAX_SAFE_INTEGER){fail('producer-overflow');return null;}return {id:++transaction,route,pending:false,paste:null,composed:''};}
// Chromium dispatches the IME compositionend untrusted, so a DOM end alone proves nothing. A composition settles only
// when the private native lane reports its own commit/cancel (text included) AND the document has reached that text
// through trusted updates followed by an end. Page-dispatched ends cannot commit provisional text. Native reports may
// overtake the IME delivery, so they wait in a small queue and are consumed in order by matching text. A native end may
// also arrive after the next composition's trusted start: a DOM-ended composition then stays pending (at most one
// across one boundary) and settles first; if it is still unsettled at the following boundary the source faults
// (ime-end-lost) rather than dropping its commit. Native starts travel on the same private lane as native ends, so an
// end received before the latest native start belongs to an older native composition: each trusted start discards
// those unless the pending composition can use them, and a stale end cannot settle a newer (or page-forged) end.
// An end received after the latest native start may be that composition's own end overtaking its DOM start.
// The native start may also arrive after its DOM start. A trusted start claims the newest native start no earlier DOM
// composition claimed; if every native start is already claimed, its own is still in flight: it waits (no end can
)app"
R"app(// settle it) until that start arrives, which then discards every older end, so a stale end plus a page-forged end
// cannot settle it meanwhile.
// Native reports a start for every IME composition, even one composed while no editable has focus, which no DOM
// composition ever claims. Such an orphan is dropped, with every native end, at the document's next trusted focus change
// outside a composition: a DOM composition needs an editable focused after it, so a later composition whose own native
// start is late still waits for that start instead of claiming the orphan and settling on its stale end.
function takeEnd(text){
 for(let i=0;i<nativeEnds.length;i++)if(nativeEnds[i].text===text){nativeEnds=apply(slice,nativeEnds,[i+1]);return text;}
 return null;
}
function ended(current,value){emit('keyboard',{type:'text',transactionId:current.id,transactionSequence:current.id,phase:value?'commit':'cancel',route:current.route,text:value,inputType:'compositionend',isComposing:false},null);}
function settle(){ while(pendingEnds.length){const first=pendingEnds[0];if(first.awaiting)return;const value=takeEnd(first.composed);if(value===null)return;pendingEnds=apply(slice,pendingEnds,[1]);ended(first,value);if(stopped)return;}
 const current=tx;if(!current||!inComposition||!domEnded||current.awaiting)return;
 const value=takeEnd(current.composed);if(value===null)return;
 inComposition=false;domEnded=false;tx=null;ended(current,value);
}
function focusMoved(e){if(!trusted(e)||stopped||inComposition||pendingEnds.length)return;claimedStarts=nativeStarts;nativeEnds=[];}
function compositionBoundary(){
 if(pendingEnds.length){fail('ime-end-lost');return false;}
 if(tx&&inComposition&&domEnded)pendingEnds=[tx];
 const keep=[];for(let i=0;i<nativeEnds.length;i++){const end=nativeEnds[i];if(end.epoch===nativeStarts||pendingEnds.length&&end.text===pendingEnds[0].composed)apply(push,keep,[end]);}
 nativeEnds=keep;return true;
}
// Capture loss travels on a different IPC channel than mouse input. Native reports how many button transitions it sent
// to this document before the loss; the cancel waits until this document has dispatched that many trusted transitions
// (published or filtered), so it can never precede the down it ends. If native's deadline passes first, the source
// faults (capture-order-lost) instead of publishing the cancel early.
// A transition aimed at a child frame is dispatched in that frame, never here, so it also ends in that fault: the
// windowless browser does not tell native which frame received a transition, and page-controlled DOM (element names,
// a frame element's padding or border) is no evidence of where the pointer is, so no shortfall is ever explained away.
function flushLosses(){while(losses.length&&transitions>=losses[0].after){losses=apply(slice,losses,[1]);emit('mouse',{type:'cancel',reason:'capture-lost'},null,true);if(stopped)return;}}
function keyboard(e){
 if(!trusted(e)||!focused||!apply(hasFocus,document,[]))return;
 const down=type(e)==='keydown',code=key.code(e),location=key.location(e),identity=code+':'+location;
 if(down){if(!inComposition)tx=newTransaction();if(!hasOwn(held,identity)){if(heldCount>=256){fail('producer-overflow');return;}heldCount++;}held[identity]=tx?tx.id:null;}
 const id=held[identity]===undefined?null:held[identity];
 emit('keyboard',{type:down?'down':'up',code,key:key.key(e),location,repeat:down&&key.repeat(e),modifiers:mods(e,key,keyMod),transactionId:id},e);
 if(!down){if(hasOwn(held,identity)){delete held[identity];heldCount--;}if(tx&&tx.id===id&&!tx.pending&&!inComposition)tx=null;}
}
function pointer(e){
 if(!trusted(e))return;
 const t=type(e),boundary=t==='pointercancel'||t==='lostpointercapture';
 if(active&&(t==='pointerdown'||t==='pointerup'||t==='pointermove'&&mouse.button(e)>=0))transitions++;
 try{pointerEvent(e,t,boundary);}finally{flushLosses();}
}
function pointerEvent(e,t,boundary){
 if(locked(document)){fail('unsupported-pointer-mode');return;}
 if(t==='pointercancel'){emit('mouse',{type:'cancel',reason:'pointer-cancelled'},e,true);return;}
 const w=width(),h=height(),s=scale();if(!(w>0&&h>0&&s>0)){fail('unsupported-pointer-mode');return;}
 const data={type:t==='pointermove'?'move':t==='pointerdown'?'down':t==='pointerup'?'up':t==='wheel'?'wheel':'lost-capture',pointerId:t==='wheel'?1:pointerId(e),button:mouse.button(e),buttons:mouse.buttons(e),modifiers:mods(e,mouse,mouseMod),mode:'absolute',x:mouse.clientX(e)/w,y:mouse.clientY(e)/h,viewport:{width:w,height:h,scale:s,generation}};
 if(t==='wheel')data.wheel={x:wheel.deltaX(e),y:wheel.deltaY(e),z:wheel.deltaZ(e),unit:['pixel','line','page'][wheel.deltaMode(e)]};
 emit('mouse',data,e,boundary);
}
function text(e){
 if(!e||!focused||!apply(hasFocus,document,[]))return;
 const t=type(e);
 if(!trusted(e)){if(t==='compositionend'&&inComposition){domEnded=true;settle();}return;}
 if(t==='compositionstart'&&!compositionBoundary())return;
 if(t!=='compositionend')domEnded=false;
 if(t==='paste'){
  if(!tx)tx=newTransaction('committed-edit');if(!tx)return;tx.route='committed-edit';
  const data=clipboard(e);tx.paste=data?apply(transfer,data,['text/plain']):null;
  if(tx.paste!==null)emit('keyboard',{type:'text',transactionId:tx.id,transactionSequence:tx.id,phase:'intent',route:tx.route,text:tx.paste,inputType:'insertFromPaste',isComposing:false},e);
  return;
 }
 if(t==='compositionstart'){inComposition=true;domEnded=false;tx=newTransaction();if(tx){tx.awaiting=claimedStarts>=nativeStarts;if(!tx.awaiting)claimedStarts=nativeStarts;}}
 if(t==='compositionend'){inComposition=false;domEnded=false;}
 if(t==='beforeinput'&&!tx)tx=newTransaction('committed-edit');
 if(!tx)return;
 const current=tx,isEdit=t==='beforeinput'||t==='input',it=isEdit?inputType(e):t;
 if(it==='insertFromPaste')current.route='committed-edit';
 let value=isEdit?inputData(e):compositionData(e);if(value===null)value=current.paste===null?'':current.paste;
 if(t==='compositionupdate'||isEdit&&composing(e))current.composed=value;
 const data={type:'text',transactionId:current.id,transactionSequence:current.id,phase:t==='input'?(composing(e)?'composition':'commit'):t==='compositionend'?(value?'commit':'cancel'):t==='beforeinput'?'intent':'composition',route:current.route,text:value,inputType:it,isComposing:isEdit?composing(e):t!=='compositionend'};
 // A resulting edit is evidence only for a preceding browser intent/composition, not script-only mutation.
 if(t==='input'&&!current.pending&&!inComposition)return;
 emit('keyboard',data,e);
 if(t==='beforeinput'){
  current.pending=true;
  if(cancelTimer!==null)cancelLater(cancelTimer);
  cancelTimer=later(()=>{cancelTimer=null;if(tx===current&&current.pending&&!inComposition){emit('keyboard',{...data,phase:'cancel',text:''},null,true);current.pending=false;tx=null;}},0);
 }
 if(t==='input'){current.pending=false;if(!data.isComposing)tx=null;}
 if(t==='compositionend')tx=null;
}
for(const name of ['keydown','keyup'])listen(name,keyboard);
for(const name of ['pointermove','pointerdown','pointerup','pointercancel','lostpointercapture','wheel'])listen(name,pointer);
for(const name of ['beforeinput','input','compositionstart','compositionupdate','compositionend','paste'])listen(name,text);
listen('focusin',focusMoved);listen('focusout',focusMoved);
listen('resize',e=>{if(trusted(e)){if(generation>=Number.MAX_SAFE_INTEGER)fail('producer-overflow');else generation++;}});
listen('pointerlockchange',e=>{if(trusted(e)&&locked(document))fail('unsupported-pointer-mode');});
return {
 // The grant carries the run's current applied state: applied here, before registration, it is the genuine initial receipt.
 start(kinds,value,initial){if(active||stopped)return;const list=parse(kinds),state=parse(initial);for(let i=0;i<list.length;i++)allowed[list[i]]=true;
  applied={paused:state.paused===true,revision:state.revision,commandId:state.commandId};holdFrames(applied.paused);active=true;focused=value;
)app"
R"app(  publish(stringify(clean({kind:'register',clock,control:{paused:applied.paused,revision:applied.revision,commandId:applied.commandId}})));},
 // Private native command: applied in this renderer task, after every event already dispatched; works while frames are held
 // and after observation stopped (then without an in-band record). Returns the record's sequence, or 0 when none.
 pause(commandId,revision,paused){if(typeof commandId!=='string'||typeof paused!=='boolean'||!finite(revision))return -1;holdFrames(paused);applied={paused,revision,commandId};return controlRecord();},
 // Private native lifecycle evidence, never reachable from the page global.
 compositionStart(){if(stopped)return;if(nativeStarts>=Number.MAX_SAFE_INTEGER){fail('producer-overflow');return;}nativeStarts++;
  // A late start belongs to the oldest composition still waiting for one; every end before it is older.
  const owner=pendingEnds.length&&pendingEnds[0].awaiting?pendingEnds[0]:tx&&inComposition&&tx.awaiting?tx:null;if(!owner)return;
  owner.awaiting=false;claimedStarts=nativeStarts;const keep=[];for(let i=0;i<nativeEnds.length;i++){const end=nativeEnds[i];if(end.epoch===nativeStarts||owner===tx&&pendingEnds.length&&end.text===pendingEnds[0].composed)apply(push,keep,[end]);}
  nativeEnds=keep;settle();},
 compositionEnd(value){if(stopped||typeof value!=='string')return;if(nativeEnds.length>=8)nativeEnds=apply(slice,nativeEnds,[1]);apply(push,nativeEnds,[{text:value,epoch:nativeStarts}]);settle();},
 captureLost(serial,after){if(stopped)return;if(losses.length>=4||!finite(after)||after<0){fail('capture-order-lost');return;}apply(push,losses,[{serial,after}]);flushLosses();},
 // At native's deadline any shortfall faults: the count is never rebased, so a cancel never precedes its down.
 captureDeadline(serial){if(stopped)return;for(let i=0;i<losses.length;i++)if(losses[i].serial===serial){fail('capture-order-lost');return;}},
 focus(value){if(stopped)return;focused=value;emit('mouse',{type:'focus',focused:value},null,true);emit('keyboard',{type:'focus',focused:value},null,true);if(!value){held=create(null);heldCount=0;tx=null;inComposition=false;nativeEnds=[];claimedStarts=nativeStarts;domEnded=false;pendingEnds=[];}},
 stop
};
}))app";
