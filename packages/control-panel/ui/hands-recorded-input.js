/** Authenticated core consumer. No device, storage, RAF dependency or extension-side driver. */
export function createHandsRecordedInput({ view, request, onMode, paused, now = () => performance.now() }) {
  let target = null, closed = false, timer, lease = '', epoch = 0, track = null, receipt = null, release = null, clock = null, anchor = 0, at = 0, busy = false, releaseAcknowledged = false, readyEvidence = false, pauseRevision = 0, pausedConfirmed = paused();
  const fail = message => { throw new Error(message); };
  function position() { if (clock && clock.phase === 'playing' && !clock.paused) at = Math.max(at, Math.min(clock.frontierMs, clock.outMs, clock.positionMs + now() - anchor)); return at; }
  function freeze(positionMs) { at = positionMs; clock = null; view.recordedPosition?.(at); }
  function identity(tx) { return { targetId: tx.targetId, targetEpoch: tx.targetEpoch, consumerEpoch: tx.consumerEpoch, leaseId: tx.leaseId, timelineEpoch: tx.timelineEpoch, role: tx.role, sequence: tx.sequence, tracks: tx.tracks }; }
  function same(a, b) { return a && b && ['leaseId','timelineEpoch','role','sequence'].every(k => a[k] === b[k]); }
  async function apply(tx) {
    if (tx.targetId !== target.targetId || tx.targetEpoch !== target.targetEpoch || tx.consumerEpoch !== target.consumerEpoch || !Number.isSafeInteger(tx.timelineEpoch) || tx.timelineEpoch < epoch) fail('Retired Hands transaction');
    if (same(receipt, tx)) return receipt;
    if (tx.role === 'adopt') {
      if (lease || tx.trackDescriptors?.length !== 1 || tx.trackDescriptors[0].kind !== 'hands' || tx.trackDescriptors[0].schema !== 'provider-hands-v1' || tx.trackDescriptors[0].mode !== 'raw') fail('Hands requires one representable provider track');
      lease = tx.leaseId; epoch = tx.timelineEpoch; track = tx.trackDescriptors[0]; onMode(true); freeze(tx.positionMs); view.beginRecorded(tx.positionMs, `${lease}/${epoch}`);
    } else {
      if (!lease && tx.role === 'control' && tx.action === 'release') { lease = tx.leaseId; epoch = tx.timelineEpoch; }
      if (!lease || tx.leaseId !== lease || tx.timelineEpoch !== epoch && !(tx.role === 'control' && ['release','seek','range'].includes(tx.action) && tx.timelineEpoch > epoch)) fail('Retired Hands lease');
      if (tx.role === 'consume') { view.consumeRecorded(tx.event, track, !!tx.silent); if (!tx.silent) freeze(tx.event.offsetMs); }
      else if (tx.role === 'control') {
        if (tx.action === 'release') { epoch = tx.timelineEpoch; freeze(tx.positionMs); view.releaseRecorded(); release = identity(tx); releaseAcknowledged = false; readyEvidence = false; onMode(false); }
        else if (tx.action === 'seek' || tx.action === 'range') { epoch = tx.timelineEpoch; freeze(tx.positionMs); view.beginRecorded(tx.positionMs, `${lease}/${epoch}`); }
        else if (tx.action === 'reconstructionComplete') { freeze(tx.positionMs); view.completeRecorded(); }
        else if (tx.action === 'pause' || tx.action === 'resume') { freeze(tx.positionMs); view.recordedPause(tx.action === 'pause'); }
        else fail('Unknown Hands control');
      } else fail('Unknown Hands transaction');
    }
    receipt = { ...identity(tx), ...(tx.event ? { trackId: tx.event.trackId, clipSequence: tx.event.clipSequence, trackSequence: tx.event.trackSequence, trackState: tx.event.data.type === 'gap' ? 'gap' : 'ready' } : {}), ...(tx.action === 'release' ? { resynced: false } : {}) };
    return receipt;
  }
  async function poll() {
    if (closed) return;
    try {
      const next = await request('/recorded/next', {}); if (closed) return;
      if (next.target.consumerEpoch !== target.consumerEpoch) fail('Hands consumer changed');
      const snapshot = next.clock;
      if (snapshot && snapshot.leaseId === lease && snapshot.timelineEpoch === epoch && !release) { position(); clock = snapshot; anchor = now(); at = Math.max(at, snapshot.positionMs); view.recordedPosition(position()); }
      for (const tx of next.requests) { const ack = await apply(tx); if (closed) return; await request('/recorded/ack', { ack }); if (tx.action === 'release') { releaseAcknowledged = true; if (readyEvidence) await liveResync(); } }
    } catch (error) {
      if (!closed) { close(); void request('/recorded/retire', {}).catch(() => {}); }
      return;
    }
    if (!closed) timer = setTimeout(poll, 25);
  }
  async function liveResync() {
    readyEvidence = true;
    if (!release || !releaseAcknowledged || busy || closed || paused() || pausedConfirmed) return; busy = true;
    try { await request('/recorded/resync', { ack: release }); release = null; lease = ''; epoch = 0; receipt = null; track = null; readyEvidence = false; } finally { busy = false; }
  }
  function close() { if (closed) return; closed = true; clearTimeout(timer); clock = null; view.releaseRecorded?.(); onMode(false); }
  view.setRecordedClock?.(position);
  return {
    async start() { target = await request('/recorded/register', { version: 1, hands: 1, stateRecords: 1, paused: paused() }); if (!closed) void poll(); },
    position,
    async setPaused(value) { readyEvidence = false; const revision = ++pauseRevision; if (!closed && target) { await request('/recorded/pause', { paused: value }); if (revision === pauseRevision) { pausedConfirmed = value; if (readyEvidence) await liveResync(); } } },
    liveResync,
    get waiting() { return !!release; }, close,
  };
}
