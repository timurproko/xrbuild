import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_BYTES = 12 * 1024 * 1024;
/** The native host's record capacity per capture. */
export const MAX_EVENTS = 131072;
const MAX_CAMERA_AGE_PAIRS = 65536;
const stages = ['paint', 'copy', 'copyComplete', 'present', 'sync', 'camera', 'member', 'inference', 'raw', 'wire', 'admit', 'draw', 'sample', 'anchor', 'direct', 'pageIpc', 'drawnWrist', 'poseWrist'] as const;
const [PAINT, COPY, COMPLETE, PRESENT, SYNC, CAMERA, MEMBER, INFERENCE, RAW, WIRE, ADMIT, DRAW, SAMPLE, ANCHOR, , PAGE_IPC, DRAWN_WRIST, POSE_WRIST] = stages.map((_, i) => i + 1);
/** A host built before wrist records counts drops for the kinds up to `pageIpc`. */
const DROPS_BEFORE_WRISTS = PAGE_IPC;
// A wrist kind adds its x, y, z in micrometres, panel frame.
type Event = [kind: number, a: number, b: number, c: number, d: number, at: number, end: number, ...um: number[]];
const uint = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
const int = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && Math.abs(x) <= 0x7fffffff;
const time = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const wrist = (kind: number) => kind === DRAWN_WRIST || kind === POSE_WRIST;

/** Never serve the native file verbatim. Keep only the versioned numeric schema. */
export function parseHandTimeline(bytes: Uint8Array) {
  if (bytes.byteLength > MAX_BYTES) throw new Error('Timeline exceeds its export bound');
  const row = JSON.parse(new TextDecoder().decode(bytes));
  if (!row || row.version !== 1 || row.drawToPaint !== false || !time(row.startQpcMs) || !time(row.endQpcMs) || row.endQpcMs < row.startQpcMs ||
    typeof row.pageTailUnknown !== 'boolean' || !Array.isArray(row.drops) || ![DROPS_BEFORE_WRISTS, stages.length].includes(row.drops.length) || !row.drops.every(uint) ||
    !Array.isArray(row.events) || row.events.length > MAX_EVENTS) throw new Error('Invalid timeline');
  const events: Event[] = [];
  for (const e of row.events) {
    if (!Array.isArray(e) || !e.slice(0, 5).every(uint) || e[0] < PAINT || e[0] > stages.length || e[0] === PAGE_IPC || !time(e[5]) || !time(e[6]) ||
      e.length !== (wrist(e[0]) ? 10 : 7) || !e.slice(7).every(int)) throw new Error('Invalid timeline event');
    events.push(e as Event);
  }
  return { version: 1, drawToPaint: false, startQpcMs: row.startQpcMs as number, endQpcMs: row.endQpcMs as number,
    drops: row.drops as number[], pageTailUnknown: row.pageTailUnknown as boolean, events };
}

type Trace = ReturnType<typeof parseHandTimeline>;
const stats = (values: number[]) => {
  const sorted = values.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  const at = (p: number) => sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
  return { count: sorted.length, p50: at(.5), p95: at(.95) };
};
const key2 = (a: number, b: number) => `${a}:${b}`;
function keyed(events: Event[], key: (event: Event) => string | number) {
  const byId = new Map<string | number, Event | null>();
  for (const e of events) { const k = key(e); byId.set(k, byId.has(k) ? null : e); }
  return byId;
}
const grouped = (events: Event[], key: (event: Event) => string) => {
  const groups = new Map<string, Event[]>();
  for (const event of events) { const k = key(event), group = groups.get(k); if (group) group.push(event); else groups.set(k, [event]); }
  return groups;
};

export function summarizeHandTimeline(trace: Trace) {
  const bins: Event[][] = Array.from({ length: stages.length + 1 }, () => []);
  for (const e of trace.events) bins[e[0]].push(e);
  const seconds = (trace.endQpcMs - trace.startQpcMs) / 1000;
  const cadence = (events: Event[]) => {
    const times = events.map(e => e[5]).sort((a, b) => a - b);
    return { count: times.length, hz: times.length && seconds > 0 ? times.length / seconds : null,
      gapMs: stats(times.slice(1).map((t, i) => t - times[i])) };
  };
  const camera = grouped(bins[CAMERA], e => key2(e[1], e[2]));
  const rawSources = grouped(bins[RAW], e => String(e[1]));
  const raw = keyed(bins[RAW], e => key2(e[1], e[2])), wire = keyed(bins[WIRE], e => e[3]);
  const admissions = keyed(bins[ADMIT], e => key2(e[1], e[2]));
  const draws = keyed(bins[DRAW], e => key2(e[1], e[2])), samples = keyed(bins[SAMPLE], e => key2(e[1], e[2]));
  const submitted = keyed(bins[COPY], e => e[1]), present = keyed(bins[PRESENT], e => e[1]);
  const cameraFrames = keyed(bins[CAMERA], e => `${e[1]}:${e[2]}:${e[3]}`);
  const memberEdges = new Set<string>(), arrivalsBySet = new Map<string, number[]>();
  let duplicateCameraMemberships = 0;
  for (const m of bins[MEMBER]) {
    const edge = `${m[1]}:${m[2]}:${m[3]}:${m[4]}`;
    if (memberEdges.has(edge)) { duplicateCameraMemberships++; continue; }
    memberEdges.add(edge);
    const frame = cameraFrames.get(`${m[1]}:${m[3]}:${m[4]}`);
    if (!frame) continue;
    const set = key2(m[1], m[2]), arrivals = arrivalsBySet.get(set);
    if (arrivals) arrivals.push(frame[5]);
    else arrivalsBySet.set(set, [frame[5]]);
  }
  const matchedImages = new Map<number, Event>(), sampledWires = new Set<number>();
  const cameraAge: number[] = [], sampleAge: number[] = [], drawAge: number[] = [], admissionDelay: number[] = [];
  let cameraAgePairsOmitted = 0;
  for (const r of bins[RAW]) if (r[3]) {
    const arrivals = arrivalsBySet.get(key2(r[1], r[3]));
    if (!arrivals) continue;
    // Distinct raw publications may still reference the same set. Bound both the
    // derived samples and pair evaluations; count the omitted suffix in O(1) per raw row.
    const take = Math.min(arrivals.length, MAX_CAMERA_AGE_PAIRS - cameraAge.length);
    for (let i = 0; i < take; i++) cameraAge.push(r[5] - arrivals[i]);
    cameraAgePairsOmitted += arrivals.length - take;
  }
  for (const a of bins[ADMIT]) {
    const sent = wire.get(a[2]);
    if (sent) admissionDelay.push(a[5] - sent[5]);
  }
  for (const anchor of bins[ANCHOR]) {
    const [_, document, drawId, seq] = anchor;
    const a = admissions.get(key2(document, seq)), w = wire.get(seq);
    const draw = draws.get(key2(document, drawId)), s = samples.get(key2(document, drawId));
    if (!a || !w || !draw?.[3] || !s || s[5] < a[5]) continue;
    const capture = raw.get(key2(w[1], w[2]))?.[6];
    sampledWires.add(seq);
    if (capture) { sampleAge.push(s[5] - capture); drawAge.push(draw[6] - capture); }
  }
  for (const event of [...bins[SYNC]].sort((a, b) => a[5] - b[5])) {
    const attempt = present.get(event[1]), copy = attempt && submitted.get(attempt[2]);
    if (attempt?.[3] === 1 && attempt[4] === 0 && copy?.[3] === 1 && !matchedImages.has(copy[1])) matchedImages.set(copy[1], event);
  }
  const copyCompletions = new Set(bins[COMPLETE].map(e => e[1]));
  const matchedPresents = new Set(bins[SYNC].map(e => e[1]));
  const admittedWire = new Set(bins[ADMIT].filter(e => wire.has(e[2])).map(e => e[2]));
  const publishedRaw = new Set(bins[WIRE].map(e => key2(e[1], e[2])));
  return {
    seconds, drawToPaint: false, pageTailUnknown: trace.pageTailUnknown, drops: Object.fromEntries(stages.map((name, i) => [name, trace.drops[i]])),
    rates: { ...Object.fromEntries([PAINT, COPY, PRESENT, SYNC, INFERENCE, RAW, WIRE, ADMIT, DRAW].map(i => [stages[i - 1], cadence(bins[i])])),
      matchedImages: cadence([...matchedImages.values()]), cameras: Object.fromEntries([...camera].map(([id, rows]) => [id, cadence(rows)])),
      rawSources: Object.fromEntries([...rawSources].map(([id, rows]) => [id, cadence(rows)])) },
    agesMs: { inference: stats(bins[INFERENCE].map(e => e[6] - e[5])), cameraToRaw: stats(cameraAge),
      channelToAdmission: stats(admissionDelay), observationAtSample: stats(sampleAge), observationAtDrawReturn: stats(drawAge),
      submitToObservedCompletion: stats(bins[COMPLETE].flatMap(e => { const c = submitted.get(e[1]); return c ? [e[5] - c[5]] : []; })) },
    counts: { duplicateCameraMemberships, cameraAgePairsOmitted, rawWithoutWire: bins[RAW].filter(e => !publishedRaw.has(key2(e[1], e[2]))).length,
      wireWithoutAdmission: bins[WIRE].filter(e => !admittedWire.has(e[3])).length, distinctSampledPublications: sampledWires.size,
      copyWithoutObservedCompletion: bins[COPY].filter(e => !copyCompletions.has(e[1])).length,
      successfulPresentWithoutSync: bins[PRESENT].filter(e => !e[4] && !matchedPresents.has(e[1])).length,
      partialPresents: bins[PRESENT].filter(e => e[2] && !e[3]).length,
      drawsWithUnavailableOrOmittedInputs: bins[DRAW].filter(e => !e[3] || e[4]).length,
      targetsWithUnavailableClockMapping: bins[SAMPLE].filter(e => !e[6]).length },
  };
}

export type TimelineStatus = { projectId: string; id: string; phase: 'capturing' | 'unavailable' | 'ready'; summary?: ReturnType<typeof summarizeHandTimeline> };

/** The panel supplies a nonce, never an output path. The native process creates the exclusive directory. */
export function handTimelineEnvironment(env: NodeJS.ProcessEnv, ticket?: string): NodeJS.ProcessEnv {
  const clean = Object.fromEntries(Object.entries(env).filter(([key]) => key.toUpperCase() !== 'APP_HAND_TIMELINE_TICKET'));
  return ticket ? { ...clean, APP_HAND_TIMELINE_TICKET: ticket } : clean;
}

export class HandTimelineStore {
  private current?: { status: TimelineStatus; data?: Trace; dir: string; deadline: number; reading?: Promise<boolean>; timer?: NodeJS.Timeout };
  private readonly root: () => string;
  private readonly changed: (status?: TimelineStatus) => void;
  constructor(root: () => string, changed: (status?: TimelineStatus) => void) {
    this.root = root;
    this.changed = changed;
  }

  start(projectId: string) {
    this.close();
    const id = randomBytes(16).toString('hex');
    const status: TimelineStatus = { projectId, id, phase: 'capturing' };
    const current = this.current = { status, dir: path.resolve(this.root(), `hand-timeline-${id}`), deadline: Date.now() + 120_000 };
    this.changed(status);
    this.schedule(current);
    return id;
  }

  private schedule(current: NonNullable<HandTimelineStore['current']>) {
    current.timer = setTimeout(async () => {
      if (this.current !== current || await this.read(current) || this.current !== current) return;
      if (Date.now() >= current.deadline) this.unavailable(current);
      else this.schedule(current);
    }, 1000).unref();
  }

  stopped(id?: string) {
    const current = this.current;
    if (!current || current.status.id !== id || current.status.phase !== 'capturing') return;
    clearTimeout(current.timer);
    // A poll that raced process exit may have opened before the atomic rename.
    void this.read(current).then(async ok => { if (!ok && this.current === current && !(await this.read(current))) this.unavailable(current); });
  }

  download(projectId: string, id: string) {
    const current = this.current;
    if (current?.status.projectId === projectId && current.status.id === id && current.data)
      return { ...current.data, summary: current.status.summary };
    return null;
  }

  close() {
    const current = this.current;
    this.current = undefined;
    if (current) { clearTimeout(current.timer); this.changed(); }
  }

  private unavailable(current: NonNullable<HandTimelineStore['current']>) {
    if (this.current !== current || current.status.phase !== 'capturing') return;
    current.status = { ...current.status, phase: 'unavailable' };
    this.changed(current.status);
  }

  private async read(current: NonNullable<HandTimelineStore['current']>) {
    return current.reading ??= (async () => {
      let file: Awaited<ReturnType<typeof fs.open>> | undefined;
      const target = path.join(current.dir, 'trace.json');
      try {
        const real = await fs.realpath(target);
        if (real.toLowerCase() !== target.toLowerCase()) return false;
        const before = await fs.lstat(target);
        if (!before.isFile() || before.size > MAX_BYTES) return false;
        file = await fs.open(target, 'r');
        const opened = await file.stat();
        if (!opened.isFile() || opened.ino !== before.ino || opened.dev !== before.dev || opened.size !== before.size) return false;
        const bytes = Buffer.alloc(opened.size);
        const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
        if (bytesRead !== bytes.length) return false;
        const trace = parseHandTimeline(bytes), summary = summarizeHandTimeline(trace);
        await file.close(); file = undefined;
        await fs.unlink(target).then(() => fs.rmdir(current.dir)).catch(() => {});
        if (this.current !== current) return false;
        current.data = trace;
        current.status = { ...current.status, phase: 'ready', summary };
        this.changed(current.status);
        return true;
      } catch { return false; }
      finally { if (file) await file.close().catch(() => {}); }
    })().finally(() => { current.reading = undefined; });
  }
}
