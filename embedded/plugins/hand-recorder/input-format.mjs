// File codecs shared by capture and playback. No injection/acquisition authority.
import { UUID, MAX_CLIP_BYTES, MAX_SAMPLES, validateHeader, validateSample, rawJSON } from './format.mjs';
import { boundedJSONSize, parsedJSONFits } from './input-bounds.mjs';
export const INPUT_LIMITS = Object.freeze({ bytes: MAX_CLIP_BYTES, events: MAX_SAMPLES, tracks: 16, eventBytes: 2 * 1024 * 1024, descriptorBytes: 128 * 1024, depth: 32, indexEntries: 16384, queueBytes: 8 * 1024 * 1024, queueRecords: 256 });
export const SCHEMAS = Object.freeze({ hands: 'provider-hands-v1', mouse: 'app-mouse-v1', keyboard: 'app-keyboard-v1', 'webxr-hands': 'webxr-hands-v1' });
export function demand(ok, message = 'Invalid input recording') { if (!ok) throw new Error(message); }
export const finite = n => typeof n === 'number' && Number.isFinite(n);
export const integer = n => Number.isSafeInteger(n) && n >= 0;
export const label = s => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
export function fields(value, required, optional = []) {
  demand(value && Object.getPrototypeOf(value) === Object.prototype);
  const data = k => { const d=Object.getOwnPropertyDescriptor(value,k); return d?.enumerable && Object.hasOwn(d,'value'); };
  demand(required.every(data) && optional.every(k => !Object.hasOwn(value,k) || data(k)) && Object.keys(value).every(k => [...required, ...optional].includes(k)), 'Unknown or missing recording field');
}
const time = n => finite(n) && n >= 0;
export function mapping(m) { fields(m, ['segment','sourceOriginMs','offsetOriginMs','scale','uncertaintyMs']); demand(integer(m.segment) && time(m.sourceOriginMs) && time(m.offsetOriginMs) && m.scale === 1 && (m.uncertaintyMs === null || time(m.uncertaintyMs))); }
export function state(s, bound = 256) {
  fields(s, ['known'], ['held','modifiers','focus','capture','composition']); demand(typeof s.known === 'boolean');
  if (!s.known) demand(Object.keys(s).length === 1);
  else {
    demand(Array.isArray(s.held) && s.held.length <= bound && s.held.every(label) && new Set(s.held).size === s.held.length);
    demand(integer(s.modifiers) && s.modifiers <= 31 && (s.focus === null || typeof s.focus === 'boolean') && (s.capture === null || label(s.capture)) && (s.composition === null || typeof s.composition === 'string' && Buffer.byteLength(s.composition) <= 65536));
  }
}
export function validateTrack(t) {
  boundedJSONSize(t, INPUT_LIMITS.descriptorBytes);
  fields(t, ['trackId','kind','schema','source','capture','units','clock','initialState','bounds']);
  demand(label(t.trackId) && Object.hasOwn(SCHEMAS, t.kind)); fields(t.schema, ['id','version']); demand(t.schema.id === SCHEMAS[t.kind] && t.schema.version === 1);
  fields(t.source, ['owner','id','sourceEpoch','trackEpoch'], ['sessionId','providerVersion']); demand(['owner','id','sourceEpoch','trackEpoch'].every(k => label(t.source[k])) && Object.entries(t.source).every(([k,v]) => k === 'providerVersion' && v === null || label(v)));
  fields(t.capture, ['stage','fidelity']); demand(label(t.capture.stage) && label(t.capture.fidelity));
  demand(t.units === ({ hands: 'panel-metres:x-right,y-up,z-viewer', 'webxr-hands': 'panel-metres:x-right,y-up,z-viewer', mouse: 'normalized-surface', keyboard: 'utf16' })[t.kind]);
  fields(t.clock, ['domain','mappings']); demand(label(t.clock.domain) && Array.isArray(t.clock.mappings) && t.clock.mappings.length > 0 && t.clock.mappings.length <= 128);
  let segment = -1; for (const m of t.clock.mappings) { mapping(m); demand(m.segment > segment); segment = m.segment; }
  fields(t.bounds, ['eventBytes','stateItems','textBytes']); const b = t.bounds;
  demand(integer(b.eventBytes) && b.eventBytes > 0 && b.eventBytes <= ({ hands: INPUT_LIMITS.eventBytes, 'webxr-hands': 65536, mouse: 16384, keyboard: 131072 })[t.kind] && integer(b.stateItems) && b.stateItems <= 256 && integer(b.textBytes) && b.textBytes <= (t.kind === 'keyboard' ? 65536 : 0));
  state(t.initialState, b.stateItems);
  return t;
}
export function validateInputHeader(h) {
  fields(h, ['kind','version','id','createdUtc','durationMs','complete','stopReason','integrity','timeline']);
  demand(h.kind === 'xrbuild-input-session' && h.version === 3 && UUID.test(h.id) && label(h.createdUtc) && finite(h.durationMs) && h.durationMs > 0 && h.durationMs <= 600000 && typeof h.complete === 'boolean' && label(h.stopReason));
  fields(h.integrity, ['endMs','reason']); demand(h.integrity.endMs === h.durationMs && (h.complete ? h.integrity.reason === null : label(h.integrity.reason)));
  fields(h.timeline, ['clock','pausedTime','latenessMs']); demand(h.timeline.clock === 'active-monotonic' && h.timeline.pausedTime === 'excluded' && time(h.timeline.latenessMs) && h.timeline.latenessMs <= 1000);
  return h;
}
export const progress = () => ({ webxr: null, sequence: 0, offset: -1, clip: 0, sample: null, transaction: null });
/** `parsed` marks a value that came straight out of `JSON.parse`, whose plain shape lets a ceiling stand in for the exact measure when it clearly fits. */
export function validateEvent(track, e, p = progress(), duration = Infinity, parsed = false) {
  if (!parsed || !parsedJSONFits(e, track.bounds.eventBytes)) boundedJSONSize(e, track.bounds.eventBytes);
  fields(e, ['trackId','trackSequence','clipSequence','offsetMs','sourceSequence','clocks','uncertaintyMs','origin','data']);
  demand(e.trackId === track.trackId && integer(e.trackSequence) && e.trackSequence === p.sequence + 1 && integer(e.clipSequence) && e.clipSequence > p.clip && time(e.offsetMs) && e.offsetMs >= p.offset && e.offsetMs < duration && (e.sourceSequence === null || integer(e.sourceSequence)));
  fields(e.clocks, ['captureMs','publishMs','arrivalMs']); demand(Object.values(e.clocks).every(n => n === null || time(n)) && (e.uncertaintyMs === null || time(e.uncertaintyMs)) && ['physical','boundary','cleanup'].includes(e.origin));
  const d = e.data; demand(d && typeof d.type === 'string'); let sequence = e.trackSequence;
  if (d.type === 'checkpoint') { fields(d, ['type','state']); state(d.state, track.bounds.stateItems); }
  else if (d.type === 'gap') { fields(d, ['type','throughSequence','reason']); demand(integer(d.throughSequence) && d.throughSequence >= sequence && label(d.reason)); sequence = d.throughSequence; }
  else if (d.type === 'focus') { fields(d, ['type','focused']); demand(typeof d.focused === 'boolean'); }
  else if (d.type === 'cancel') { fields(d, ['type','reason']); demand(label(d.reason)); }
  else if (d.type === 'clock-segment') { fields(d, ['type','mapping']); mapping(d.mapping); const previous = p.mapping ?? track.clock.mappings.at(-1); demand(d.mapping.segment > previous.segment && d.mapping.sourceOriginMs >= previous.sourceOriginMs && d.mapping.offsetOriginMs >= p.offset, 'Invalid clock segment transition'); }
  else if (track.kind === 'hands') {
    fields(d, ['type','sample']); demand(d.type === 'publication');
    fields(d.sample, ['sequence','captureTimeMs','publishTimeMs','frame']);
    fields(d.sample.frame, ['type','version','seq','hostTimeMs','captureTimeMs','trackingHz','capabilities','hands']);
    fields(d.sample.frame.capabilities, ['pinch','grab','palm']);
    demand(Array.isArray(d.sample.frame.hands) && d.sample.frame.hands.length <= 255); for (const hand of d.sample.frame.hands) fields(hand, ['id','handedness','grabbing','pinch','keypoints','scores','pinchPositions','grabPosition','palm']);
    validateSample(d.sample, p.sample); demand(e.sourceSequence === d.sample.sequence && e.clocks.captureMs === d.sample.captureTimeMs && e.clocks.publishMs === d.sample.publishTimeMs); p.sample = { sequence: d.sample.sequence, captureTimeMs: d.sample.captureTimeMs, publishTimeMs: d.sample.publishTimeMs };
  } else if (track.kind === 'webxr-hands') {
    // A WebXR page's own joint poses: validity per joint, no scores or gestures, since WebXR supplies none.
    fields(d, ['type','sample']); demand(d.type === 'webxr-hands');
    const x = d.sample; fields(x, ['sequence','captureTimeMs','frameEpoch','hands']);
    demand(integer(x.sequence) && x.sequence > 0 && time(x.captureTimeMs) && integer(x.frameEpoch) && Array.isArray(x.hands) && x.hands.length <= 2 && new Set(x.hands.map(h => h?.handedness)).size === x.hands.length);
    for (const hand of x.hands) {
      fields(hand, ['handedness','joints']); demand(['left','right'].includes(hand.handedness) && Array.isArray(hand.joints) && hand.joints.length === 21);
      for (const j of hand.joints) {
        fields(j, ['valid','position'], ['radius','emulated']); demand(typeof j.valid === 'boolean' && (j.radius === undefined || time(j.radius)) && (j.emulated === undefined || typeof j.emulated === 'boolean'));
        if (j.valid) demand(Array.isArray(j.position) && j.position.length === 3 && j.position.every(finite)); else demand(j.position === null);
      }
    }
    const old = p.webxr; demand(!old || x.sequence > old.sequence && x.captureTimeMs >= old.captureTimeMs && x.frameEpoch >= old.frameEpoch, 'WebXR hand samples out of order');
    demand(e.sourceSequence === x.sequence && e.clocks.captureMs === x.captureTimeMs && e.clocks.publishMs === null);
    p.webxr = { sequence: x.sequence, captureTimeMs: x.captureTimeMs, frameEpoch: x.frameEpoch };
  } else if (track.kind === 'mouse') {
    fields(d, ['type','pointerId','button','buttons','modifiers','mode','x','y','viewport'], ['wheel']);
    demand(['move','down','up','wheel','lost-capture'].includes(d.type) && integer(d.pointerId) && Number.isInteger(d.button) && d.button >= -1 && d.button <= 4 && integer(d.buttons) && d.buttons <= 31 && integer(d.modifiers) && d.modifiers <= 31 && d.mode === 'absolute' && finite(d.x) && finite(d.y));
    fields(d.viewport, ['width','height','scale','generation']); demand(d.viewport.width > 0 && d.viewport.height > 0 && d.viewport.scale > 0 && Object.values(d.viewport).every(finite) && integer(d.viewport.generation));
    if (d.type === 'wheel') { fields(d.wheel, ['x','y','z','unit']); demand([d.wheel.x,d.wheel.y,d.wheel.z].every(finite) && ['pixel','line','page'].includes(d.wheel.unit)); } else demand(!Object.hasOwn(d, 'wheel'));
  } else if (d.type === 'text') {
    fields(d, ['type','transactionId','transactionSequence','phase','route','text','inputType','isComposing']);
    demand(label(d.transactionId) && integer(d.transactionSequence) && d.transactionSequence > 0 && ['intent','character','composition','commit','cancel'].includes(d.phase) && ['native-default','committed-edit'].includes(d.route) && typeof d.text === 'string' && Buffer.byteLength(d.text) <= track.bounds.textBytes && label(d.inputType) && typeof d.isComposing === 'boolean');
    const old = p.transaction; demand(!old || d.transactionSequence > old.sequence || d.transactionSequence === old.sequence && !old.closed && d.transactionId === old.id && d.route === old.route, 'Invalid text transaction order or route');
    p.transaction = { sequence: d.transactionSequence, id: d.transactionId, route: d.route, closed: ['commit','cancel'].includes(d.phase) };
  } else {
    fields(d, ['type','code','key','layout','location','repeat','modifiers']); demand(['down','up'].includes(d.type) && label(d.code) && typeof d.key === 'string' && d.key.length <= 160 && (d.layout === null || label(d.layout)) && integer(d.location) && d.location <= 3 && typeof d.repeat === 'boolean' && (!d.repeat || d.type === 'down') && integer(d.modifiers) && d.modifiers <= 31);
  }
  const sourceTime = track.kind === 'hands' || track.kind === 'webxr-hands' ? e.clocks.captureMs : e.clocks.publishMs ?? e.clocks.arrivalMs;
  if (d.type === 'clock-segment') p.mapping = d.mapping;
  const map = p.mapping ?? track.clock.mappings.filter(m => sourceTime !== null && m.sourceOriginMs <= sourceTime).at(-1);
  if (sourceTime !== null) { demand(map, 'Missing source clock mapping'); demand(Math.abs(sourceTime - map.sourceOriginMs + map.offsetOriginMs - e.offsetMs) <= (map.uncertaintyMs ?? 0) + (e.uncertaintyMs ?? 0) + 0.001, 'Invalid source clock mapping'); }
  p.sequence = sequence; p.offset = e.offsetMs; p.clip = e.clipSequence; return e;
}
/**
 * The checks of `validateEvent` for a hand frame that the binary codec rebuilt: its shape is fixed by the decoder (every
 * list has its one length, every field its one type, floats are finite), so only what a value can still get wrong is judged:
 * order, clocks, ranges and the sample's place after the one before it. Any other event goes through `validateEvent`.
 */
/**
 * A reconstructed hand frame obeys the same event budget as the record the writer admitted and a v3 reader measures: the size of
 * its pretty JSON. A frame this small by construction (one hand is at most about 7 KB of pretty JSON, a WebXR joint about 350
 * bytes) is accepted without measuring; only a frame that could pass the budget is measured exactly.
 */
function frameFits(track, e) {
  const sample = e.data.sample, budget = track.bounds.eventBytes;
  const bound = 2048 + (track.kind === 'hands' ? sample.frame.hands.length * 10240 : sample.hands.length * 21 * 512);
  if (bound > budget) boundedJSONSize(e, budget);
}
export function validateFrameEvent(track, e, p) {
  demand(e.trackSequence === p.sequence + 1 && e.clipSequence > p.clip && time(e.offsetMs) && e.offsetMs >= p.offset, 'Invalid take record');
  const c = e.clocks, s = e.data.sample;
  demand((c.arrivalMs === null || time(c.arrivalMs)) && (e.uncertaintyMs === null || time(e.uncertaintyMs)) && time(c.captureMs), 'Invalid take record');
  if (track.kind === 'hands') {
    demand(e.data.type === 'publication' && s.frame.hands.length <= 255, 'Invalid take record');
    const f = s.frame, seen = new Set();
    demand(s.sequence >= 1 && Number.isSafeInteger(s.sequence) && time(s.captureTimeMs) && finite(s.publishTimeMs) && f.hostTimeMs >= f.captureTimeMs && finite(f.trackingHz) && f.trackingHz >= 0 && f.trackingHz <= 1000, 'Invalid take record');
    for (const hand of f.hands) {
      demand(hand.handedness >= -1 && hand.handedness <= 1 && !seen.has(hand.id) && hand.scores.every(v => v >= 0 && v <= 1.25), 'Invalid take record'); seen.add(hand.id);
    }
    const old = p.sample; demand(!old || s.sequence > old.sequence && s.captureTimeMs >= old.captureTimeMs && s.publishTimeMs >= old.publishTimeMs, 'Invalid or out-of-order raw observation');
    p.sample = { sequence: s.sequence, captureTimeMs: s.captureTimeMs, publishTimeMs: s.publishTimeMs };
  } else {
    demand(track.kind === 'webxr-hands' && e.data.type === 'webxr-hands' && s.hands.length <= 2 && integer(s.sequence) && s.sequence > 0 && integer(s.frameEpoch) && (s.hands.length < 2 || s.hands[0].handedness !== s.hands[1].handedness), 'Invalid take record');
    for (const hand of s.hands) for (const joint of hand.joints) demand(joint.radius === undefined || joint.radius >= 0, 'Invalid take record');
    const old = p.webxr; demand(!old || s.sequence > old.sequence && s.captureTimeMs >= old.captureTimeMs && s.frameEpoch >= old.frameEpoch, 'WebXR hand samples out of order');
    p.webxr = { sequence: s.sequence, captureTimeMs: s.captureTimeMs, frameEpoch: s.frameEpoch };
  }
  frameFits(track, e);
  const map = p.mapping ?? track.clock.mappings.filter(m => m.sourceOriginMs <= c.captureMs).at(-1);
  demand(map, 'Missing source clock mapping'); demand(Math.abs(c.captureMs - map.sourceOriginMs + map.offsetOriginMs - e.offsetMs) <= (map.uncertaintyMs ?? 0) + (e.uncertaintyMs ?? 0) + 0.001, 'Invalid source clock mapping');
  p.sequence = e.trackSequence; p.offset = e.offsetMs; p.clip = e.clipSequence; return e;
}
export function owned(value) {
  boundedJSONSize(value, INPUT_LIMITS.eventBytes);
  const copy = JSON.parse(rawJSON(value));
  const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
  return freeze(copy);
}
export function v2Track(header) {
  validateHeader(header);
  return validateTrack({ trackId: 'hands-0', kind: 'hands', schema: { id: SCHEMAS.hands, version: 1 }, source: { owner: header.source.owner, id: header.source.id, sourceEpoch: header.epoch, trackEpoch: header.epoch, sessionId: header.sessionId, providerVersion: typeof header.source.version === 'string' && header.source.version ? header.source.version : null }, capture: { stage: 'provider-publication', fidelity: 'legacy-v2' }, units: 'panel-metres:x-right,y-up,z-viewer', clock: { domain: header.clockDomain, mappings: [{ segment: 0, sourceOriginMs: 0, offsetOriginMs: 0, scale: 1, uncertaintyMs: null }] }, initialState: { known: false }, bounds: { eventBytes: INPUT_LIMITS.eventBytes, stateItems: 255, textBytes: 0 } });
}
