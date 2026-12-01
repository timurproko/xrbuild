import type { Hand } from './hands.ts';
import { meshDiagnostics, meshDiagnostic, meshDiagnosticClient, tagMeshDiagnostic } from './hand-mesh-diagnostics.ts';
export { meshDiagnostics } from './hand-mesh-diagnostics.ts';
import { meshMotion } from './hand-mesh-motion.ts';
import { MESH_RETENTION_POLICY } from './hand-mesh-retention.ts';
import { decodeMeshResult, MESH_HOLD_LIMIT_MS, MESH_CAPABILITIES, validMeshCapabilities, validMeshState, unknownMeshObservations, MESH_MAX_BYTES, type MeshFrame, type MeshRuntime, type MeshState, type MeshSurface, type MeshDrawSurface } from './hand-mesh-protocol.ts';

export function meshRuntime(value: string | undefined): MeshRuntime | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value), u = new URL(v.url);
    if (v.version !== 1 || u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash || !/^[a-f0-9]{64}$/.test(v.token)) return null;
    return { version: 1, url: u.origin, token: v.token };
  } catch { return null; }
}
/** Optional drawing transport, deliberately independent of HandInput/filter/gesture state. */
export class HandMeshClient {
  status = 'Starting';
  private diagnosticClient = meshDiagnosticClient();
  private renderSequence = 0;
  private trace(event: 'retire' | 'invalidate' | 'response', reason: string, id?: number, sequence?: number): void {
    if (meshDiagnostics.enabled) meshDiagnostic({ event, reason, id, sequence, client: this.diagnosticClient,
      at: this.now(), render: this.renderSequence, revision: this.revision, generation: this.settingsGeneration });
  }
  private maxAgeMs: number = MESH_RETENTION_POLICY.maxAgeMs;
  private maxResidualM: number = MESH_RETENTION_POLICY.maxResidualM;
  private recoverAgeMs: number = MESH_RETENTION_POLICY.recoverAgeMs;
  private recoverResidualM: number = MESH_RETENTION_POLICY.recoverResidualM;
  private graceMs: number = MESH_RETENTION_POLICY.graceMs;
  private visibility = new Map<number, { visible: boolean; excursionAt: number | null }>();
  private associations = new Map<number, string>();
  private handTokens = new Map<number, number>();
  private nextHandToken = 0;
  private frameHands = new WeakMap<MeshFrame, Map<number, number>>();
  private observedIds: Set<number> | null = null;
  /** Explicit nonstandard consumers only. carryMs now means pose-checked grace, never frozen-transform carry. */
  setDrawLimits({ maxAgeMs, maxResidualM, carryMs }: { maxAgeMs?: number; maxResidualM?: number; carryMs?: number }): void {
    if (Number.isFinite(carryMs)) this.graceMs = Math.min(1000, Math.max(0, carryMs!));
    if (Number.isFinite(maxAgeMs)) {
      this.maxAgeMs = Math.round(Math.min(MESH_HOLD_LIMIT_MS, Math.max(100, maxAgeMs!)));
      this.recoverAgeMs = Math.min(MESH_RETENTION_POLICY.recoverAgeMs, this.maxAgeMs * .8);
    }
    if (Number.isFinite(maxResidualM)) {
      this.maxResidualM = Math.min(.1, Math.max(.001, maxResidualM!));
      this.recoverResidualM = Math.min(MESH_RETENTION_POLICY.recoverResidualM, this.maxResidualM * .75);
    }
    this.invalidate();
  }
  /** Why the first connection failed, for diagnostics (null while connecting or once connected). */
  connectError: string | null = null;
  private runtime: MeshRuntime;
  private fetcher: typeof fetch;
  private now: () => number;
  private closed = false;
  private connected = false;
  private protocol: 1 | 2 = 1;
  private runId = '';
  private settingsGeneration = 1;
  private configuration: MeshState | null = null;
  private drawing: { generation: number; frame: MeshFrame; id: number; expiresAt: number } | null = null;
  get state(): MeshState | null {
    if (!this.configuration) return null;
    const c = this.configuration, d = this.drawing, age = d ? this.sourceAge(d.frame) : Infinity;
    const current = !this.closed && d && this.now() < d.expiresAt && age >= 0 && age <= this.maxAgeMs && this.currentHand(d.frame, d.id) && c.phase === 'Ready'
      && c.drawingGeneration === d.generation && c.appliedGeneration === d.generation && c.requestedGeneration === d.generation;
    return { ...c, drawingGeneration: current ? d.generation : null };
  }
  private sampledAt = new WeakMap<MeshFrame, number>();
  private sourceAge(frame: MeshFrame): number { return this.now() - (this.sampledAt.get(frame) ?? -Infinity); }
  private epoch = crypto.randomUUID();
  private sequence = 0;
  /** Wire resynchronization marker; hand tokens decide which local surfaces/replies are retired. */
  private revision = 0;
  private generation = -1;
  private inFlight: MeshFrame | null = null;
  private pending: MeshFrame | null = null;
  private accepted: { frame: MeshFrame; meshes: MeshSurface[] } | null = null;
  /**
   * Each hand's latest valid surface with the frame it was fitted for. A result without a hand (a processor that skips
   * a repeated sample, or weak evidence) leaves that hand's surface in place: it is fitted to the current skeleton every
   * render while its original source age and current pose satisfy the shared retention policy.
   */
  private held = new Map<number, { frame: MeshFrame; surface: MeshSurface }>();
  private controller: AbortController | null = null;
  private topologies = new Map<number, MeshSurface>();
  // The browser's fetch must be called on the window: stored as a method it throws "Illegal invocation".
  constructor(runtime: MeshRuntime, fetcher: typeof fetch = (input, init) => fetch(input, init), now = () => performance.now()) {
    this.runtime = runtime; this.fetcher = fetcher; this.now = now;
    const controller = new AbortController(); this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 2000);
    void this.send('/connect', { ...this.frame([], 0), protocolVersion: 2, capabilities: [...MESH_CAPABILITIES] }, controller.signal).then(async r => {
      if (this.closed) return;
      if (!r.ok) throw new Error('mesh connection refused');
      if (r.status === 200) {
        const hello = await r.json();
        if (hello.protocolVersion !== 2 || !validMeshCapabilities(hello.capabilities) || typeof hello.runId !== 'string'
          || !/^[a-zA-Z0-9-]{1,80}$/.test(hello.runId) || !Number.isSafeInteger(hello.settingsGeneration) || hello.settingsGeneration < 0) throw new Error('mesh negotiation failed');
        this.protocol = 2; this.runId = hello.runId; this.settingsGeneration = hello.settingsGeneration;
        if (hello.state !== undefined) this.applyState(hello.state);
      }
      if (this.closed) return;
      this.connected = true; this.pump();
    }).catch(error => {
      if (this.closed) return;
      this.status = 'Skeleton fallback: mesh connection unavailable';
      this.connectError = controller.signal.aborted ? 'no reply within 2 s' : error instanceof Error ? error.message : String(error);
    }).finally(() => clearTimeout(timer));
  }
  private applyState(value: unknown): void {
    if (!validMeshState(value) || value.runId !== this.runId) throw new Error('Invalid mesh configuration state');
    if (value.requestedGeneration < this.settingsGeneration) return;
    if (value.requestedGeneration !== this.settingsGeneration) { this.settingsGeneration = value.requestedGeneration; this.invalidate('settings-generation'); }
    this.configuration = { ...value };
    if (value.phase !== 'Ready' || value.appliedGeneration !== value.requestedGeneration) this.invalidate('configuration-not-ready');
  }
  private frame(hands: Hand[], sampleMs: number): MeshFrame {
    const frame: MeshFrame = { type: 'frame', epoch: this.epoch, sequence: this.sequence++, revision: this.revision, sentMs: this.now(), sampleMs,
      ...(this.protocol === 2 ? { version: 2, runId: this.runId, settingsGeneration: this.settingsGeneration } : {}),
      // Explicit even at the default: an older service may still default to 100 ms.
      maxAgeMs: this.maxAgeMs,
      hands: hands.slice(0, 2).map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints.map(p => [...p]),
        ...(this.protocol === 2 ? { observations: h.observations ? structuredClone(h.observations) : unknownMeshObservations() } : {}) })) };
    this.sampledAt.set(frame, this.now());
    this.frameHands.set(frame, new Map(hands.map(h => [h.id, this.handTokens.get(h.id)!])));
    return frame;
  }
  private currentHand(frame: MeshFrame, id: number): boolean {
    const token = this.handTokens.get(id);
    return token !== undefined && this.frameHands.get(frame)?.get(id) === token;
  }
  private retireHand(id: number, reason = 'identity'): void {
    this.trace('retire', reason, id);
    // Ask processors to resend topology, without retiring unaffected local hand tokens/surfaces.
    if (this.handTokens.has(id)) this.revision++;
    this.handTokens.delete(id); this.associations.delete(id);
    this.held.delete(id); this.visibility.delete(id); this.topologies.delete(id);
    if (this.drawing?.id === id) this.drawing = null;
    if (this.accepted) this.accepted = { frame: this.accepted.frame, meshes: this.accepted.meshes.filter(m => m.id !== id) };
  }
  /** Acquisition loss retires only that hand, independently of skeleton grace and the other hand. */
  observed(ids: number[]): void {
    this.observedIds = new Set(ids);
    for (const id of this.handTokens.keys()) if (!this.observedIds.has(id)) this.retireHand(id, 'capture-omission');
  }
  invalidate(reason = 'explicit-reset'): void {
    this.trace('invalidate', reason);
    this.revision++; this.pending = null; this.accepted = null; this.held.clear(); this.visibility.clear();
    this.drawing = null; this.topologies.clear(); this.associations.clear(); this.handTokens.clear();
  }
  update(hands: Hand[], sampleMs: number, generation = 0, drawingEnabled = true): MeshDrawSurface[] {
    if (this.closed) return [];
    this.renderSequence++;
    if (generation !== this.generation) { this.generation = generation; this.invalidate('pose-generation'); }
    // Local hand lifetimes fence old replies without resetting another hand's geometry or grace.
    const shown = hands.filter(h => !h.coasting && (!this.observedIds || this.observedIds.has(h.id)) && meshMotion(h, h) !== null).slice(0, 2);
    for (const id of this.handTokens.keys()) if (!shown.some(h => h.id === id)) {
      const h = hands.find(h => h.id === id);
      this.retireHand(id, !h ? 'sampled-loss' : h.coasting ? 'coasting' : this.observedIds && !this.observedIds.has(id) ? 'not-observed' : 'unsafe-anchor');
    }
    for (const h of shown) if (this.associations.get(h.id) !== h.handedness) {
      this.retireHand(h.id); this.associations.set(h.id, h.handedness); this.handTokens.set(h.id, ++this.nextHandToken);
    }
    const now = this.now(), meshes: MeshDrawSurface[] = [];
    let drawnFrame: MeshFrame | null = null, drawnId = -1, drawUntil = -Infinity, expiresAt = Infinity;
    for (const [id, held] of this.held) {
      const age = this.sourceAge(held.frame);
      // Age comes only from the source sample, never from render or dispatch activity.
      if (age < 0 || age > this.maxAgeMs || !this.currentHand(held.frame, id)) { this.trace('retire', age < 0 ? 'negative-age' : age > this.maxAgeMs ? 'source-age' : 'retired-token', id); this.held.delete(id); this.visibility.delete(id); continue; }
      const hand = shown.find(h => h.id === id), input = held.frame.hands.find(h => h.id === id);
      const motion = hand && input ? meshMotion(input, hand) : null;
      if (!motion || motion.residualM > this.maxResidualM) { this.trace('retire', motion ? 'hard-residual' : 'unsafe-motion', id); this.held.delete(id); this.visibility.delete(id); continue; }
      const inside = age <= this.recoverAgeMs && motion.residualM <= this.recoverResidualM;
      const visibility = this.visibility.get(id) ?? { visible: false, excursionAt: null };
      this.visibility.set(id, visibility);
      if (inside) { visibility.visible = true; visibility.excursionAt = null; }
      else if (visibility.visible) {
        visibility.excursionAt ??= now;
        if (now - visibility.excursionAt >= this.graceMs) visibility.visible = false;
      }
      if (!visibility.visible) { this.trace('retire', 'recovery-or-grace', id); continue; }
      meshes.push({ ...held.surface, ...motion, sourceAgeMs: age });
      const graceUntil = visibility.excursionAt === null ? Infinity : visibility.excursionAt + this.graceMs;
      const until = Math.min(now - age + this.maxAgeMs, graceUntil);
      if (until > drawUntil) { drawnFrame = held.frame; drawnId = id; drawUntil = until; expiresAt = graceUntil; }
    }
    this.status = meshes.length ? 'Running' : this.configuration?.phase === 'Preparing' ? 'Preparing'
      : this.configuration?.reason ? `Skeleton fallback: ${this.configuration.reason}` : 'Skeleton fallback: mesh not ready or current';
    this.drawing = this.protocol === 2 && meshes.length && drawingEnabled && drawnFrame
      ? { generation: this.settingsGeneration, frame: drawnFrame, id: drawnId, expiresAt } : null;
    this.pending = this.frame(shown, sampleMs);
    if (this.protocol === 2) this.pending.drawingGeneration = this.drawing?.generation ?? null;
    this.pump();
    if (meshDiagnostics.enabled) {
      for (const h of hands) {
        const surface = meshes.find(m => m.id === h.id), held = this.held.get(h.id);
        meshDiagnostic({ event: 'render', at: now, client: this.diagnosticClient, render: this.renderSequence,
          id: h.id, reason: surface ? 'visible' : 'no-surface', coasting: h.coasting, observed: this.observedIds?.has(h.id),
          held: !!held, output: !!surface, sourceAgeMs: held ? this.sourceAge(held.frame) : undefined,
          residualM: surface?.residualM, sourceSequence: held?.frame.sequence, sequence: this.pending?.sequence,
          revision: this.revision, generation: this.settingsGeneration });
      }
      for (const surface of meshes) tagMeshDiagnostic(surface, this.diagnosticClient, this.renderSequence);
    }
    return meshes;
  }
  private send(route: string, frame: MeshFrame, signal: AbortSignal) {
    return this.fetcher(this.runtime.url + route, { method: 'POST', headers: { authorization: `Bearer ${this.runtime.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...frame, drawingStatus: this.status }), cache: 'no-store', signal });
  }
  private pump(): void {
    if (!this.connected || this.closed || this.inFlight || !this.pending) return;
    const frame = this.pending; this.pending = null; frame.sentMs = this.now(); this.inFlight = frame;
    const controller = new AbortController(); this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 1000);
    let failureReason = 'transport';
    void (async () => {
      const response = await this.send('/frame', frame, controller.signal);
      if (this.closed) return;
      failureReason = 'state-header';
      const state = response.headers.get('x-app-mesh-state');
      if (this.protocol === 2 && state) { if (state.length > 4096) throw new Error('Oversized mesh state'); this.applyState(JSON.parse(state)); }
      if (response.status === 204) { this.trace('response', 'empty-http', undefined, frame.sequence); this.status = response.headers.get('x-app-mesh-status') ?? 'Skeleton fallback: mesh is late'; return; }
      failureReason = 'http-error';
      if (!response.ok || !response.body) throw new Error('mesh unavailable');
      failureReason = 'body-or-size';
      const reader = response.body.getReader(), parts: Uint8Array[] = []; let length = 0;
      while (true) {
        const r = await reader.read(); if (r.done) break;
        length += r.value.length; if (length > MESH_MAX_BYTES) { await reader.cancel(); throw new Error('oversized mesh'); } parts.push(r.value);
      }
      if (this.closed || this.sourceAge(frame) < 0 || this.sourceAge(frame) > this.maxAgeMs
        || this.protocol === 2 && (frame.settingsGeneration !== this.settingsGeneration || this.configuration && (this.configuration.phase !== 'Ready' || this.configuration.appliedGeneration !== this.settingsGeneration))) {
        this.trace('response', this.closed ? 'closed' : this.sourceAge(frame) < 0 ? 'negative-age' : this.sourceAge(frame) > this.maxAgeMs ? 'late-result' : 'retired-configuration', undefined, frame.sequence); return;
      }
      const bytes = new Uint8Array(length); let offset = 0; for (const p of parts) { bytes.set(p, offset); offset += p.length; }
      failureReason = 'decode';
      const result = decodeMeshResult(bytes);
      failureReason = 'association';
      if (this.protocol === 2 && (result.version !== 2 || result.runId !== this.runId || result.settingsGeneration !== frame.settingsGeneration)) throw new Error('wrong settings generation');
      if (result.epoch !== frame.epoch || result.sequence !== frame.sequence || result.revision !== frame.revision || result.meshes.some(m => !frame.hands.some(h => h.id === m.id))) throw new Error('wrong mesh association');
      // An otherwise valid response may contain a hand retired while this request was in flight.
      // Ignore that hand before topology reuse checks; keep current companions from the same response.
      const meshes = result.meshes.filter(mesh => this.currentHand(frame, mesh.id));
      failureReason = 'topology';
      for (const mesh of meshes) {
        const cached = this.topologies.get(mesh.id);
        if (cached?.topology === mesh.topology && cached.positions.length === mesh.positions.length) {
          if (mesh.indices.length && (mesh.indices.length !== cached.indices.length || mesh.indices.some((v, i) => v !== cached.indices[i]))) throw new Error('changed topology without a new version');
          mesh.indices = cached.indices;
        } else if (!mesh.indices.length) throw new Error('unknown mesh topology');
      }
      // Topology stays cached per hand, so a result that skips a hand does not force the next one to resend indices.
      for (const mesh of meshes) this.topologies.set(mesh.id, mesh);
      for (const mesh of meshes) this.held.set(mesh.id, { frame, surface: mesh });
      this.accepted = { frame, meshes };
      for (const hand of frame.hands) this.trace('response', meshes.some(m => m.id === hand.id) ? 'accepted' : 'omitted-or-retired', hand.id, frame.sequence);
    // A failed or malformed exchange stops drawing at once; only a valid result that leaves a hand out keeps its held surface.
    })().catch(() => { if (!this.closed) { this.trace('response', controller.signal.aborted ? 'timeout' : failureReason, undefined, frame.sequence); this.invalidate('exchange-failure'); this.status = 'Skeleton fallback: mesh unavailable or invalid'; } }).finally(() => {
      clearTimeout(timer); if (this.inFlight === frame) this.inFlight = null; if (!this.closed) this.pump();
    });
  }
  close(): void { this.closed = true; this.controller?.abort(); this.invalidate('close'); }
}
