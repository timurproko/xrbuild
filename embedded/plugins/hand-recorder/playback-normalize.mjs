// Storage-to-transport bridge only. The capture-owned reader validates/parses/indexes files.
export function playbackNormalizer(api, reader, target) {
  const codecs = new api.RecordedInputCodecs(), admitted = [], unsupported = [], descriptors = new Map();
  const tracks = reader.tracks.map(track => {
    const supported = target.supported.filter(s => s.kind === track.kind && s.schema === track.schema.id);
    const required = supported.length > 0;
    if (required) {
      if (track.kind !== 'hands' || track.schema.id !== 'provider-hands-v1' || track.schema.version !== 1) throw Error('Supported track has no lossless playback normalizer');
      const support = supported.find(s => s.mode === 'raw');
      if (!support || !support.enabled || !support.available) throw Error('Supported track mode is unavailable');
      if (track.capture.stage !== 'provider-publication' || !['provider-published','legacy-v2'].includes(track.capture.fidelity)) throw Error('Supported hand processing stage is not raw provider input');
      if (target.stateRecords !== 1 || track.bounds.eventBytes > api.RECORDED_INPUT_CODECS.hands.maxBytes) throw Error('Supported track state/budget is unavailable');
      admitted.push(track.trackId);
    } else unsupported.push(track.trackId);
    const mapping = track.clock.mappings.length === 1 ? track.clock.mappings[0] : null;
    const normalized = {
      trackId: track.trackId, kind: track.kind, schema: track.schema.id, mode: track.kind === 'hands' ? 'raw' : 'default',
      units: track.kind === 'hands' ? 'panel-metres' : track.units, stage: track.capture.stage,
      source: { owner: track.source.owner, id: track.source.id, epoch: track.source.sourceEpoch, trackEpoch: track.source.trackEpoch,
        ...(track.source.sessionId ? { sessionId: track.source.sessionId } : {}), ...(Object.hasOwn(track.source, 'providerVersion') ? { providerVersion: track.source.providerVersion } : {}) },
      clock: { domain: track.clock.domain, mappingOffsetMs: mapping ? mapping.offsetOriginMs - mapping.sourceOriginMs : null, uncertaintyMs: mapping?.uncertaintyMs ?? null,
        ...(required ? { mappings: track.clock.mappings } : {}) },
      ...(required ? { stateRecords: 1, fidelity: track.capture.fidelity, initialState: track.initialState } : {}),
    };
    const result = api.recordedInputTrack(normalized); descriptors.set(track.trackId, result); return result;
  });
  if (!admitted.length) throw Error('No recorded tracks are supported by the current target');
  // The actual Hands ingress is singular: multiple supported providers cannot be silently merged/dropped.
  if (target.kind === 'hands' && admitted.length !== 1) throw Error('Hands requires one representable provider track');
  function event(record) {
    const track = descriptors.get(record.trackId); if (!track || !admitted.includes(record.trackId)) throw Error('Unadmitted recording event');
    const d = record.data;
    let data;
    if (d.type === 'publication') data = { type: 'hands', frame: d.sample.frame };
    else if (d.type === 'gap') data = d;
    else if (d.type === 'checkpoint') data = { type: 'state', action: 'checkpoint', state: d.state };
    else if (d.type === 'focus') data = { type: 'state', action: 'focus', focused: d.focused };
    else if (d.type === 'cancel') data = { type: 'state', action: 'cancel', reason: d.reason };
    else if (d.type === 'clock-segment') data = { type: 'state', action: 'clock-segment', mapping: d.mapping };
    else throw Error('Supported event has no lossless playback normalizer');
    const origin = record.origin === 'physical' ? 'source' : record.origin;
    if (origin !== 'source' && !(data.type === 'gap' && origin === 'boundary') && !(data.type === 'state' && (origin === 'boundary' || origin === 'cleanup' && data.action === 'cancel'))) throw Error('Recording action origin is not replayable');
    return codecs.event({ trackId: record.trackId, trackSequence: record.trackSequence, clipSequence: record.clipSequence, offsetMs: record.offsetMs,
      sourceSequence: record.sourceSequence, originalCaptureMs: record.clocks.captureMs, originalPublishMs: record.clocks.publishMs,
      arrivalMs: record.clocks.arrivalMs, uncertaintyMs: record.uncertaintyMs, origin, data }, track);
  }
  return { tracks, admitted, unsupported, event };
}
