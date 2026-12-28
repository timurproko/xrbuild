import type { Hand } from './hands.ts';
import { meshDiagnostics, meshDiagnostic, meshDiagnosticClient, tagMeshDiagnostic } from './hand-mesh-diagnostics.ts';
export { meshDiagnostics } from './hand-mesh-diagnostics.ts';
import { meshMotion, retainedMeshMotion, rebaseRetainedMeshTransform } from './hand-mesh-motion.ts';
import { buildMeshSkin, skinHeldMesh, type MeshSkin } from './hand-mesh-skin.ts';
import { MESH_RETENTION_POLICY } from './hand-mesh-retention.ts';
import { decodeMeshResult, MESH_HOLD_LIMIT_MS, MESH_CAPABILITIES, MESH_OPTIONAL_CAPABILITIES, MESH_STATE_CAPABILITIES, validMeshJointFrames, validMeshQuaternion, type MeshPose, validMeshStateCapabilities, validMeshCapabilities, validMeshState, unknownMeshObservations, MESH_MAX_BYTES, type MeshFrame, type MeshRuntime, type MeshTransport, type MeshState, type MeshSurface, type MeshDrawSurface } from './hand-mesh-protocol.ts';

export function pageMeshRuntime(host: import('./host.ts').HostInfo | null): MeshTransport | null {
  if (typeof host?.meshRequest !== 'function' || typeof host.meshActive !== 'function') return null;
  return { version: 2, transport: 'page', request: host.meshRequest.bind(host), active: host.meshActive.bind(host) };
}

export function meshRuntime(value: string | undefined): MeshRuntime | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value), u = new URL(v.url);
    if (v.version !== 1 || u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash || !/^[a-f0-9]{64}$/.test(v.token)) return null;
    return { version: 1, url: u.origin, token: v.token };
  } catch { return null; }
}
/** A prompt retry gives loopback gateways time to hear from a consumer before its existing lease ends. */
const CONNECT_RETRY_PAUSES_MS = [0, 1000, 2000, 4000, 5000];
type JointFramesSource = (id: number) => readonly (readonly number[])[] | {
  rotations: readonly (readonly number[])[];
  thumbRestFrame?: readonly number[];
} | undefined;

/** The mesh transport does not own filter or gesture state. */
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
  private associations = new Map<number, string>();
  private handTokens = new Map<number, number>();
  private nextHandToken = 0;
  private frameHands = new WeakMap<MeshFrame, Map<number, number>>();
  private observedIds: Set<number> | null = null;
  /** Legacy limits configure fit admission/diagnostics, never the tracked hand's visual lifetime. carryMs is ignored. */
  setDrawLimits({ maxAgeMs, maxResidualM }: { maxAgeMs?: number; maxResidualM?: number; carryMs?: number }): void {
    if (Number.isFinite(maxAgeMs)) this.maxAgeMs = Math.round(Math.min(MESH_HOLD_LIMIT_MS, Math.max(100, maxAgeMs!)));
    if (Number.isFinite(maxResidualM)) this.maxResidualM = Math.min(.1, Math.max(.001, maxResidualM!));
    this.invalidate();
  }
  /** Why the latest connection attempt failed, for diagnostics (null before any attempt fails and once connected). */
  connectError: string | null = null;
  private failedConnects = 0;
  private connectRetry: ReturnType<typeof setTimeout> | null = null;
  private runtime: MeshTransport;
  private fetcher: typeof fetch;
  private now: () => number;
  private closed = false;
  private connected = false;
  private protocol: 1 | 2 = 1;
  private verificationState = false;
  /** The gateway answered `joint-frames-v1`; without it a frame never carries joint frames. */
  private jointFrames = false;
  private thumbRestFrames = false;
  private jointFramesOf: JointFramesSource | undefined;
  private runId = '';
  private settingsGeneration = 1;
  private configuration: MeshState | null = null;
  private drawing: { generation: number; frame: MeshFrame; id: number; expiresAt: number } | null = null;
  get state(): MeshState | null {
    if (!this.configuration || this.runtime.version === 2 && !this.runtime.active()) return null;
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
   * render until the sampled hand is lost or explicitly retired. Fit age never becomes fresh through reuse.
   */
  private held = new Map<number, { frame: MeshFrame; surface: MeshSurface; transform?: number[]; skin?: MeshSkin }>();
  private controller: AbortController | null = null;
  private topologies = new Map<number, MeshSurface>();
  // The browser's fetch must be called on the window: stored as a method it throws "Illegal invocation".
  constructor(runtime: MeshTransport, fetcher: typeof fetch = (input, init) => fetch(input, init), now = () => performance.now()) {
    this.runtime = runtime; this.fetcher = fetcher; this.now = now;
    this.connect();
  }
  /**
   * An attempt that gets no reply (none within 2 s, or a transport failure) is tried again with the same epoch until one
   * connects or the client closes, so a late reply on a loaded machine does not leave the session without mesh. A reply
   * ends the attempts even when refused or not negotiable: the gateway would answer the same way again.
   */
  private connect(): void {
    if (this.closed) return;
    const controller = new AbortController(); this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 2000);
    let replied = false;
    void this.send('/connect', { ...this.frame([], 0), protocolVersion: 2, capabilities: [...MESH_CAPABILITIES, ...MESH_OPTIONAL_CAPABILITIES], stateCapabilities: [...MESH_STATE_CAPABILITIES], thumbRestFrames: true }, controller.signal).then(async r => {
      if (this.closed) return;
      if (!r.ok) { replied = true; throw new Error('mesh connection refused'); }
      if (r.status === 200) {
        const hello = await r.json(); replied = true;
        if (hello.protocolVersion !== 2 || !validMeshCapabilities(hello.capabilities) || typeof hello.runId !== 'string'
          || !/^[a-zA-Z0-9-]{1,80}$/.test(hello.runId) || !Number.isSafeInteger(hello.settingsGeneration) || hello.settingsGeneration < 0) throw new Error('mesh negotiation failed');
        if (hello.stateCapabilities !== undefined && !validMeshStateCapabilities(hello.stateCapabilities)) throw new Error('mesh state negotiation failed');
        this.verificationState = hello.stateCapabilities?.includes('verification-phase-v1') === true;
        this.jointFrames = hello.capabilities.includes('joint-frames-v1');
        this.thumbRestFrames = this.jointFrames && hello.thumbRestFrames === true;
        this.protocol = 2; this.runId = hello.runId; this.settingsGeneration = hello.settingsGeneration;
        if (hello.state !== undefined) this.applyState(hello.state);
      }
      if (this.closed) return;
      this.connected = true; this.connectError = null; this.pump();
    }).catch(error => {
      if (this.closed) return;
      this.status = 'Skeleton fallback: mesh connection unavailable';
      this.connectError = controller.signal.aborted ? 'no reply within 2 s' : error instanceof Error ? error.message : String(error);
      if (replied) return;
      const pause = CONNECT_RETRY_PAUSES_MS[Math.min(this.failedConnects++, CONNECT_RETRY_PAUSES_MS.length - 1)];
      this.connectRetry = setTimeout(() => { this.connectRetry = null; this.connect(); }, pause);
    }).finally(() => clearTimeout(timer));
  }
  private applyState(value: unknown): void {
    if (!validMeshState(value, this.verificationState) || value.runId !== this.runId) throw new Error('Invalid mesh configuration state');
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
        ...(this.protocol === 2 ? { observations: h.observations ? structuredClone(h.observations) : unknownMeshObservations() } : {}),
        ...this.jointFramesFor(h) })) };
    this.sampledAt.set(frame, this.now());
    this.frameHands.set(frame, new Map(hands.map(h => [h.id, this.handTokens.get(h.id)!])));
    return frame;
  }
  /** Seven decimals keep a quaternion's norm within 1e-6 and a two-hand frame well under the 16 KiB control limit. */
  private jointFramesFor(hand: Hand): Pick<MeshPose, 'jointFrames' | 'thumbRestFrame'> {
    const sample = this.jointFrames ? this.jointFramesOf?.(hand.id) : undefined;
    if (!sample) return {};
    const round = (q: readonly number[]) => q.map(n => Math.round(n * 1e7) / 1e7);
    const frames = ('rotations' in sample ? sample.rotations : sample).map(round);
    if (!validMeshJointFrames(frames)) return {};
    const rest = this.thumbRestFrames && hand.handedness !== 'unknown' && 'rotations' in sample && sample.thumbRestFrame && round(sample.thumbRestFrame);
    return { jointFrames: frames, ...(validMeshQuaternion(rest) ? { thumbRestFrame: rest } : {}) };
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
    this.held.delete(id); this.topologies.delete(id);
    if (this.drawing?.id === id) this.drawing = null;
    if (this.accepted) this.accepted = { frame: this.accepted.frame, meshes: this.accepted.meshes.filter(m => m.id !== id) };
  }
  /** Capture presence gates new inference only. Sampled hand lifetime owns retained drawing. */
  observed(ids: number[]): void {
    this.observedIds = new Set(ids);
  }
  invalidate(reason = 'explicit-reset'): void {
    this.trace('invalidate', reason);
    this.revision++; this.pending = null; this.accepted = null; this.held.clear();
    this.drawing = null; this.topologies.clear(); this.associations.clear(); this.handTokens.clear();
  }
  /** The source is read only after negotiation, and the rest reference must belong to the same final output as its joint frames. */
  update(hands: Hand[], sampleMs: number, generation = 0, drawingEnabled = true, jointFramesOf?: JointFramesSource): MeshDrawSurface[] {
    this.jointFramesOf = jointFramesOf;
    if (this.runtime.version === 2 && !this.runtime.active()) this.close();
    if (this.closed) return [];
    this.renderSequence++;
    if (generation !== this.generation) { this.generation = generation; this.invalidate('pose-generation'); }
    // Preserve the same lifetime as skeleton drawing, including capture omissions and grace-held hands.
    const shown = hands.filter(h => h.keypoints.length === 21 && h.keypoints.every(p => p.length === 3 && p.every(Number.isFinite))).slice(0, 2);
    for (const id of this.handTokens.keys()) if (!shown.some(h => h.id === id)) this.retireHand(id, hands.some(h => h.id === id) ? 'nonfinite-pose' : 'sampled-loss');
    for (const h of shown) if (this.associations.get(h.id) !== h.handedness) {
      this.retireHand(h.id); this.associations.set(h.id, h.handedness); this.handTokens.set(h.id, ++this.nextHandToken);
    }
    const now = this.now(), meshes: MeshDrawSurface[] = [];
    let drawnFrame: MeshFrame | null = null, drawnId = -1;
    for (const [id, held] of this.held) {
      if (!this.currentHand(held.frame, id)) { this.retireHand(id, 'retired-token'); continue; }
      const age = this.sourceAge(held.frame), hand = shown.find(h => h.id === id), input = held.frame.hands.find(h => h.id === id);
      if (age < 0) { this.retireHand(id, 'negative-age'); continue; }
      const motion = hand && input ? retainedMeshMotion(input, hand, held.transform) : null;
      if (!motion) { this.retireHand(id, 'unsafe-motion'); continue; }
      held.transform = motion.transform;
      const fitHeld = age > this.maxAgeMs || motion.anchorHeld || motion.residualM! > this.maxResidualM
        || hand!.coasting || !!this.observedIds && !this.observedIds.has(id);
      // Fingers follow their own bones from the fit's skeleton to the current one; weights are derived once per fit.
      // With the palm anchor held, the current directions would be measured from unsafe joints, so the fit is drawn as the palm moves it.
      const positions = motion.anchorHeld ? held.surface.positions : skinHeldMesh(held.skin ??= buildMeshSkin(input!.keypoints, held.surface.positions), input!.keypoints, hand!.keypoints, motion.transform, held.surface.positions);
      // Deformed vertices invalidate the fit's own normals; the visual recomputes them from the new positions.
      meshes.push({ ...held.surface, ...motion, ...(positions === held.surface.positions ? {} : { positions, normals: undefined }), sourceAgeMs: age, fitHeld });
      // Drawing-generation evidence describes a fresh fit, not indefinite held visual availability.
      if (!fitHeld && (!drawnFrame || age < this.sourceAge(drawnFrame))) { drawnFrame = held.frame; drawnId = id; }
    }
    this.status = meshes.length ? meshes.some(m => m.fitHeld) ? 'Running (held fit)' : 'Running' : this.configuration?.phase === 'Verifying' ? 'Verifying' : this.configuration?.phase === 'Preparing' ? 'Preparing'
      : this.configuration?.reason ? `Skeleton fallback: ${this.configuration.reason}` : 'Skeleton fallback: mesh not ready or current';
    this.drawing = this.protocol === 2 && meshes.length && drawingEnabled && drawnFrame
      ? { generation: this.settingsGeneration, frame: drawnFrame, id: drawnId, expiresAt: Infinity } : null;
    const infer = shown.filter(h => !h.coasting && (!this.observedIds || this.observedIds.has(h.id)) && meshMotion(h, h) !== null);
    this.pending = this.frame(infer, sampleMs);
    if (this.protocol === 2) this.pending.drawingGeneration = this.drawing?.generation ?? null;
    this.pump();
    if (meshDiagnostics.enabled) {
      for (const h of hands) {
        const surface = meshes.find(m => m.id === h.id), held = this.held.get(h.id);
        meshDiagnostic({ event: 'render', at: now, client: this.diagnosticClient, render: this.renderSequence,
          id: h.id, reason: surface ? surface.fitHeld ? 'held-fit' : 'visible' : 'no-surface', coasting: h.coasting, observed: this.observedIds?.has(h.id),
          held: !!held, output: !!surface, sourceAgeMs: held ? this.sourceAge(held.frame) : undefined,
          residualM: surface?.residualM, sourceSequence: held?.frame.sequence, sequence: this.pending?.sequence,
          revision: this.revision, generation: this.settingsGeneration });
      }
      for (const surface of meshes) tagMeshDiagnostic(surface, this.diagnosticClient, this.renderSequence);
    }
    return meshes;
  }
  /** A dropped reply may have carried the only full indices. Resync the wire without retiring drawing. */
  private resynchronize(sequence: number, reason: string): void {
    this.revision++;
    if (this.pending) this.pending.revision = this.revision;
    this.trace('response', `topology-resync-${reason}`, undefined, sequence);
  }
  private send(route: '/connect' | '/frame', frame: MeshFrame, signal: AbortSignal): Promise<Response> {
    if (this.runtime.version === 2) {
      const runtime = this.runtime;
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (error?: unknown, response?: Response) => {
          if (settled) return; settled = true; signal.removeEventListener('abort', abort);
          if (error) reject(error); else resolve(response!);
        };
        const abort = () => finish(new DOMException('Mesh request cancelled', 'AbortError'));
        if (signal.aborted) { abort(); return; }
        signal.addEventListener('abort', abort, { once: true });
        try {
          if (!runtime.active()) throw new Error('Mesh page retired');
          const body = JSON.stringify({ ...frame, drawingStatus: this.status });
          if (new TextEncoder().encode(body).length > 16384) throw new Error('Mesh control too large');
          runtime.request(route, body, value => {
            if (settled) return;
            try {
              if (!runtime.active() || !Number.isInteger(value.status) || value.status < 200 || value.status > 599
                || typeof value.state !== 'string' || value.state.length > 4096 || typeof value.statusText !== 'string' || value.statusText.length > 256
                || value.body !== undefined && (!(value.body instanceof ArrayBuffer) || value.body.byteLength > MESH_MAX_BYTES)) throw new Error('Invalid mesh page response');
              // This page-bridge status means no usable gateway reply; HTTP refusals still end negotiation.
              if (route === '/connect' && value.status === 408) throw new DOMException('Mesh page connect timed out', 'TimeoutError');
              finish(undefined, new Response(value.status === 204 ? null : value.body ?? null, { status: value.status,
                headers: { 'x-app-mesh-state': value.state, 'x-app-mesh-status': value.statusText } }));
            } catch (error) { finish(error); }
          });
        } catch (error) { finish(error); }
      });
    }
    return this.fetcher(this.runtime.url + route, { method: 'POST', headers: { authorization: `Bearer ${this.runtime.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...frame, drawingStatus: this.status }), cache: 'no-store', signal });
  }
  private pump(): void {
    if (!this.connected || this.closed || this.inFlight || !this.pending) return;
    const frame = this.pending; this.pending = null; frame.revision = this.revision; frame.sentMs = this.now(); this.inFlight = frame;
    const controller = new AbortController(); this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 1000);
    let failureReason = 'transport';
    void (async () => {
      const response = await this.send('/frame', frame, controller.signal);
      if (this.closed) return;
      failureReason = 'state-header';
      const state = response.headers.get('x-app-mesh-state');
      if (this.protocol === 2 && state) { if (state.length > 4096) throw new Error('Oversized mesh state'); this.applyState(JSON.parse(state)); }
      if (response.status === 204) {
        this.trace('response', 'empty-http', undefined, frame.sequence);
        this.resynchronize(frame.sequence, 'empty-http'); // The gateway may have discarded a processor's full-topology reply.
        this.status = response.headers.get('x-app-mesh-status') ?? 'Skeleton fallback: mesh is late'; return;
      }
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
        this.trace('response', this.closed ? 'closed' : this.sourceAge(frame) < 0 ? 'negative-age' : this.sourceAge(frame) > this.maxAgeMs ? 'late-result' : 'retired-configuration', undefined, frame.sequence);
        if (!this.closed) this.resynchronize(frame.sequence, 'discarded-result');
        return;
      }
      const bytes = new Uint8Array(length); let offset = 0; for (const p of parts) { bytes.set(p, offset); offset += p.length; }
      failureReason = 'decode';
      const result = decodeMeshResult(bytes);
      failureReason = 'association';
      if (this.protocol === 2 && (result.version !== 2 || result.runId !== this.runId || result.settingsGeneration !== frame.settingsGeneration)) throw new Error('wrong settings generation');
      if (result.epoch !== frame.epoch || result.sequence !== frame.sequence || result.revision !== frame.revision || result.meshes.some(m => !frame.hands.some(h => h.id === m.id))) throw new Error('wrong mesh association');
      // An otherwise valid response may contain a hand retired while this request was in flight.
      // Ignore that hand before topology reuse checks; keep current companions from the same response.
      const meshes = result.meshes.filter(mesh => this.currentHand(frame, mesh.id) && meshMotion(frame.hands.find(h => h.id === mesh.id)!, frame.hands.find(h => h.id === mesh.id)!) !== null);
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
      for (const mesh of meshes) {
        const previous = this.held.get(mesh.id), previousSource = previous?.frame.hands.find(h => h.id === mesh.id);
        const nextSource = frame.hands.find(h => h.id === mesh.id)!;
        const transform = previousSource ? rebaseRetainedMeshTransform(previousSource, nextSource, previous?.transform) : undefined;
        this.held.set(mesh.id, { frame, surface: mesh, transform });
      }
      this.accepted = { frame, meshes };
      for (const hand of frame.hands) this.trace('response', meshes.some(m => m.id === hand.id) ? 'accepted' : 'omitted-or-retired', hand.id, frame.sequence);
    // Reject a failed exchange atomically. Only lifecycle retirement can erase the last validated skin.
    })().catch(() => {
      if (!this.closed) {
        const reason = controller.signal.aborted ? 'timeout' : failureReason;
        this.trace('response', reason, undefined, frame.sequence);
        this.resynchronize(frame.sequence, reason);
        this.status = 'Mesh result unavailable or invalid; holding last fit';
      }
    }).finally(() => {
      clearTimeout(timer); if (this.inFlight === frame) this.inFlight = null; if (!this.closed) this.pump();
    });
  }
  close(): void { this.closed = true; if (this.connectRetry) clearTimeout(this.connectRetry); this.controller?.abort(); this.invalidate('close'); }
}
