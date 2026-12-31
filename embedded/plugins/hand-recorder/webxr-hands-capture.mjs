import { SCHEMAS } from './input-format.mjs';

const REASONS = Object.freeze({
  'no-running-source': 'Start the app before recording Hands.',
  'hands-disabled': 'Hands are turned off for this run.',
  'xr-session-inactive': 'Enter the WebXR session to record Hands.',
  'stale-data': 'The WebXR page stopped sending fresh hand joints.',
  'clock-unavailable': 'Wait for the page clock to be measured accurately enough.',
  'no-joint-stream': 'No verified hand joints have arrived from the WebXR session yet.',
});

/**
 * A Browser or Headset page's own WebXR hand joints, as the page reported them. The take keeps the page's clock, each joint's
 * validity and any gap, and claims neither native raw tracking, nor confidence, nor gestures.
 */
export function webxrHandsCaptureAdapter(capabilities = {}) {
  const webxr = capabilities.webxrHandPublicationsV1;
  return {
    kind: 'webxr-hands', group: 'hands', supported: webxr?.version === 1,
    sourceKey: s => JSON.stringify([s.sourceId, s.sourceEpoch, s.observationEpoch]),
    sources: target => target.webxrSources ?? [],
    eligible: source => source.eligible && source.clockMapping,
    unavailable(target) {
      const sources = target.webxrSources ?? [];
      if (sources.length !== 1) return 'This run has no WebXR hand source.';
      const s = sources[0];
      return s.eligible && s.clockMapping ? '' : REASONS[s.reason] ?? 'The WebXR hand source is not ready.';
    },
    descriptor(s, i) {
      return { trackId: `webxr-hands-${i}`, kind: 'webxr-hands', schema: { id: SCHEMAS['webxr-hands'], version: 1 },
        source: { owner: s.owner, id: s.provider, sourceEpoch: s.sourceEpoch, trackEpoch: s.observationEpoch, sessionId: s.sessionId, providerVersion: null },
        capture: { stage: 'webxr-frame-joint-poses', fidelity: 'webxr-joint-pose' }, units: 'panel-metres:x-right,y-up,z-viewer',
        clock: { domain: 'webxr-page-performance-now-ms', mappings: [{ segment: 0, sourceOriginMs: 0, offsetOriginMs: 0, scale: 1, uncertaintyMs: null }] },
        initialState: { known: false }, bounds: { eventBytes: 65536, stateItems: 0, textBytes: 0 } };
    },
    observe: source => webxr.observe(source),
    record(e) {
      if (!e || e.kind === 'terminal') return e;
      if (e.kind === 'gap') return { kind: 'gap', sequence: e.sequence, throughSequence: e.throughSequence, sourceTimeMs: e.captureTimeMs };
      if (e.kind !== 'publication') return { kind: e.kind, sequence: e.sequence };
      return { kind: 'publication', sequence: e.sequence, sourceSequence: e.sequence, sourceTimeMs: e.captureTimeMs,
        data: { type: 'webxr-hands', sample: { sequence: e.sequence, captureTimeMs: e.captureTimeMs, frameEpoch: e.frameEpoch, hands: e.hands } },
        clocks: { captureMs: e.captureTimeMs, publishMs: null, arrivalMs: null }, origin: 'physical' };
    },
  };
}
