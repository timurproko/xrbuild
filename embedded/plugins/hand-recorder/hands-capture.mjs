import { createInputCapture } from './input-capture.mjs';
import { INPUT_LIMITS, SCHEMAS } from './input-format.mjs';

/** Raw-hand capability binding only; take lifecycle belongs to the shared coordinator. */
export function handsCaptureAdapter(capabilities={}) {
  const raw=capabilities.rawHandPublicationsV1;
  return {
    kind:'hands',group:'hands',supported:raw?.version===1,
    sourceKey:s=>JSON.stringify([s.sourceId,s.sourceEpoch,s.observationEpoch]),
    sources:target=>target.sources,
    eligible:source=>source.eligible&&source.clockMapping,
    unavailable(target){
      if(!target.sources.length||target.sources.length>Math.min(INPUT_LIMITS.tracks,raw.limits?.handles??8))return 'No supported bounded hand source set is available.';
      if(!target.sources.some(s=>s.eligible&&s.clockMapping))return 'Wait for fresh raw hand publications with a synchronized clock.';
      return '';
    },
    descriptor(s,i){
      return {trackId:`hands-${i}`,kind:'hands',schema:{id:SCHEMAS.hands,version:1},
        source:{owner:s.owner,id:s.provider,sourceEpoch:s.sourceEpoch,trackEpoch:s.observationEpoch,sessionId:s.sessionId,providerVersion:s.providerVersion||null},
        capture:{stage:'provider-publication',fidelity:'original-provider-published'},units:'panel-metres:x-right,y-up,z-viewer',
        clock:{domain:'windows-qpc-ms',mappings:[{segment:0,sourceOriginMs:0,offsetOriginMs:0,scale:1,uncertaintyMs:null}]},
        initialState:{known:false},bounds:{eventBytes:INPUT_LIMITS.eventBytes,stateItems:255,textBytes:0}};
    },
    observe:source=>raw.observe(source),
    record(e){
      if(!e||e.kind==='terminal')return e;
      if(e.kind==='gap')return {kind:e.kind,sequence:e.sequence,throughSequence:e.throughSequence,sourceTimeMs:e.captureTimeMs};
      if(e.kind!=='publication')return {kind:e.kind,sequence:e.sequence};
      return {kind:'publication',sequence:e.sequence,sourceSequence:e.sequence,sourceTimeMs:e.captureTimeMs,
        data:{type:'publication',sample:{sequence:e.sequence,captureTimeMs:e.captureTimeMs,publishTimeMs:e.publishTimeMs,frame:e.frame}},
        clocks:{captureMs:e.captureTimeMs,publishMs:e.publishTimeMs,arrivalMs:null},origin:'physical'};
    },
  };
}

/** Existing server/test entry retained; discovery remains passive until start(). */
export function createHandsCapture(context,deps={}) {
  return createInputCapture(context,{
    adapters:[handsCaptureAdapter(context.capabilities)],
    capabilityReason:'Capture requires compatible target, raw-hand and activity capabilities.',
    unsupportedReason:'Digital clip integration unavailable: this app enables mouse or keyboard input, which recordings cannot hold yet.',
  },deps);
}
