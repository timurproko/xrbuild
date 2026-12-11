// Current-processing adapter only: no reader, acquisition, DOM or renderer/global-clock patch.
import type { HandFrameIngress } from './hand-source.ts';
import type { Hand } from './hands.ts';
import { RecordedInputCodecs, recordedInputAssert as check, type RecordedInputEvent, type RecordedInputTrack } from './recorded-input.ts';

export class RecordedHandSource {
  private codecs = new RecordedInputCodecs();
  private origin = 0; private base = 0; private at = 0; private position = 0;
  private epoch = ''; private liveClock: (() => number) | null = null;
  private warming = false; private count = 0; private deadline = 0; private sequence = 0; private clip = 0; private offset = -1;
  private frozen = false; private sampledAt = NaN; private sampled: Hand[] = [];
  private capture: number | null = null;
  private ingressGeneration = -1;
  private syncIngress() {
    if (this.ingressGeneration === this.ingress.generation) return;
    this.ingressGeneration = this.ingress.generation; this.capture = null; this.sampled = []; this.sampledAt = NaN; this.resetInteraction();
  }
  readonly ingress: HandFrameIngress; readonly wallNow: () => number;
  private resetInteraction: () => void;
  constructor(ingress: HandFrameIngress, options: { wallNow?: () => number; resetInteraction?: () => void } = {}) {
    this.ingress = ingress; this.wallNow = options.wallNow ?? (() => performance.now()); this.resetInteraction = options.resetInteraction ?? (() => {});
  }
  get active() { return this.liveClock !== null; }
  get inputTime() { return this.at; }
  /** Only a later visible publication, never hidden warm-up or a repeated render, supplies contact evidence. */
  get visibleCapture() { return this.capture; }
  reset(positionMs: number, timeline: string) {
    check(Number.isFinite(positionMs) && positionMs >= 0 && typeof timeline === 'string' && timeline.length > 0 && timeline.length <= 160, 'invalid-range');
    if (!this.liveClock) this.liveClock = this.ingress.inputClock;
    this.origin = this.position = positionMs; this.base = this.at = Math.max(1000, this.wallNow());
    this.epoch = timeline; this.count = this.sequence = this.clip = 0; this.offset = -1; this.capture = null;
    this.frozen = false; this.warming = true; this.deadline = this.wallNow() + 5000; this.sampled = []; this.sampledAt = NaN;
    this.ingress.setInputClock(() => this.at); this.ingress.reset(this.at); this.syncIngress();
  }
  setPaused(value: boolean) { this.frozen = value; }
  consume(value: RecordedInputEvent, track: RecordedInputTrack, silent = false) {
    check(this.active && track.kind === 'hands' && track.schema === 'provider-hands-v1', 'source-unavailable');
    const e = this.codecs.event(value, track);
    check(e.origin === 'source' || track.stateRecords === 1 && e.data.type === 'gap' && e.origin === 'boundary' || e.data.type === 'state' && (e.origin === 'boundary' || e.origin === 'cleanup' && e.data.action === 'cancel'), 'origin-refused');
    check(e.trackSequence > this.sequence && e.clipSequence > this.clip && e.offsetMs >= this.offset, 'event-order');
    check(silent ? this.warming && e.offsetMs >= Math.max(0, this.origin - 1000) && e.offsetMs < this.origin : !this.warming && !this.frozen && e.offsetMs >= this.position, 'event-frontier');
    if (silent) { check(this.wallNow() <= this.deadline, 'reconstruction-timeout'); if (e.data.type === 'hands') check(++this.count <= 2000, 'reconstruction-bound'); }
    this.sequence = e.data.type === 'gap' ? e.data.throughSequence : e.trackSequence; this.clip = e.clipSequence; this.offset = e.offsetMs;
    this.syncIngress();
    const apply = () => {
      this.at = this.base + e.offsetMs - this.origin; this.sampledAt = NaN;
      if (e.data.type === 'gap' || e.data.type === 'state' && e.data.action !== 'checkpoint' && !(e.data.action === 'focus' && e.data.focused)) {
        this.ingress.reset(this.at, 'identity'); this.syncIngress(); return;
      }
      if (e.data.type === 'state') return; // checkpoints do not manufacture a capture or clear a healthy hand
      check(e.data.type === 'hands', 'unsupported-schema');
      if (!e.data.frame.hands.length) { this.ingress.reset(this.at, 'identity'); this.syncIngress(); }
      check(this.ingress.push('native', e.data.frame, this.at, this.ingress.generation, { provider: `${track.source.owner}/${track.source.id}`, epoch: this.epoch, sequence: e.sourceSequence ?? e.trackSequence, mappingUncertaintyMs: e.uncertaintyMs }), 'hand-consumption-refused');
      this.syncIngress();
      if (silent) { this.ingress.sample(this.at); this.syncIngress(); }
      else this.capture = e.clipSequence;
    };
    if (silent) this.ingress.silently(apply); else { apply(); this.position = e.offsetMs; }
  }
  reconstructionComplete() {
    check(this.active && this.warming && this.wallNow() <= this.deadline, 'reconstruction-timeout');
    this.warming = false; this.at = this.base; this.sampledAt = NaN; this.syncIngress();
    this.sampled = this.ingress.silently(() => this.ingress.sample(this.at)); this.sampledAt = this.at; this.syncIngress();
  }
  sample(positionMs: number): Hand[] {
    check(this.active && !this.warming && Number.isFinite(positionMs) && positionMs >= this.position && (!this.frozen || positionMs === this.position), 'event-frontier');
    this.position = positionMs; this.at = this.base + positionMs - this.origin; this.syncIngress();
    if (this.sampledAt !== this.at) { this.sampled = this.ingress.sample(this.at); this.sampledAt = this.at; this.syncIngress(); }
    return this.sampled;
  }
  release() {
    if (!this.liveClock) return;
    const now = this.liveClock; this.liveClock = null; this.capture = null; this.warming = false; this.frozen = false;
    this.ingress.setInputClock(now); this.ingress.reset(now()); this.resetInteraction(); this.sampled = []; this.sampledAt = NaN;
  }
}
