import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { playbackNormalizer } from './playback-normalize.mjs';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
// Immediately preceding finite double: the reader's inclusive checkpoint lookup must stay strictly before P.
const before = p => { const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, p); v.setBigUint64(0, v.getBigUint64(0) - 1n); return v.getFloat64(0); };
const superseded = () => Object.assign(Error('Playback request superseded'), { superseded: true });
/** Backend orchestration only: no parsing/indexing, provider control, renderer or per-track payload queues. */
export class RecordingPlayback {
  constructor({ api, library, capability, openRecording, signal, currentTarget, now = () => performance.now() }) {
    Object.assign(this, { api, library, capability, openRecording, signal, currentTarget, now });
    this.verified = new Map(); this.selected = null; this.reader = null; this.iterator = null; this.readWork = null; this.pump = null; this.lease = null;
    this.generation = 0; this.revision = 0; this.commands = Promise.resolve(); this.executing = 0; this.opening = false; this.closed = false;
    this.positionMs = 0; this.reason = ''; this.rangeDraft = null; this.lastIntegrity = null; this.lastAdmitted = []; this.lastUnsupported = []; this.metrics = { pending: 0, lookahead: 0, maxPending: 0, maxLookahead: 0, reader: null };
    this.timer = setInterval(() => { if (!this.closed && !this.executing && this.lease) this.observe(); }, 25); this.timer.unref();
  }
  get activeId() { return this.reader || this.lease || this.opening ? this.selected?.id ?? null : null; }
  get busy() { return !!this.activeId || this.executing > 0; }
  check(generation) { if (this.closed || this.signal?.aborted || generation !== this.generation) throw superseded(); }
  core() { if (this.lease) { const next = this.capability.state(this.lease.leaseId); if (next.revision !== this.lease.revision || next.positionMs !== this.lease.positionMs) this.revision++; this.lease = next; this.positionMs = this.lease.positionMs; this.lastIntegrity = this.lease.integrity; this.lastAdmitted = this.lease.admitted; this.lastUnsupported = this.lease.unsupported; } return this.lease; }
  state() {
    const s = this.lease;
    return { revision: this.revision, selected: this.selected, phase: s?.phase ?? 'realtime', busy: this.busy,
      positionMs: this.positionMs, inMs: s?.inMs ?? (this.selected?.in ?? 0) * 1000, outMs: s?.outMs ?? Math.min(this.lastIntegrity?.endMs ?? Infinity, (this.selected?.out ?? 0) * 1000),
      durationMs: s?.durationMs ?? this.lastIntegrity?.endMs ?? (this.selected?.duration ?? 0) * 1000, paused: s?.paused ?? this.currentTarget()?.paused ?? false,
      integrity: s?.integrity ?? this.lastIntegrity, admitted: s?.admitted ?? this.lastAdmitted, unsupported: s?.unsupported ?? this.lastUnsupported, reason: this.reason || s?.reason || '', metrics: { ...this.metrics, readerOpen: !!this.reader, iteratorOpen: !!this.iterator, readPending: !!this.readWork, commandQueue: this.queued ?? 0 } };
  }
  metadataChanged(value) {
    if (this.activeId || !this.selected) return;
    if (value.deleted === this.selected.id) { this.selected = null; this.positionMs = 0; this.lastIntegrity = null; this.lastAdmitted = []; this.lastUnsupported = []; this.revision++; }
    else if (value.id === this.selected.id) { this.selected = value; this.positionMs = Math.max(value.in * 1000, Math.min(value.out * 1000, this.positionMs)); this.revision++; }
  }
  dispatch(action, body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Promise.reject(Error('Playback operation requires an object'));
    if (this.closed || this.signal?.aborted) return Promise.reject(Error('Playback owner retired'));
    for (const k of ['id','revision']) if (body[k] !== undefined && (typeof body[k] !== 'string' || body[k].length > 160)) return Promise.reject(Error('Invalid playback identity'));
    for (const k of ['positionMs','in','out']) if (body[k] !== undefined && !Number.isFinite(body[k])) return Promise.reject(Error('Invalid playback position'));
    body = Object.fromEntries(['id','revision','positionMs','in','out'].filter(k => Object.hasOwn(body, k)).map(k => [k, body[k]]));
    if (action === 'stop' && this.stoppingWork) { ++this.generation; return this.stoppingWork; }
    if ((this.queued ?? 0) >= 16 && action !== 'stop') return Promise.reject(Error('Playback command bound'));
    if (action === 'play' && this.lease && !this.opening || action === 'select' && this.selected?.id === body.id && this.selected?.revision === body.revision) return Promise.resolve(this.state());
    const generation = ++this.generation; this.queued = (this.queued ?? 0) + 1;
    const work = this.commands.then(async () => {
      if (action !== 'stop' && generation !== this.generation) return this.state();
      this.executing++;
      try {
        if (action === 'stop') await this.stopOwned();
        else if (action === 'select') {
          await this.stopOwned(); this.check(generation); if (this.lease) throw Error('Waiting for live input resynchronization');
          const entry = await this.library.entry(body.id); this.check(generation); if (entry.revision !== body.revision) throw Error('Recording changed; reload before playback');
          this.selected = entry; this.positionMs = entry.in * 1000; this.reason = ''; this.rangeDraft = null; this.lastIntegrity = null; this.lastAdmitted = []; this.lastUnsupported = [];
        } else {
          if (!this.selected || body.id !== this.selected.id || body.revision !== this.selected.revision) throw Error('Recording selection changed; reload');
          if (action === 'play') await this.start(generation);
          else if (action === 'seek') {
            const s = this.core(), inMs = s?.inMs ?? this.selected.in * 1000, outMs = s?.outMs ?? this.selected.out * 1000;
            if (!Number.isFinite(body.positionMs) || body.positionMs < inMs || body.positionMs > outMs) throw Error('Playback position is outside the range');
            if (s) await this.reset(generation, 'seek', body.positionMs, inMs, outMs); else this.positionMs = body.positionMs;
          } else if (action === 'range') {
            if (![body.in, body.out].every(Number.isFinite) || body.in < 0 || body.in >= body.out || body.out > this.selected.duration) throw Error('Invalid recording range');
            if (this.lease) {
              const position = Math.max(body.in * 1000, Math.min(body.out * 1000, this.core().positionMs));
              await this.reset(generation, 'range', position, body.in * 1000, Math.min(this.lease.durationMs, body.out * 1000));
              this.rangeDraft = { in: body.in, out: body.out }; this.selected = { ...this.selected, ...this.rangeDraft };
            } else { this.selected = await this.library.edit('range', body); this.positionMs = Math.max(body.in * 1000, Math.min(body.out * 1000, this.positionMs)); }
          } else throw Error('Unknown playback operation');
        }
      } catch (error) {
        if (!error.superseded) { this.reason = String(error.message).slice(0, 160); if (this.reader || this.lease) await this.stopOwned(); throw error; }
      } finally { this.executing--; this.revision++; }
      return this.state();
    });
    const result = work.finally(() => { this.queued--; if (action === 'stop') this.stoppingWork = null; });
    if (action === 'stop') this.stoppingWork = result;
    this.commands = result.catch(() => {}); return result;
  }
  async settleIterator() {
    // Never queue return/another next/checkpoint/close behind an unsettled reader next.
    if (this.readWork) await this.readWork.catch(() => {});
    const iterator = this.iterator; this.iterator = null;
    if (iterator) await iterator.return?.(); this.metrics.lookahead = 0;
  }
  async next(generation) {
    this.check(generation); const iterator = this.iterator; if (!iterator || this.readWork) throw Error('Playback reader concurrency');
    const work = iterator.next(); this.readWork = work;
    let result; try { result = await work; } finally { if (this.readWork === work) this.readWork = null; }
    this.check(generation);
    if (result.done) return null;
    const event = this.normalizer.event(result.value);
    const timing = this.reader.frontiers?.();
    if (this.frontierMode && !timing && new Set(this.normalizer.tracks.filter(t => this.normalizer.admitted.includes(t.trackId)).map(t => t.kind)).size > 1) throw Error('Mixed playback requires reader timing frontiers');
    return { event, ...(this.frontierMode ? { inputOffsets: this.normalizer.frontiers(timing ?? { [event.trackId]: event.offsetMs }) } : {}) };
  }
  async peek(generation, positionMs, outMs) {
    await this.settleIterator(); this.check(generation);
    this.iterator = this.reader.events({ trackIds: this.normalizer.admitted, fromMs: positionMs, toMs: outMs })[Symbol.asyncIterator]();
    try {
      const first = await this.next(generation);
      return { firstOffsetMs: first?.event.offsetMs ?? null, ...(this.frontierMode ? { firstInputOffsets: first?.inputOffsets ?? {} } : {}) };
    } finally { await this.settleIterator(); }
  }
  async start(generation) {
    const target = this.currentTarget(); if (!target) throw Error('Start one supported running input target first');
    // Commands are serialized: this preflight owns all installed IO/lease resources until
    // reconstruction commits them to the pump. Even supersession must await that cleanup.
    let committed = false;
    this.opening = true; this.reason = '';
    try {
      // The library lock makes revision verification and active pin publication atomic with edits.
      await this.library.locked(async () => {
        const entry = await this.library.entry(this.selected.id); this.check(generation);
        if (entry.revision !== this.selected.revision) throw Error('Recording changed; reload before playback');
        this.selected = entry;
      }, false, this.selected.id);
      // The target is fixed before the file is opened so the open's one pass can judge every admitted event as it is parsed.
      // A file whose bytes were judged for this target before (same file identity and hash) is not judged again.
      const raw = this.library.rawFile(this.selected), stat = await fs.lstat(raw);
      const verifiedKey = [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, JSON.stringify([target.supported, target.stateRecords, target.inputFrontiers, target.kindResults])].join(':');
      let refusal = null, seen = 0;
      const observe = this.verified.has(verifiedKey) ? undefined : track => {
        let single = null; try { single = playbackNormalizer(this.api, { tracks: [track] }, target); } catch { /* an unsupported track has no events to judge; the whole-file normalizer below refuses what must be refused */ }
        return record => { seen++; if (single && !refusal) { try { single.judge(record); } catch (error) { refusal = error; } } };
      };
      this.reader = await this.openRecording(raw, { observe }); this.readerClose = null; this.pinnedHash = this.reader.hash; this.check(generation);
      const h = this.reader.header;
      if (h.id !== this.selected.id || (this.selected.sha256 && this.reader.hash !== this.selected.sha256) || !/^[a-f0-9]{64}$/.test(this.reader.hash) || Math.abs(h.durationMs - this.selected.duration * 1000) > .000001 || this.selected.out * 1000 > h.durationMs + .000001) throw Error('Recording metadata does not match the verified file');
      this.normalizer = playbackNormalizer(this.api, this.reader, target); this.frontierMode = target.inputFrontiers === 1; this.metrics.reader = this.reader.stats;
      // Every admitted normalized envelope is verified before input is gated. The open's pass did it when it honoured
      // `observe`; a reader that did not (it judged fewer events than it holds) gets the separate bounded pass instead.
      if (this.verified.get(verifiedKey) !== this.reader.hash) {
        if (observe && seen === this.reader.stats.events) { if (refusal) throw refusal; }
        else { this.iterator = this.reader.events({ trackIds: this.normalizer.admitted })[Symbol.asyncIterator](); while (await this.next(generation)) {} await this.settleIterator(); }
        this.check(generation);
        this.verified.set(verifiedKey, this.reader.hash); if (this.verified.size > 32) this.verified.delete(this.verified.keys().next().value);
      }
      const current = await this.library.entry(this.selected.id); this.check(generation); if (current.revision !== this.selected.revision) throw Error('Recording changed; reload before playback');
      const inMs = this.selected.in * 1000, outMs = Math.min(h.durationMs, this.selected.out * 1000);
      const positionMs = this.positionMs >= outMs ? inMs : Math.max(inMs, this.positionMs), first = await this.peek(generation, positionMs, outMs);
      this.check(generation); this.lease = await this.capability.adopt({ requestId: randomUUID(), targetId: target.targetId, targetEpoch: target.targetEpoch, consumerEpoch: target.consumerEpoch,
        clipId: h.id, tracks: this.normalizer.tracks, durationMs: h.durationMs, inMs, outMs, positionMs, ...first,
        integrity: { complete: h.complete, endMs: h.integrity.endMs, reason: h.integrity.reason } });
      this.core(); this.check(generation); await this.reconstruct(generation, positionMs, outMs);
      committed = true;
    } finally {
      try { if (!committed) await this.stopOwned(); }
      finally { this.opening = false; }
    }
  }
  async control(action, fields = {}, generation) {
    const deadline = this.now() + 5000;
    for (;;) {
      if (generation !== undefined) this.check(generation);
      const s = this.core(); if (!s) return null;
      try {
        const next = await this.capability.control({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, commandId: s.commandId + 1, action, ...fields });
        this.lease = next; this.positionMs = next.positionMs; this.revision++; return next;
      } catch (error) {
        // Explicit pre-application refusal while the target's Pause ACK owns the control slot, not an uncertain ACK.
        if (error.code !== 'control-order' || action === 'release' || this.now() >= deadline || !['reconstructing','playing','paused','buffering'].includes(this.core().phase)) throw error;
        await delay(10);
      }
    }
  }
  async reset(generation, action, positionMs, inMs, outMs) {
    await this.settleIterator(); this.check(generation);
    if (this.readerClose) await this.readerClose; this.check(generation);
    if (!this.reader) { this.reader = await this.openRecording(this.library.rawFile(this.selected)); this.readerClose = null; if (this.reader.hash !== this.pinnedHash) throw Error('Recording changed while pinned'); this.check(generation); }
    const checkpoints = [];
    for (const trackId of this.normalizer.admitted) { const checkpoint = await this.historyCheckpoint(trackId, positionMs); this.check(generation); checkpoints.push({ trackId, state: checkpoint.state }); }
    const first = await this.peek(generation, positionMs, outMs);
    this.check(generation); await this.control(action, { positionMs, inMs, outMs, ...first, checkpoints }, generation);
    if (this.pump) await this.pump.catch(() => {}); this.check(generation);
    await this.reconstruct(generation, positionMs, outMs);
  }
  /** Each registered policy owns its checkpoint semantics, not the scheduler. */
  async historyCheckpoint(trackId, positionMs) {
    if (this.normalizer.plans.get(trackId).checkpoint !== 'strict-before') return this.reader.checkpoint(trackId, positionMs);
    if (positionMs <= 0) return { offsetMs: 0, state: this.reader.tracks.find(t => t.trackId === trackId).initialState };
    return this.reader.checkpoint(trackId, before(positionMs));
  }
  async reconstruct(generation, positionMs, outMs) {
    await this.settleIterator(); this.check(generation);
    const plans = new Map();
    for (const trackId of this.normalizer.admitted) {
      const policy = this.normalizer.plans.get(trackId);
      const fromMs = policy.windowMs === null ? (await this.historyCheckpoint(trackId, positionMs)).offsetMs : Math.max(0, positionMs - policy.windowMs);
      this.check(generation); plans.set(trackId, { policy, fromMs, count: 0 });
    }
    // Iterate once in global order, but admit only each policy's own causal history.
    const fromMs = Math.min(positionMs, ...[...plans.values()].map(p => p.fromMs));
    this.iterator = this.reader.events({ trackIds: this.normalizer.admitted, fromMs, toMs: positionMs })[Symbol.asyncIterator]();
    const deadline = this.now() + 5000;
    try {
      for (;;) {
        const item = await this.next(generation); if (!item) break;
        const event = item.event, plan = plans.get(event.trackId);
        if (this.now() > deadline) throw Error(plan.policy.error);
        if (event.offsetMs < plan.fromMs) continue;
        if (plan.policy.counts(event.data) && ++plan.count > plan.policy.maxRecords) throw Error(plan.policy.error);
        const s = this.core(); this.lease = await this.capability.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, event, nextOffsetMs: null, phase: 'reconstruct' });
        this.check(generation);
      }
    } finally { await this.settleIterator(); }
    this.iterator = this.reader.events({ trackIds: this.normalizer.admitted, fromMs: positionMs, toMs: outMs })[Symbol.asyncIterator]();
    const first = await this.next(generation); if (!first) await this.finishFile(generation);
    this.check(generation); await this.control('reconstructionComplete', {}, generation); this.check(generation);
    this.pump = this.deliver(generation, first); void this.pump.catch(() => {});
  }
  async receipt(request, generation) {
    const refusedUntil = this.now() + 5000;
    for (;;) {
      try { return await this.capability.send(request); }
      catch (error) {
        // Explicit pre-application refusal while a target control (such as its Pause ACK) owns the control slot:
        // nothing was delivered, so the identical request is retried within the same five-second deadline.
        if (error.code !== 'source-unavailable' || this.now() >= refusedUntil) { await this.reconcile(request, generation, error); return this.core(); }
        this.check(generation); const s = this.core();
        if (!s || s.timelineEpoch !== request.timelineEpoch || !['playing','paused','buffering'].includes(s.phase)) throw error;
        await delay(10);
      }
    }
  }
  async reconcile(request, generation, error) {
    // An uncertain return is not permission to resend/skip: reconcile only the exact committed sequence.
    const deadline = this.now() + 5000;
    for (;;) {
      this.check(generation); const s = this.core();
      if (s.timelineEpoch !== request.timelineEpoch || s.consumedSequence > request.deliverySequence) throw error;
      if (s.consumedSequence === request.deliverySequence) return;
      if (!['playing','paused','buffering'].includes(s.phase) || this.now() >= deadline || s.credit) throw error;
      await delay(10);
    }
  }
  async deliver(generation, current) {
    try {
      while (current) {
        const next = await this.next(generation); this.metrics.lookahead = next ? 1 : 0; this.metrics.maxLookahead = Math.max(this.metrics.maxLookahead, this.metrics.lookahead);
        this.check(generation); if (!next) await this.finishFile(generation); this.check(generation); const s = this.core();
        const request = { leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, event: current.event, nextOffsetMs: next?.event.offsetMs ?? null, ...(this.frontierMode ? { nextInputOffsets: next?.inputOffsets ?? {} } : {}), phase: 'play' };
        this.metrics.pending = 1; this.metrics.maxPending = 1;
        try { const state = await this.receipt(request, generation); this.check(generation); this.lease = state; this.positionMs = state.positionMs; this.revision++; }
        finally { this.metrics.pending = 0; }
        current = next;
      }
      await this.settleIterator();
    } catch (error) { if (generation === this.generation && !this.closed) { this.reason = String(error.message).slice(0, 160); void this.dispatch('stop').catch(() => {}); } }
  }
  async finishFile(generation) {
    await this.settleIterator(); if (generation !== undefined) this.check(generation);
    if (this.reader) { this.readerClose ??= this.reader.close(); await this.readerClose; this.reader = null; this.readerClose = null; }
  }
  async closeReader() { await this.finishFile(); if (this.pump) await this.pump.catch(() => {}); this.metrics.pending = this.metrics.lookahead = 0; }
  async settleReleased() {
    const s = this.core();
    if (s && (s.phase === 'realtime' || s.phase === 'failed' && s.reason !== 'cleanup-unverified')) {
      this.lease = null;
      if (this.rangeDraft) { const draft = this.rangeDraft; this.rangeDraft = null; this.selected = await this.library.edit('range', { id: this.selected.id, revision: this.selected.revision, ...draft }); }
    }
  }
  async stopOwned() {
    // Retire IO before releasing the common activity. Pending already-decoded input is revoked by release.
    await this.finishFile();
    try { if (this.lease) await this.control('release'); }
    finally { if (this.pump) await this.pump.catch(() => {}); this.metrics.pending = this.metrics.lookahead = 0; }
    await this.settleReleased();
  }
  observe() {
    try {
      const s = this.core(); if (!s) return;
      if (['releasing','awaiting-live-resync','realtime','failed'].includes(s.phase)) {
        ++this.generation;
        const work = this.commands.then(async () => { this.executing++; try { await this.closeReader(); await this.settleReleased(); } finally { this.executing--; this.revision++; } });
        this.commands = work.catch(error => { this.reason = String(error.message).slice(0, 160); });
      }
    } catch (error) { this.reason = String(error.message).slice(0, 160); }
  }
  close() {
    if (this.closing) return this.closing; if (this.closed) return Promise.resolve();
    ++this.generation; clearInterval(this.timer);
    const work = (async () => {
      await this.commands.catch(() => {});
      try { await this.stopOwned(); }
      catch (error) { if (!this.signal?.aborted) throw error; /* Core owner-abort owns lease cleanup; shared activity stays reserved until ACK. */ }
      await this.closeReader();
      if (this.lease && !this.signal?.aborted) throw Error('Waiting for live input cleanup');
      this.closed = true;
    })();
    this.closing = work.finally(() => { if (!this.closed) this.closing = null; }); return this.closing;
  }
}
