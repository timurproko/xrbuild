#pragma once
// Private factory: neither the publisher nor lifecycle functions are installed on the page global.
inline constexpr const char* kDeliveredObserver = R"app((function(publish,hostNow,fault){
'use strict';
const apply=Reflect.apply,desc=Object.getOwnPropertyDescriptor,keys=Object.keys,create=Object.create,setProto=Object.setPrototypeOf,
 stringify=JSON.stringify,parse=JSON.parse,finite=Number.isFinite,add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener,
 push=Array.prototype.push,hasOwn=Object.hasOwn,later=setTimeout.bind(window),cancelLater=clearTimeout.bind(window),perf=performance,perfNow=performance.now,encoder=new TextEncoder(),encode=TextEncoder.prototype.encode;
const getter=(p,k)=>{const d=desc(p,k);if(!d||!d.get)throw Error('Missing native event accessor');return e=>apply(d.get,e,[]);};
const type=getter(Event.prototype,'type'),stamp=getter(Event.prototype,'timeStamp'),prevented=getter(Event.prototype,'defaultPrevented'),hasFocus=Document.prototype.hasFocus,
 locked=getter(Document.prototype,'pointerLockElement'),compositionData=getter(CompositionEvent.prototype,'data'),inputData=getter(InputEvent.prototype,'data'),inputType=getter(InputEvent.prototype,'inputType'),composing=getter(InputEvent.prototype,'isComposing'),clipboard=getter(ClipboardEvent.prototype,'clipboardData'),transfer=DataTransfer.prototype.getData;
const key={},mouse={};for(const k of ['code','key','location','repeat','shiftKey','ctrlKey','altKey','metaKey'])key[k]=getter(KeyboardEvent.prototype,k);
for(const k of ['clientX','clientY','button','buttons','shiftKey','ctrlKey','altKey','metaKey'])mouse[k]=getter(MouseEvent.prototype,k);
const pointerId=getter(PointerEvent.prototype,'pointerId'),wheel={};for(const k of ['deltaX','deltaY','deltaZ','deltaMode'])wheel[k]=getter(WheelEvent.prototype,k);
const keyMod=KeyboardEvent.prototype.getModifierState,mouseMod=MouseEvent.prototype.getModifierState;
const windowValue=k=>{const d=desc(window,k);if(!d||!d.get)throw Error('Missing native viewport accessor');return()=>apply(d.get,window,[]);};
const width=windowValue('innerWidth'),height=windowValue('innerHeight'),scale=windowValue('devicePixelRatio');
let active=false,stopped=false,focused=false,sequence=0,transaction=0,tx=null,inComposition=false,generation=0,held=create(null),heldCount=0,allowed=create(null),cancelTimer=null,nativeEnds=[],domEnded=false;
const counts={mouse:0,keyboard:0},listeners=[];
const p=apply(perfNow,perf,[]),h0=hostNow(),p1=apply(perfNow,perf,[]),h1=hostNow();
const clock={offsetMs:(h0+h1-p-p1)/2,uncertaintyMs:Math.max((h1-h0)/2,Math.abs(p1-p)/2)};
function clean(v){if(v&&typeof v==='object'){setProto(v,null);const list=keys(v);for(let i=0;i<list.length;i++)clean(v[list[i]]);}return v;}
function stop(){if(stopped)return;active=false;stopped=true;for(let i=0;i<listeners.length;i++)apply(remove,window,[listeners[i][0],listeners[i][1],true]);held=create(null);tx=null;if(cancelTimer!==null)cancelLater(cancelTimer);nativeEnds=[];domEnded=false;}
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
function listen(name,fn){apply(add,window,[name,fn,true]);apply(push,listeners,[[name,fn]]);}
function newTransaction(route='native-default'){if(transaction>=Number.MAX_SAFE_INTEGER){fail('producer-overflow');return null;}return {id:++transaction,route,pending:false,paste:null,composed:''};}
// Chromium dispatches the IME compositionend untrusted, so a DOM end alone proves nothing. A composition settles only
// when the private native lane reports its own commit/cancel (text included) AND the document has reached that text
// through trusted updates followed by an end. Page-dispatched ends cannot commit provisional text. Native reports may
// overtake the IME delivery, so they wait in a small queue and are consumed in order by matching text.
function settle(){
 const current=tx;if(!current||!inComposition||!domEnded)return;
 let at=-1;for(let i=0;i<nativeEnds.length;i++)if(nativeEnds[i]===current.composed){at=i;break;}
 if(at<0)return;
 const value=nativeEnds[at];nativeEnds=apply(Array.prototype.slice,nativeEnds,[at+1]);inComposition=false;domEnded=false;tx=null;
 emit('keyboard',{type:'text',transactionId:current.id,transactionSequence:current.id,phase:value?'commit':'cancel',route:current.route,text:value,inputType:'compositionend',isComposing:false},null);
}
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
 if(locked(document)){fail('unsupported-pointer-mode');return;}
 const t=type(e),boundary=t==='pointercancel'||t==='lostpointercapture';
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
 if(t!=='compositionend')domEnded=false;
 if(t==='paste'){
  if(!tx)tx=newTransaction('committed-edit');if(!tx)return;tx.route='committed-edit';
  const data=clipboard(e);tx.paste=data?apply(transfer,data,['text/plain']):null;
  if(tx.paste!==null)emit('keyboard',{type:'text',transactionId:tx.id,transactionSequence:tx.id,phase:'intent',route:tx.route,text:tx.paste,inputType:'insertFromPaste',isComposing:false},e);
  return;
 }
 if(t==='compositionstart'){inComposition=true;domEnded=false;tx=newTransaction();}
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
listen('resize',e=>{if(trusted(e)){if(generation>=Number.MAX_SAFE_INTEGER)fail('producer-overflow');else generation++;}});
listen('pointerlockchange',e=>{if(trusted(e)&&locked(document))fail('unsupported-pointer-mode');});
return {
 start(kinds,value){if(active||stopped)return;const list=parse(kinds);for(let i=0;i<list.length;i++)allowed[list[i]]=true;active=true;focused=value;publish(stringify(clean({kind:'register',clock})));},
 // Private native lifecycle evidence, never reachable from the page global.
 compositionEnd(value){if(stopped||typeof value!=='string')return;if(nativeEnds.length>=8)nativeEnds=apply(Array.prototype.slice,nativeEnds,[1]);apply(push,nativeEnds,[value]);settle();},
 captureLost(){if(stopped)return;emit('mouse',{type:'cancel',reason:'capture-lost'},null,true);},
 focus(value){if(stopped)return;focused=value;emit('mouse',{type:'focus',focused:value},null,true);emit('keyboard',{type:'focus',focused:value},null,true);if(!value){held=create(null);heldCount=0;tx=null;inComposition=false;nativeEnds=[];domEnded=false;}},
 stop
};
}))app";
