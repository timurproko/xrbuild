// Storage-to-transport bridge only. The capture-owned reader validates/parses/indexes files.
// A policy owns payload semantics and reconstruction bounds; scheduling never switches on kind names.
export const playbackPolicies = Object.freeze([
  Object.freeze({ kind: 'mouse', schema: 'app-mouse-v1', version: 1, mode: 'default', maxTracks: 1,
    trackLimit: 'Mouse requires one representable pointer track', budget: 'mouse',
    prepare(track) {
      if (track.capture.stage !== 'accepted-app-input' || track.capture.fidelity !== 'app-delivered') throw Error('Supported mouse stage is not accepted app input');
      mouseState(track.initialState);
    },
    units: track => track.units,
    normalize(data) {
      if (['move','down','up','wheel','lost-capture'].includes(data.type)) return mouseEvent(data);
      if (data.type === 'checkpoint') mouseState(data.state);
      return stateRecord(data);
    },
    history: Object.freeze({ checkpoint: 'strict-before', windowMs: null, maxRecords: 65536, counts: () => true, error: 'Mouse reconstruction exceeds its bounded history' }),
  }),
  Object.freeze({ kind: 'hands', schema: 'provider-hands-v1', version: 1, mode: 'raw', maxTracks: 1,
    trackLimit: 'Hands requires one representable provider track', budget: 'hands',
    prepare(track) {
      if (track.capture.stage !== 'provider-publication' || !['original-provider-published','provider-published','legacy-v2'].includes(track.capture.fidelity)) throw Error('Supported hand processing stage is not raw provider input');
    },
    units: () => 'panel-metres',
    normalize: data => data.type === 'publication' ? { type: 'hands', frame: data.sample.frame } : stateRecord(data),
    history: Object.freeze({ checkpoint: 'inclusive', windowMs: 1000, maxRecords: 2000, counts: data => data.type === 'hands', error: 'Hand reconstruction exceeds its bounded allowance' }),
  }),
]);
function stateRecord(d) {
  if (d.type === 'gap') return d;
  if (d.type === 'checkpoint') return { type: 'state', action: 'checkpoint', state: d.state };
  if (d.type === 'focus') return { type: 'state', action: 'focus', focused: d.focused };
  if (d.type === 'cancel') return { type: 'state', action: 'cancel', reason: d.reason };
  if (d.type === 'clock-segment') return { type: 'state', action: 'clock-segment', mapping: d.mapping };
  throw Error('Supported event has no lossless playback normalizer');
}
export function playbackNormalizer(api, reader, target, policies = playbackPolicies) {
  const codecs = new api.RecordedInputCodecs(), admitted = [], unsupported = [], descriptors = new Map(), registrations = new Map();
  for (const policy of policies) {
    const key = `${policy.kind}/${policy.schema}/${policy.version}`;
    if (registrations.has(key)) throw Error('Duplicate playback policy');
    registrations.set(key, policy);
  }
  const plans = new Map();
  const tracks = reader.tracks.map(track => {
    const policy = registrations.get(`${track.kind}/${track.schema.id}/${track.schema.version}`);
    const supported = target.supported.filter(s => s.kind === track.kind && s.schema === track.schema.id);
    const required = supported.length > 0;
    if (required) {
      if (!policy) throw Error('Supported track has no lossless playback normalizer');
      const support = supported.find(s => s.mode === policy.mode);
      if (!support || !support.enabled || !support.available) throw Error('Supported track mode is unavailable');
      policy.prepare(track);
      if (target.stateRecords !== 1 || track.bounds.eventBytes > api.RECORDED_INPUT_CODECS[policy.budget].maxBytes) throw Error('Supported track state/budget is unavailable');
      admitted.push(track.trackId); plans.set(track.trackId, policy.history);
    } else unsupported.push(track.trackId);
    const mapping = track.clock.mappings.length === 1 ? track.clock.mappings[0] : null;
    const normalized = {
      trackId: track.trackId, kind: track.kind, schema: track.schema.id, mode: policy?.mode ?? 'default',
      units: policy ? policy.units(track) : track.units, stage: track.capture.stage,
      source: { owner: track.source.owner, id: track.source.id, epoch: track.source.sourceEpoch, trackEpoch: track.source.trackEpoch,
        ...(track.source.sessionId ? { sessionId: track.source.sessionId } : {}), ...(Object.hasOwn(track.source, 'providerVersion') ? { providerVersion: track.source.providerVersion } : {}) },
      clock: { domain: track.clock.domain, mappingOffsetMs: mapping ? mapping.offsetOriginMs - mapping.sourceOriginMs : null, uncertaintyMs: mapping?.uncertaintyMs ?? null,
        ...(required ? { mappings: track.clock.mappings } : {}) },
      ...(required ? { stateRecords: 1, fidelity: track.capture.fidelity, initialState: track.initialState } : {}),
    };
    const result = api.recordedInputTrack(normalized); descriptors.set(track.trackId, result); return result;
  });
  if (!admitted.length) throw Error('No recorded tracks are supported by the current target');
  for (const policy of policies) {
    if (admitted.filter(id => descriptors.get(id).kind === policy.kind).length > policy.maxTracks) throw Error(policy.trackLimit);
  }
  const kinds = new Set(admitted.map(id => descriptors.get(id).kind));
  if (kinds.size > 1 && (target.inputFrontiers !== 1 || target.kindResults !== 1)) throw Error('Mixed supported input kinds require negotiated frontiers and kind results');
  function envelope(record) {
    const track = descriptors.get(record.trackId); if (!track || !admitted.includes(record.trackId)) throw Error('Unadmitted recording event');
    const stored = reader.tracks.find(t => t.trackId === record.trackId);
    const data = registrations.get(`${stored.kind}/${stored.schema.id}/${stored.schema.version}`).normalize(record.data);
    const origin = record.origin === 'physical' ? 'source' : record.origin;
    if (origin !== 'source' && !(data.type === 'gap' && origin === 'boundary') && !(data.type === 'state' && (origin === 'boundary' || origin === 'cleanup' && data.action === 'cancel'))) throw Error('Recording action origin is not replayable');
    return { trackId: record.trackId, trackSequence: record.trackSequence, clipSequence: record.clipSequence, offsetMs: record.offsetMs,
      sourceSequence: record.sourceSequence, originalCaptureMs: record.clocks.captureMs, originalPublishMs: record.clocks.publishMs,
      arrivalMs: record.clocks.arrivalMs, uncertaintyMs: record.uncertaintyMs, origin, data };
  }
  const event = record => codecs.event(envelope(record), descriptors.get(record.trackId));
  // The verdict of event() alone, for events the reader already parsed and verified; nothing is copied for a result nobody keeps.
  const judge = record => (codecs.check ?? codecs.event).call(codecs, envelope(record), descriptors.get(record.trackId));
  function frontiers(offsets) {
    const result = {};
    for (const [id, offset] of Object.entries(offsets)) {
      const t = descriptors.get(id); if (!t || !plans.has(id)) throw Error('Unadmitted recording frontier');
      result[t.kind] = Math.min(result[t.kind] ?? Infinity, offset);
    }
    return result;
  }
  // kind is retained for existing readers of this diagnostic; orchestration uses only plans.
  return { tracks, admitted, unsupported, kind: kinds.size === 1 ? [...kinds][0] : null, plans, frontiers, event, judge };
}
// Declared mouse bridge convention (docs/recorded-input.md): storage modifier bits 1/2/4/8/16 are
// Shift/Control/Alt/Meta/CapsLock; held checkpoint labels are button:0..4. NumLock is never fabricated.
const MOUSE_HELD = ['button:0','button:1','button:2','button:3','button:4'], MOUSE_BITS = [1,4,2,8,16];
function mouseState(s) {
  if (!s.known) return;
  if (!s.held.every(h => MOUSE_HELD.includes(h)) || s.composition !== null || s.capture !== null && !s.held.length) throw Error('Mouse checkpoint state is not representable');
}
function mouseEvent(d) {
  const wheel = d.wheel ?? { x: 0, y: 0, z: 0, unit: 'pixel' };
  if (d.pointerId !== 1) throw Error('Mouse pointer identity is not representable');
  if (d.type === 'wheel' && wheel.unit !== 'pixel') throw Error('Mouse wheel unit is not representable');
  if (wheel.z !== 0) throw Error('Mouse wheel Z is not representable');
  if (d.modifiers & 16 && (d.buttons & 24 || d.button >= 3 || d.type === 'wheel' && (!Number.isInteger(wheel.x) || !Number.isInteger(wheel.y)))) throw Error('Mouse CapsLock is not representable with back/forward or a fractional wheel');
  if (d.type === 'move' && d.button >= 0) throw Error('Mouse move button transitions are not representable');
  if (['down','up'].includes(d.type) && (d.button < 0 || !(d.buttons & MOUSE_BITS[d.button]) !== (d.type === 'up'))) throw Error('Mouse button snapshot is not representable');
  return { type: 'pointer', action: d.type, pointerId: d.pointerId, button: d.button, buttons: d.buttons,
    modifiers: { shift: !!(d.modifiers & 1), ctrl: !!(d.modifiers & 2), alt: !!(d.modifiers & 4), meta: !!(d.modifiers & 8), capsLock: !!(d.modifiers & 16), numLock: false },
    x: d.x, y: d.y, width: d.viewport.width, height: d.viewport.height, scale: d.viewport.scale, mapping: `app-surface/${d.viewport.generation}`, mode: d.mode,
    wheelX: wheel.x, wheelY: wheel.y, wheelZ: wheel.z, wheelUnit: wheel.unit, captureGeneration: 0 };
}
