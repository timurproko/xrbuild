import { SCHEMAS } from './input-format.mjs';

const bits=[1,4,2,8,16];
const unknown=()=>({known:false});
const identity=s=>JSON.stringify([s.targetId,s.runEpoch,s.sourceId,s.sourceEpoch,s.documentEpoch,s.surfaceId]);
/** Delivered app Mouse only. Keyboard/text is consumed for stream progress, never persisted. */
export function mouseCaptureAdapter(capabilities={}) {
  const delivered=capabilities.deliveredAppInputV1;
  const candidates=t=>(t.deliveredSources??[]).filter(s=>t.kind==='app'&&s.targetId===t.targetId&&s.runEpoch===t.targetEpoch&&s.runEpoch===t.sessionId&&s.enabledKinds.includes('mouse')&&JSON.stringify([...s.enabledKinds].sort())===JSON.stringify([...t.enabledKinds].sort()));
  const mapped=s=>({...s,clockMapping:s.clockMapping?{offsetMs:s.documentClock.offsetMs+s.clockMapping.offsetMs,uncertaintyMs:s.documentClock.uncertaintyMs+s.clockMapping.uncertaintyMs}:null});
  return {
    kind:'mouse',supported:delivered?.version===1,
    sourceKey:identity,
    sources:t=>candidates(t).map(mapped),
    targetState(t){
      if(!t.enabledKinds?.includes('mouse'))return t;
      const s=candidates(t);if(s.length!==1||!s[0].control.supported)return t;
      const c=s[0].control,b=s[0].captureBoundary;
      return {...t,paused:c.paused,pauseKnown:c.known,changedAtMs:b?.atMs??t.changedAtMs,
        resumeNotBeforeMs:b?.phase==='applied'&&!c.paused?b.atMs+s[0].documentClock.uncertaintyMs+(s[0].clockMapping?.uncertaintyMs??0):undefined};
    },
    frontier:s=>s.captureBoundary?{exclusive:s.captureBoundary.afterSequence+(s.captureBoundary.phase==='applied'?0:1)}:null,
    eligible:s=>s.captureReady&&s.available&&s.clockMapping&&s.control.supported&&s.control.known,
    unavailable(t){
      const ss=candidates(t);
      if(ss.length!==1)return 'A single delivered Mouse source matching this app run and surface is required.';
      const s=ss[0];
      if(!s.captureReady||!s.available||!s.clockMapping||!s.control.supported||!s.control.known)return 'Wait for capture-ready delivered Mouse input with verified applied Pause.';
      return '';
    },
    descriptor(s,i){return {trackId:`mouse-${i}`,kind:'mouse',schema:{id:SCHEMAS.mouse,version:1},
      source:{owner:'core:managed-desktop',id:s.surfaceId,sourceEpoch:s.sourceEpoch,trackEpoch:s.documentEpoch,sessionId:s.runEpoch},
      capture:{stage:'accepted-app-input',fidelity:'app-delivered'},units:'normalized-surface',
      clock:{domain:'document-dispatch-ms',mappings:[{segment:0,sourceOriginMs:0,offsetOriginMs:0,scale:1,uncertaintyMs:null}]},
      initialState:unknown(),bounds:{eventBytes:8192,stateItems:5,textBytes:0}};},
    observe:s=>delivered.observe(s),
    record(e){
      if(!e||e.kind==='terminal')return e;
      if(e.kind==='control')return {kind:'skip',sequence:e.sequence??e.afterSequence};
      if(e.kind!=='publication')return {kind:e.kind,sequence:e.sequence};
      if(e.inputKind!=='mouse')return {kind:'skip',sequence:e.sequence};
      return {kind:'publication',sequence:e.sequence,sourceSequence:e.sourceSequence,sourceTimeMs:e.sourceTimeMs,uncertaintyMs:e.uncertaintyMs,
        data:e.data,clocks:{captureMs:e.eventTimeMs??null,publishMs:e.sourceTimeMs,arrivalMs:e.arrivalMs},origin:['focus','cancel'].includes(e.data.type)?'boundary':'physical'};
    },
    refusal(e){
      const d=e.data;if(['focus','cancel'].includes(d.type))return null;
      if(d.pointerId!==1)return 'unsupported-pointer';
      if(d.mode!=='absolute')return 'unsupported-mode';
      if(d.type==='wheel'&&d.wheel.unit!=='pixel')return 'unsupported-wheel-unit';
      if(d.type==='wheel'&&d.wheel.z!==0)return 'unsupported-wheel-z';
      if(d.modifiers&16&&(d.buttons&24||d.button>=3||d.type==='wheel'&&(!Number.isInteger(d.wheel.x)||!Number.isInteger(d.wheel.y))))return 'unrepresentable-modifiers';
      // PointerEvent represents a non-first press/non-final release as a move with a changed button.
      // The current replay route cannot reproduce that transition from a move; never silently lose it.
      if(d.type==='move'&&d.button>=0)return 'unsupported-button-transition';
      if(['down','up'].includes(d.type)&&(d.button<0||!(d.buttons&bits[d.button])!==(d.type==='up')))return 'unrepresentable-buttons';
      return null;
    },
    discontinuity:reason=>({type:'cancel',reason}),
    createState:s=>({value:unknown(),focus:s.focused}),
    invalidate(state){state.value=unknown();state.focus=null;},
    admitted(state,e){
      const d=e.data;
      if(d.type==='focus'){state.focus=d.focused;if(state.value.known)state.value.focus=d.focused;return;}
      if(['cancel','lost-capture'].includes(d.type)){state.value=unknown();return;}
      if(!['move','down','up','wheel'].includes(d.type))return;
      // A button snapshot proves held state, not physical capture or focus lost during an excluded interval.
      state.value={known:true,held:bits.flatMap((bit,i)=>d.buttons&bit?[`button:${i}`]:[]),modifiers:d.modifiers,focus:state.focus,capture:null,composition:null};
    },
    checkpoint:state=>({type:'checkpoint',state:structuredClone(state.value)}),
  };
}
