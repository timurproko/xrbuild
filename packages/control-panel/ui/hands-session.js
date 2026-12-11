import { createSessionClock, sessionPacket, SESSION_BOUNDS } from './hands-session-wire.js';
import { createHandsRecordedInput } from './hands-recorded-input.js';
/** One owning page. Socket credit is returned only at the actual consumer frame boundary. */
export function createHandsSession({ view, replaying = () => false, onStatus = () => {}, fetcher = fetch, Socket = WebSocket, now = () => performance.now(), decode, frame = requestAnimationFrame, cancel = cancelAnimationFrame, requestTimeoutMs = 16000, storage, reloading = globalThis.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'reload' }) {
  let capability = '', bootstrapPromise = null, current = null, disposed = false, generation = 0, raf = 0;
  const raw = new Set(), lifecycle = new Set();
  const documentId = crypto.randomUUID(), storageKey = 'xrb-hands-page-continuity-v1';
  let continuity = '', firstBootstrap = true;
  try { if (!globalThis.window || window.top === window) storage ??= globalThis.sessionStorage; continuity = storage?.getItem(storageKey) || ''; } catch { /* Memory-only renewal still works if tab storage is unavailable. */ }
  const notify = value => { onStatus(value); for (const listener of lifecycle) listener(value); };
  async function request(action = '', body, renew = true) {
    const sentCapability = capability;
    const controller = new AbortController(); let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Hands control request timed out; checking owned cleanup')); }, action === '' ? Math.max(35000, requestTimeoutMs) : requestTimeoutMs); });
    let response, value;
    try {
      ({ response, value } = await Promise.race([(async () => {
        const response = await fetcher('/api/hands/session' + action, { signal: controller.signal, method: body ? 'POST' : 'GET', cache: 'no-store', mode: 'same-origin', redirect: 'error', headers: { 'x-xrb-hands': '1', ...(body ? { 'content-type': 'application/json' } : {}), ...(sentCapability ? { authorization: `Bearer ${sentCapability}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
        return { response, value: await response.json() };
      })(), timeout]));
    } finally { clearTimeout(timer); }
    if (!response.ok) {
      if (action !== '/bootstrap' && value.details?.code === 'hands-page-capability-expired') {
        // A delayed response for an old credential cannot retire a newer session/credential.
        if (sentCapability && sentCapability === capability) {
          if (current) { generation++; current.unresolved = true; current.reason = 'Hands page authorization expired. Press Start again after cleanup.'; retire(current, current.reason); }
          capability = '';
        }
        if (renew && !disposed) {
          await bootstrap();
          // Only retry a read; never replay Start/Stop/ACK/heartbeat under a different owner.
          if (action === '/status') return request(action, body, false);
        }
      }
      const error = new Error(value.error || 'Hands session request failed'); error.code = value.details?.code ?? value.code; error.status = response.status; throw error;
    }
    return value;
  }
  async function bootstrap() {
    if (capability || disposed) return;
    const work = bootstrapPromise ??= (async () => {
      const b = await request('/bootstrap', { document: documentId, continuity, reload: firstBootstrap && reloading });
      firstBootstrap = false;
      if (!disposed) {
        capability = b.capability; continuity = b.continuity || continuity;
        try { if (continuity) storage?.setItem(storageKey, continuity); } catch { /* Never persist credentials in a profile as fallback. */ }
        if (current?.retired && !b.busy) complete(current, b);
      }
    })();
    try { await work; } finally { if (bootstrapPromise === work) bootstrapPromise = null; }
  }
  function retire(s, reason = '') {
    if (!s || current !== s || s.retired) return;
    s.retired = true; s.pending = null; view.setFrozen?.(false); s.replay?.close(); clearInterval(s.health); clearInterval(s.heartbeat); clearInterval(s.pingTimer); clearTimeout(s.syncTimer); clearTimeout(s.freshness); s.socket?.close(); view.clearSession();
    for (const listener of lifecycle) listener({ phase: 'retired', reason, epoch: s.epoch, sessionId: s.sessionId });
    onStatus({ phase: reason ? 'failed' : 'stopping', reason, epoch: s.epoch, sessionId: s.sessionId });
  }
  function complete(s, result = {}) {
    if (current !== s) return;
    current = null; // Terminal listeners must observe cleared local stopping flags.
    if (!disposed) notify({ phase: result.reason || s.reason ? 'failed' : 'stopped', reason: result.reason || s.reason || '', diagnostic: result.diagnostic || s.diagnostic || '', epoch: s.epoch, sessionId: s.sessionId, busy: false });
  }
  async function stop(reason = '') {
    generation++; const s = current; if (!s) return;
    s.reason ||= reason;
    if (s.stopPromise) return s.stopPromise;
    retire(s, reason); s.unresolved = false;
    return s.stopPromise = (async () => {
      try {
        if (!s.sessionId) {
          const status = await request('/status', {});
          if (status.owns) s.sessionId = status.sessionId;
          else if (s.startRequest) s.sessionId = (await s.startRequest).sessionId;
          else { complete(s, status); return; }
        }
        const result = await request('/stop', { sessionId: s.sessionId, reason: s.reason || '' });
        if (result.busy === true && result.sessionId === s.sessionId) throw new Error(result.reason || 'Owned provider is still draining');
        complete(s, result);
      } catch (error) {
        try {
          const status = await request('/status', {});
          if (status.owns && !s.sessionId) s.sessionId = status.sessionId;
          if (!status.busy || status.sessionId !== s.sessionId) { complete(s, { ...status, reason: s.reason || error.message }); return; }
          // Capability rotation/reload can retire ownership while its cancelled worker is still draining.
          // Retry the authorized stale-session recovery route, never Stop a different live page.
          if (!status.owns && status.cleanupPending) {
            const recovered = await request('/recover', { sessionId: s.sessionId });
            if (!recovered.busy || recovered.sessionId !== s.sessionId) { complete(s, recovered); return; }
          }
        } catch { /* Never equate a missing reply with released cameras. */ }
        if (current === s) { s.unresolved = true; if (!disposed) notify({ phase: 'failed', cleanupPending: true, reason: s.reason || error.message, diagnostic: s.diagnostic || '' }); }
      }
    })().finally(() => { if (current === s) s.stopPromise = null; });
  }
  async function applyProfile(s, envelope) {
    if (!envelope || s.retired || current !== s || envelope.runId !== s.sessionId || !Number.isSafeInteger(envelope.sequence)) return false;
    if (envelope.sequence < s.profileSequence) return true;
    // One applying snapshot plus one newest replacement, never an autosave FIFO.
    if (!s.nextProfile || envelope.sequence >= s.nextProfile.sequence) s.nextProfile = envelope;
    if (!s.profileWork) s.profileWork = (async () => {
      while (s.nextProfile && !s.retired && current === s) {
        const expected = s.nextProfile; s.nextProfile = null;
        if (expected.sequence > s.profileSequence) {
          const applied = await view.setProfile(expected.profile, { isCurrent: () => !s.retired && current === s && (!s.nextProfile || s.nextProfile.sequence <= expected.sequence), correction: expected.correction });
          if (s.retired || current !== s) return false;
          if (!applied) { if (s.nextProfile) continue; return false; }
          s.profileSequence = expected.sequence;
        }
        if (expected.sequence === s.profileSequence) {
          const state = view.correctionState ?? { state: 'failed', reason: 'Rebuild the SDK to use correction' };
          const profile = expected.correction ? { ...expected, correction: { version: 1, key: expected.correction.key, generation: expected.sequence, state: state.state, reason: state.reason ?? '', ...(state.status ? { status: state.status } : {}) } } : expected;
          await request('/ack', { sessionId: s.sessionId, profile });
        }
      }
      return !s.retired && s.profileSequence >= 0;
    })().finally(() => { s.profileWork = null; });
    return s.profileWork;
  }
  async function start(selection) {
    if (disposed || current) throw new Error('Stop the active Hands session first');
    if (!view || replaying() || view.replaying || view.active) throw new Error('Stop replay and wait for the 3D view before Start');
    const ownGeneration = ++generation;
    await bootstrap(); if (disposed || ownGeneration !== generation) return;
    // Renew an idle page before allocating a Start context; renewal never starts capture by itself.
    await request('/status', {}); if (disposed || ownGeneration !== generation) return;
    const s = { sessionId: null, epoch: null, retired: false, profileSequence: -1, clock: createSessionClock({ now }), pending: null, lastFresh: null, accepted: 0, dropped: 0, rejected: 0, times: [], pings: new Set() };
    current = s; notify({ phase: 'starting' });
    // Status polling also binds heartbeat during slow native create/start; the id is not known until this read.
    let polling = false;
    s.heartbeat = setInterval(async () => {
      if (s.retired || polling) return; polling = true;
      try {
        let status = await request('/status', {});
        if (s.retired || current !== s) return;
        if (status.owns) { s.sessionId ??= status.sessionId; status = await request('/heartbeat', { sessionId: s.sessionId }); }
        if (s.retired || current !== s) return;
        s.diagnostic = status.diagnostic || s.diagnostic;
        if (status.owns && status.sessionId === s.sessionId && view.active && Object.hasOwn(status, 'handMeshRuntime')) view.setMeshRuntime?.(status.handMeshRuntime);
        if (s.sessionId && (!status.owns || status.sessionId !== s.sessionId || ['failed', 'stopped'].includes(status.phase))) { void stop(status.reason || 'Provider session ended'); return; }
        if (status.profile && s.sessionId) { try { await applyProfile(s, status.profile); } catch { /* Persistence and actual SDK delivery remain separate; keep the last valid snapshot. */ } }
      } catch (error) { if (!s.retired && current === s) void stop(error.message); } finally { polling = false; }
    }, 1000);
    try {
      const result = await (s.startRequest = request('', selection));
      if (s.retired || disposed || ownGeneration !== generation) { if (result.sessionId) { s.sessionId = result.sessionId; await request('/stop', { sessionId: result.sessionId }); } return; }
      Object.assign(s, { sessionId: result.sessionId, epoch: result.epoch, source: result.source });
      if (!await applyProfile(s, result.profile) && !s.retired) throw new Error('Initial hand profile was not applied');
      if (s.retired || disposed) return;
      if (!view.beginSession({ epoch: s.epoch, source: s.source })) throw new Error('Hand viewport did not accept its session');
      if (Object.hasOwn(result, 'handMeshRuntime')) view.setMeshRuntime?.(result.handMeshRuntime);
      const socket = new Socket(result.url); s.socket = socket; s.consumerStarted = s.lastHealthy = now(); socket.binaryType = 'arraybuffer';
      const ping = () => { if (!s.retired && socket.readyState === 1) { const p0 = now(); s.pings.add(p0); if (s.pings.size > 8) s.pings.delete(s.pings.values().next().value); const data = new ArrayBuffer(9), v = new DataView(data); v.setUint8(0, 111); v.setFloat64(1, p0, true); socket.send(data); } };
      socket.onopen = () => { if (s.retired) { socket.close(); return; } socket.send(new TextEncoder().encode(result.observer)); result.observer = ''; ping(); s.pingTimer = setInterval(ping, 2000); };
      s.syncTimer = setTimeout(() => { if (!s.clock.mapping) void stop('Cannot synchronize provider clock'); }, 2000);
      socket.onmessage = event => {
        if (s.retired || current !== s) return;
        try { const message = sessionPacket(event.data, s.epoch, decode); if (message.type === 'clock') { if (!s.pings.delete(message.clocks[0])) throw new Error('Unsolicited clock reply'); s.clock.sample(message.clocks); } else { if (s.pending) throw new Error('Provider violated frame credit'); s.pending = message; s.maxSeen = Math.max(s.maxSeen ?? 0, message.sequence); } drainMuted(s); }
        catch (error) { s.rejected++; void stop(error.message); }
      };
      socket.onerror = () => { if (!s.retired && current === s) void stop('Provider transport failed'); };
      socket.onclose = () => { if (!s.retired) void stop('Provider transport disconnected'); };
      s.health = setInterval(() => { if (!s.retired && (s.muted || s.paused)) { drainMuted(s); if (now() - s.lastHealthy > 10000) void stop('Provider stopped publishing healthy input'); } }, 50);
      if (view.recordedSupport) {
        s.replay = createHandsRecordedInput({ view, now, paused: () => !!s.paused,
          request: (action, body) => request(action, { ...body, sessionId: s.sessionId, epoch: s.epoch }),
          onMode(muted) { discardPending(s); s.muted = muted; clearTimeout(s.freshness); if (!muted) liveBarrier(s); } });
        try { await s.replay.start(); } catch { s.replay.close(); s.replay = null; }
      }
      notify({ phase: 'waiting', source: s.source, epoch: s.epoch, sessionId: s.sessionId });
    } catch (error) { if (!s.retired) await stop(error.message); throw error; }
  }
  function discardPending(s) { const event = s.pending; if (!event || !s.socket || s.socket.readyState !== 1) return; s.pending = null; const ack = new ArrayBuffer(5), v = new DataView(ack); v.setUint8(0, 110); v.setUint32(1, event.transportSequence, true); s.socket.send(ack); }
  function liveBarrier(s) { discardPending(s); s.liveFloor = now(); s.sequenceFloor = s.maxSeen ?? 0; s.returning = true; s.lastFresh = null; s.stale = false; clearTimeout(s.freshness); }
  function drainMuted(s) {
    if (s.retired || current !== s || !(s.muted || s.paused) || !s.pending || !s.clock.mapping) return;
    try { if (s.clock.admit(s.pending) !== null) s.lastHealthy = now(); discardPending(s); } catch (error) { void stop(error.message); }
  }
  function tick() {
    const s = current;
    if (s && !s.retired && s.socket) {
      if (s.muted || s.paused) drainMuted(s);
      else if (s.pending && s.clock.mapping) {
        const event = s.pending; s.pending = null;
        try {
          const mapped = s.clock.admit(event);
          if (mapped !== null) s.lastHealthy = now();
          if (mapped !== null && (!s.returning || !event.filtered && event.sequence > s.sequenceFloor && mapped - s.clock.mapping.uncertainty > s.liveFloor)) {
            // Each subscriber gets its own packet/frame, before shared profile ingress mutates nothing.
            const sample = { epoch: s.epoch, sequence: event.sequence, captureTimeMs: event.frame.captureTimeMs, publishTimeMs: event.frame.hostTimeMs, packet: event.packet, frame: event.frame };
            if (!event.filtered) for (const listener of raw) listener({ ...sample, packet: sample.packet.slice(), frame: structuredClone(sample.frame) });
            if (view.pushFrame({ epoch: s.epoch, sequence: event.sequence, frame: event.frame, capturePageMs: mapped, mappingUncertaintyMs: s.clock.mapping?.uncertainty ?? null })) {
              if (s.returning) { s.returning = false; void s.replay?.liveResync().catch(() => { if (!s.retired) void stop('Live input resynchronization failed'); }); }
              s.dropped += Math.max(0, event.sequence - (s.lastSequence ?? event.sequence) - 1); s.lastSequence = event.sequence; if (!event.filtered) s.accepted++; s.lastFresh = now(); s.capture = mapped; s.hands = event.frame.hands.length; s.reportedHz = event.frame.trackingHz; if (!event.filtered || s.hands > 0) s.times.push(now()); s.filtered = event.filtered; s.stale = false;
              clearTimeout(s.freshness); s.freshness = setTimeout(() => { if (!s.retired && current === s) { s.stale = true; view.clearHands(); notify({ phase: 'stalled', epoch: s.epoch, sessionId: s.sessionId, trackingFps: null, frameAgeMs: null }); } }, SESSION_BOUNDS.age);
            } else s.rejected++;
          } else { s.rejected++; if (!s.returning) { view.clearHands(); s.stale = true; } }
          const ack = new ArrayBuffer(5), v = new DataView(ack); v.setUint8(0, 110); v.setUint32(1, event.transportSequence, true); s.socket.send(ack);
        } catch (error) { void stop(error.message); }
      }
      if (!s.retired && s.muted) notify({ phase: s.paused ? 'paused' : 'replay', source: s.source, epoch: s.epoch, sessionId: s.sessionId, trackingFps: null, frameAgeMs: null });
      else if (!s.retired && s.paused) notify({ phase: 'paused', source: s.source, epoch: s.epoch, sessionId: s.sessionId, diagnostic: s.diagnostic || '', trackingFps: null, frameAgeMs: null });
      else if (!s.retired) {
        const at = now();
        if (s.socket && at - s.lastHealthy > 10000) { void stop('Tracking stalled: no fresh usable provider frames for 10 seconds (callback, transport or capture age)'); }
        s.times = s.times.filter(t => at - t <= 1000);
        if (s.lastFresh !== null && at - s.lastFresh > SESSION_BOUNDS.age && !s.stale) { s.stale = true; view.clearHands(); }
        notify({ phase: s.lastFresh === null ? 'waiting' : s.stale ? 'stalled' : s.hands ? 'running' : 'no-hands', source: s.source, epoch: s.epoch, sessionId: s.sessionId,
          diagnostic: s.diagnostic || '', filtered: !!s.filtered, trackingFps: s.lastFresh !== null && !s.stale && (!s.filtered || s.hands > 0) ? s.times.length : null, frameAgeMs: s.lastFresh !== null && !s.stale ? Math.max(0, at - s.capture) : null, uncertaintyMs: s.clock.mapping?.uncertainty ?? null, reportedHz: s.reportedHz ?? null, dropped: s.dropped, rejected: s.rejected });
      }
    }
    if (!disposed) raf = frame(tick);
  }
  raf = frame(tick);
  return {
    start, stop,
    async recover(sessionId) { await bootstrap(); const s = current, ownGeneration = generation; const result = await request('/recover', { sessionId }); if (s?.retired && current === s && ownGeneration === generation && !result.busy) complete(s, result); return result; },
    async refreshProfile() { const s = current; if (!s || s.retired) return; const status = await request('/status', {}); if (!s.retired && current === s && status.owns && status.sessionId === s.sessionId && status.profile) await applyProfile(s, status.profile); },
    async status() { await bootstrap(); const s = current, ownGeneration = generation; const status = await request('/status', {}); if (s?.retired && current === s && ownGeneration === generation && (!status.busy || status.sessionId !== s.sessionId)) complete(s, status); return status; },
    get active() { return !!current && !current.retired; },
    get paused() { return !!current?.paused && !current.retired; },
    /** Freezes the preview on its last hands while the session keeps acquiring; Resume draws live frames again. */
    setPaused(value) { const s = current; if (!s || s.retired) return; s.paused = !!value; clearTimeout(s.freshness); view.setFrozen?.(s.paused); if (!s.paused) liveBarrier(s); void s.replay?.setPaused(s.paused).catch(() => { if (!s.retired) void stop('Hands Pause delivery failed'); }); },
    get stopping() { return !!current?.retired && !current.unresolved; },
    get blocked() { return !!current?.unresolved; },
    recordingSource() { const s = current; return s && !s.retired && s.accepted && view.profile ? { kind: 'xrbuild-hand-session', version: 1, source: { owner: s.source.owner, id: s.source.id, ...(s.source.version ? { version: s.source.version } : {}) }, sessionId: s.sessionId, epoch: s.epoch, profile: view.profile, frameSpace: 'panel-metres', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms', axes: 'x-right,y-up,z-viewer' } : null; },
    subscribeRawFrames(listener) { raw.add(listener); return () => raw.delete(listener); },
    subscribeLifecycle(listener) { lifecycle.add(listener); return () => lifecycle.delete(listener); },
    dispose() { disposed = true; cancel(raf); void stop(); raw.clear(); lifecycle.clear(); },
  };
}
