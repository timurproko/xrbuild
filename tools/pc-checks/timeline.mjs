// The hand timeline summary of the PC checks (docs/pc-checks.md): the readings of a hand timeline export and the lines a
// check's log prints for them. Kept apart from pc-checks.mjs because it only reads the export; pc-checks.mjs re-exports
// it and uses its percentile and number format for every other summary, so all of a log's numbers read alike.

export const pct = (values, p) => { const s = values.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(s.length * p) - 1)] : null; };
export const fmt = x => x === null || x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(1);
export const median = values => pct(values, 0.5);

/**
 * The report's Hand timeline reading for a run's timeline `{ phase, error }` and the export it downloaded, or null. An export the
 * panel made ready that did not download is stored but not opened, which fails the run; one never made ready is missing.
 */
export function timelineReading(timeline, trace) {
  const stored = timeline?.phase === 'ready';
  return { label: 'Hand timeline', stored, opened: !!trace,
    ...(trace ? {} : { reason: stored ? timeline.error ?? 'The ready export did not download.' : `No hand timeline export (${timeline?.phase ?? 'none started'}).` }) };
}

// Hand timeline summary. The event layout (kind codes and fields) is the panel's hand timeline export (docs/debug.md).
const row = (label, values) => `${label.padEnd(26)} p50 ${fmt(pct(values, .5)).padStart(6)}  p95 ${fmt(pct(values, .95)).padStart(6)}  p5 ${fmt(pct(values, .05)).padStart(6)}  n ${values.filter(Number.isFinite).length}`;
const firstAtOrAfter = (sorted, t, key) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (key(sorted[m]) < t) lo = m + 1; else hi = m; } return lo; };

/** Hand timeline record kinds; a wrist kind adds x, y, z in micrometres, panel frame. */
const K = { paint: 1, copy: 2, complete: 3, present: 4, sync: 5, camera: 6, member: 7, inference: 8, raw: 9, wire: 10, admit: 11, draw: 12, sample: 13, anchor: 14, drawnWrist: 17, poseWrist: 18 };
/** A host that records no wrist counts drops per kind up to `pageIpc` (16). */
const DROPS_BEFORE_WRISTS = 16;
const metres = e => [e[7] / 1e6, e[8] / 1e6, e[9] / 1e6];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * How evenly the drawn wrist steps, as `packages/sdk/test/hand-steps.test.ts` measures a replay. The hand's true path is
 * the tracker's own wrist at each pose's capture time, each pose the mean of the 7 poses centred on it within 70 ms, read
 * at each draw's display target. A step counts between consecutive draws of a hand that is not coasting, while the true
 * wrist moves faster than 0.3 m/s. `uneven`: the share of steps along the direction of travel under half or over 1.5 times
 * the true one; `errorMm`: their root mean square difference; `lagMm`: how far the drawn wrist trails the true one on
 * average. Capture times are frame arrivals, a few ms after exposure, so the lag reads a little short.
 */
export function wristSteps(drawn, poses) {
  const byHand = rows => {
    const m = new Map();
    for (const r of rows) { const k = `${r[1]}:${r[3]}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  };
  const posesOf = byHand(poses);
  let draws = 0, uneven = 0, error2 = 0, lag = 0;
  for (const [hand, rows] of byHand(drawn)) {
    const track = [...new Map((posesOf.get(hand) ?? []).map(p => [p[2], p])).values()].sort((a, b) => a[5] - b[5]);
    const path = track.map((p, i) => {
      const near = track.slice(Math.max(0, i - 3), i + 4).filter(q => Math.abs(q[5] - p[5]) < 70).map(metres);
      return { t: p[5], at: [0, 1, 2].map(k => near.reduce((sum, q) => sum + q[k], 0) / near.length) };
    });
    const truthAt = t => {
      const i = firstAtOrAfter(path, t, p => p.t);
      if (path[i]?.t === t) return path[i].at;
      const a = path[i - 1], b = path[i];
      if (!a || !b || b.t - a.t > 50) return null;
      const k = (t - a.t) / (b.t - a.t);
      return [0, 1, 2].map(j => a.at[j] + (b.at[j] - a.at[j]) * k);
    };
    let before = null;
    for (const d of [...rows].sort((a, b) => a[2] - b[2])) {
      const truth = d[4] === 0 && d[6] > 0 ? truthAt(d[6]) : null;
      const now = truth ? { id: d[2], t: d[6], drawn: metres(d), truth } : null, from = before;
      before = now;
      if (!now || !from || now.id !== from.id + 1 || now.t <= from.t) continue;
      const real = dist3(now.truth, from.truth);
      if (real / ((now.t - from.t) / 1000) < 0.3) continue;
      const along = (a, b) => [0, 1, 2].reduce((sum, k) => sum + (b[k] - a[k]) * (now.truth[k] - from.truth[k]) / real, 0);
      const step = along(from.drawn, now.drawn);
      draws++;
      if (step < 0.5 * real || step > 1.5 * real) uneven++;
      error2 += (step - real) ** 2;
      lag += along(now.drawn, now.truth);
    }
  }
  return { draws, uneven: draws ? uneven / draws : null, errorMm: draws ? Math.sqrt(error2 / draws) * 1000 : null, lagMm: draws ? lag / draws * 1000 : null };
}

/**
 * The display refreshes between the first and last picture the display took, and how many of them showed a picture that an
 * earlier refresh already showed. A refresh is counted from the time of its DXGI sync, on the grid of the median gap between
 * syncs (the display's refresh counters read 0 on some displays), and the pictures are the page copies the syncs belong to.
 */
export function refreshRepeats(syncs, presentById) {
  const rows = [...syncs].sort((a, b) => a[5] - b[5]);
  if (rows.length < 2) return { total: 0, repeated: 0, pictures: 0 };
  const gaps = rows.slice(1).map((e, i) => e[5] - rows[i][5]).filter(g => g < 25);
  const period = median(gaps) ?? 1000 / 60;
  const pictures = new Set();
  for (const sync of rows) {
    const present = presentById.get(sync[1]);
    pictures.add(present ? present[2] : `sync-${sync[1]}`);
  }
  const total = Math.round((rows.at(-1)[5] - rows[0][5]) / period) + 1;
  return { total, repeated: Math.max(0, total - pictures.size), pictures: pictures.size };
}

/**
 * Presents made while an earlier picture was still unshown (XR2-593: one queued picture doubled present to sync to two refreshes).
 * `presents` are sorted by start (field 5); an earlier present counts as queued while its sync (field 5 of `syncByPresent`) is later
 * than this start. A present with no sync was replaced before it showed, so it queues nothing.
 */
export function queuedAhead(presents, syncByPresent) {
  let queued = 0;
  presents.forEach((p, i) => {
    for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
      const s = syncByPresent.get(presents[j][1]);
      if (s && s[5] > p[5]) { queued++; return; }
    }
  });
  return { presents: presents.length, queued, share: presents.length ? (100 * queued) / presents.length : null };
}

/** Wrist speed bins of the jitter readings, m/s (XR2-660): the tracker's noise grows with speed, so one figure would hide it. */
export const SPEED_BINS = [0, 0.05, 0.15, 0.3, 0.5, 0.8, Infinity];
const binName = i => i === SPEED_BINS.length - 2 ? `over ${SPEED_BINS[i]}` : `${SPEED_BINS[i]}-${SPEED_BINS[i + 1]}`;
const rmsOf = values => values.length ? Math.sqrt(values.reduce((sum, x) => sum + x * x, 0) / values.length) : null;

/**
 * The residual of each wrist from the quadratic through the 7 around it (least squares per axis), with the speed that
 * quadratic gives at that wrist. A wrist whose 7 span more than 140 ms (a gap in the track) gives none. `points` are
 * `{ t, p }`, time in ms and position in metres, sorted by time. Residuals and speeds are in metres and m/s.
 */
export function wristResiduals(points) {
  const det = A => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  const out = [];
  for (let i = 3; i + 3 < points.length; i++) {
    const w = points.slice(i - 3, i + 4);
    if (w[6].t - w[0].t > 140) continue;
    const t0 = points[i].t, fit = [], vel = [];
    for (let axis = 0; axis < 3; axis++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
      for (const q of w) { const x = (q.t - t0) / 1000, y = q.p[axis]; s0++; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4; y0 += y; y1 += x * y; y2 += x * x * y; }
      const M = [[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]], Y = [y0, y1, y2], D = det(M);
      const column = k => M.map((row, r) => row.map((v, c) => c === k ? Y[r] : v));
      fit.push(det(column(0)) / D); vel.push(det(column(1)) / D);
    }
    out.push({ t: t0, r: Math.hypot(...[0, 1, 2].map(k => points[i].p[k] - fit[k])), speed: Math.hypot(...vel) });
  }
  return out;
}

/** RMS of residuals in mm: per speed bin, while moving (over 0.3 m/s) and while still (under 0.05 m/s). RMS is null with no residual. */
export function jitterReadings(residuals) {
  const mm = keep => residuals.filter(keep).map(x => x.r * 1000);
  const reading = values => ({ rms: rmsOf(values), n: values.length });
  return {
    bins: SPEED_BINS.slice(0, -1).map((low, i) => ({ name: binName(i), ...reading(mm(x => x.speed >= low && x.speed < SPEED_BINS[i + 1])) })),
    moving: reading(mm(x => x.speed > 0.3)),
    still: reading(mm(x => x.speed < 0.05)),
  };
}

/** The tracker's wrists of each hand as one track: a pose counted once by its sequence, ordered by capture time (field 5). */
function poseTracks(poses) {
  const hands = new Map();
  for (const p of poses) { const k = `${p[1]}:${p[3]}`; if (!hands.has(k)) hands.set(k, new Map()); hands.get(k).set(p[2], p); }
  return new Map([...hands].map(([hand, bySequence]) => [hand, [...bySequence.values()].sort((a, b) => a[5] - b[5])]));
}

/** The hand tracker's wrist jitter by speed, from the tracker wrists of every hand (a window never spans two hands). */
export function poseJitter(poses) {
  const residuals = [];
  for (const track of poseTracks(poses).values()) residuals.push(...wristResiduals(track.map(p => ({ t: p[5], p: metres(p) }))));
  return jitterReadings(residuals);
}

/** The drawn wrist's jitter: the same residual over the 7 draws around each, at their display targets, coasting draws left out. */
export function drawnJitter(drawn) {
  const hands = new Map();
  for (const d of drawn) if (d[4] === 0 && d[6] > 0) { const k = `${d[1]}:${d[3]}`; if (!hands.has(k)) hands.set(k, []); hands.get(k).push(d); }
  const residuals = [];
  for (const rows of hands.values()) residuals.push(...wristResiduals(rows.sort((a, b) => a[2] - b[2]).map(d => ({ t: d[6], p: metres(d) }))));
  return jitterReadings(residuals);
}

/**
 * How old the pose a draw used was, in ms: at the page's sample and at the draw's display target. The pose is the newest
 * one the page had admitted of the drawn hand when it sampled. `admits` maps a pose's sequence to its admission time and
 * `samples` a draw (`document:id`) to its sample record (time in field 5, display target in field 6).
 */
export function poseAges(drawn, poses, admits, samples) {
  const lists = new Map();
  for (const [hand, track] of poseTracks(poses)) lists.set(hand, track.filter(p => admits.has(p[2])).map(p => ({ admit: admits.get(p[2]), capture: p[5] })).sort((a, b) => a.admit - b.admit));
  const atSample = [], atTarget = [];
  for (const d of drawn) {
    const s = d[4] === 0 ? samples.get(`${d[1]}:${d[2]}`) : null, list = lists.get(`${d[1]}:${d[3]}`);
    if (!s || !list) continue;
    const pose = list[firstAtOrAfter(list, s[5] + 1e-6, q => q.admit) - 1];
    if (!pose) continue;
    atSample.push(s[5] - pose.capture);
    if (s[6] > 0) atTarget.push(s[6] - pose.capture);
  }
  return { atSample, atTarget };
}

/** How long the page holds a hand that left the tracker's results (`graceMs` of the hand filter, packages/runtime/src/hands.ts). */
export const HAND_HOLD_MS = 400;

/**
 * Hands the tracker lost, counted as the page's Hand drops reading counts them (hand-display-timing.ts): a hand missing
 * from tracker results that kept coming, and back within the hold, is a drop; back only after the hold, a lost hand. A
 * hand is missing between two of its poses when they are 1.5 results apart or more and a result lies between them.
 * `results` are the capture times of every tracker result, ms.
 */
export function handLosses(poses, results) {
  const times = [...results].sort((a, b) => a - b);
  const interval = median(times.slice(1).map((t, i) => t - times[i]).filter(g => g < 100));
  const out = { results: times.length, drops: 0, lost: 0 };
  if (interval === null) return out;
  for (const track of poseTracks(poses).values()) {
    for (let i = 1; i < track.length; i++) {
      const from = track[i - 1][5], to = track[i][5];
      if (to - from < 1.5 * interval) continue;
      const between = firstAtOrAfter(times, to - interval / 2, t => t) - firstAtOrAfter(times, from + interval / 2, t => t);
      if (between < 1) continue;
      if (to - from <= HAND_HOLD_MS) out.drops++; else out.lost++;
    }
  }
  return out;
}

export function analyseTimeline(trace) {
  const by = Object.fromEntries(Object.keys(K).map(k => [k, []]));
  const names = Object.fromEntries(Object.entries(K).map(([k, v]) => [v, k]));
  for (const e of trace.events) if (names[e[0]]) by[names[e[0]]].push(e);
  const seconds = (trace.endQpcMs - trace.startQpcMs) / 1000;
  // An ID seen twice is ambiguous and joins nothing.
  const unique = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); m.set(k, m.has(k) ? null : r); } return m; };
  const out = {};

  // Camera to page: oldest camera arrival of the frame set behind a hand publication, to the page's admission of it.
  const cameraFrames = unique(by.camera, e => `${e[1]}:${e[2]}:${e[3]}`);
  const setArrivals = new Map();
  for (const m of by.member) {
    const f = cameraFrames.get(`${m[1]}:${m[3]}:${m[4]}`); if (!f) continue;
    const k = `${m[1]}:${m[2]}`; setArrivals.set(k, Math.min(setArrivals.get(k) ?? Infinity, f[5]));
  }
  const raw = unique(by.raw, e => `${e[1]}:${e[2]}`), wire = unique(by.wire, e => e[3]);
  out.cameraToPage = []; out.captureToPage = []; out.cameraToPublish = []; out.inference = by.inference.map(e => e[6] - e[5]);
  for (const a of by.admit) {
    const w = wire.get(a[2]), r = w && raw.get(`${w[1]}:${w[2]}`); if (!r) continue;
    const oldest = r[3] ? setArrivals.get(`${r[1]}:${r[3]}`) : undefined;
    if (oldest !== undefined) out.cameraToPage.push(a[5] - oldest);
    if (r[6] > 0) out.captureToPage.push(a[5] - r[6]);
  }
  for (const r of by.raw) { const oldest = r[3] ? setArrivals.get(`${r[1]}:${r[3]}`) : undefined; if (oldest !== undefined) out.cameraToPublish.push(r[5] - oldest); }

  // Exact native chain: paint -> copy -> first Present of that copy -> matched DXGI sync.
  const paints = [...by.paint].sort((a, b) => a[5] - b[5]);
  const copyByPaint = unique(by.copy, e => e[2]);
  const presents = [...by.present].filter(e => e[4] === 0).sort((a, b) => a[5] - b[5]);
  const firstPresentOfCopy = new Map();
  for (const p of presents) if (p[2] && !firstPresentOfCopy.has(p[2])) firstPresentOfCopy.set(p[2], p);
  const syncByPresent = unique(by.sync, e => e[1]);
  const completeByCopy = unique(by.complete, e => e[1]);
  out.paintToCopy = []; out.copyToComplete = []; out.copyToPresent = []; out.presentToSync = []; out.presentCall = [];
  const chainOfPaint = new Map();
  for (const p of paints) {
    const c = copyByPaint.get(p[1]); if (!c) continue;
    out.paintToCopy.push(c[5] - p[5]);
    const done = completeByCopy.get(c[1]); if (done) out.copyToComplete.push(done[5] - c[5]);
    const pr = firstPresentOfCopy.get(c[1]); if (!pr) continue;
    out.copyToPresent.push(pr[5] - c[5]); out.presentCall.push(pr[6] - pr[5]);
    const s = syncByPresent.get(pr[1]);
    if (s) out.presentToSync.push(s[5] - pr[5]);
    chainOfPaint.set(p[1], { present: pr[5], sync: s ? s[5] : null });
  }

  // Draw to paint has no shared ID, so it is bounded: the first paint after the draw ended (fast) or the second (slow).
  const draws = [...by.draw].filter(e => e[6] >= e[5]).sort((a, b) => a[6] - b[6]);
  const samples = unique(by.sample, e => `${e[1]}:${e[2]}`);
  const anchorsOf = new Map();
  for (const a of by.anchor) { const k = `${a[1]}:${a[2]}`; if (!anchorsOf.has(k)) anchorsOf.set(k, []); anchorsOf.get(k).push(a[3]); }
  const presentStarts = presents.map(p => p[5]);
  const lead = [];
  for (const k of ['drawToPaintFast', 'drawToPaintSlow', 'sampleToDraw', 'drawCpu', 'sampleToSyncFast', 'sampleToSyncSlow', 'missFast', 'missSlow', 'eyeToSyncFast', 'eyeToSyncSlow', 'captureToSyncFast', 'captureToSyncSlow']) out[k] = [];
  for (const d of draws) {
    const s = samples.get(`${d[1]}:${d[2]}`);
    out.drawCpu.push(d[6] - d[5]);
    const i = firstAtOrAfter(paints, d[6], e => e[5]);
    const fast = paints[i], slow = paints[i + 1];
    if (fast) out.drawToPaintFast.push(fast[5] - d[6]);
    if (slow) out.drawToPaintSlow.push(slow[5] - d[6]);
    if (!s) continue;
    out.sampleToDraw.push(d[6] - s[5]);
    if (s[6] > 0) lead.push(s[6] - s[5]);
    // The eyes the page drew with were published just before the last Present that started before its sample.
    const j = firstAtOrAfter(presentStarts, s[5], t => t) - 1;
    const eyeAt = j >= 0 ? presentStarts[j] : null;
    const captures = (anchorsOf.get(`${d[1]}:${d[2]}`) ?? []).map(seq => { const w = wire.get(seq), r = w && raw.get(`${w[1]}:${w[2]}`); return r && r[6] > 0 ? r[6] : null; }).filter(x => x !== null);
    const capture = captures.length ? Math.max(...captures) : null;
    for (const [name, paint] of [['Fast', fast], ['Slow', slow]]) {
      const chain = paint && chainOfPaint.get(paint[1]);
      if (!chain || chain.sync === null) continue;
      out[`sampleToSync${name}`].push(chain.sync - s[5]);
      if (s[6] > 0) out[`miss${name}`].push(chain.sync - s[6]);
      if (eyeAt !== null) out[`eyeToSync${name}`].push(chain.sync - eyeAt);
      if (capture !== null) out[`captureToSync${name}`].push(chain.sync - capture);
    }
  }
  out.lookAhead = lead;
  out.queuedAhead = queuedAhead(presents, syncByPresent);
  out.refreshes = refreshRepeats(by.sync, unique(by.present, e => e[1]));
  const gaps = list => list.slice(1).map((t, i) => t - list[i]);
  out.presentGap = gaps(presentStarts);
  const rate = n => seconds > 0 ? n / seconds : 0;
  out.rates = { draw: rate(draws.length), paint: rate(paints.length), present: rate(presents.length), sync: rate(by.sync.length), raw: rate(by.raw.length), admit: rate(by.admit.length) };
  out.counts = { draws: draws.length, samples: by.sample.length, paints: paints.length, copies: by.copy.length, wholeCopies: by.copy.filter(e => e[3] === 1).length, presents: presents.length, syncs: by.sync.length, cameras: by.camera.length, raws: by.raw.length, admits: by.admit.length, anchors: by.anchor.length, drawnWrists: by.drawnWrist.length, poseWrists: by.poseWrist.length };
  out.wristsRecorded = (trace.drops ?? []).length > DROPS_BEFORE_WRISTS;
  out.wristSteps = wristSteps(by.drawnWrist, by.poseWrist);
  out.poseJitter = poseJitter(by.poseWrist);
  out.drawnJitter = drawnJitter(by.drawnWrist);
  out.poseAge = poseAges(by.drawnWrist, by.poseWrist, new Map(by.admit.map(e => [e[2], e[5]])), samples);
  out.handLoss = handLosses(by.poseWrist, [...raw.values()].filter(r => r && r[6] > 0).map(r => r[6]));
  out.seconds = seconds;
  out.drops = trace.drops ?? [];
  out.pageTailUnknown = trace.pageTailUnknown;
  return out;
}

const wristRow = a => `${'wrist steps'.padEnd(26)} ${
  !a.wristsRecorded ? 'not recorded: this host records no wrist. Use Update, then Rebuild in the panel, and run the check again.'
  : !a.counts.drawnWrists ? 'no drawn wrist: no hand was drawn, or the app was built before wrist records.'
  : !a.wristSteps.draws ? `none with the hand moving faster than 0.3 m/s, of ${a.counts.drawnWrists} drawn wrists`
  : `uneven ${(a.wristSteps.uneven * 100).toFixed(0)}%  step error ${a.wristSteps.errorMm.toFixed(2)} mm  lag ${a.wristSteps.lagMm.toFixed(1)} mm  n ${a.wristSteps.draws}`}`;

/** The hand tracker's wrist jitter by speed: RMS residual of each tracker wrist from the quadratic through the 7 around it, mm (n). */
const jitterRow = a => `${'wrist jitter by speed'.padEnd(26)} ${
  !a.wristsRecorded ? 'not recorded: this host records no wrist. Use Update, then Rebuild in the panel, and run the check again.'
  : !a.counts.poseWrists ? 'no tracker wrist: hand tracking gave no pose to the page.'
  : `${a.poseJitter.bins.map(b => `${b.name} m/s ${b.rms === null ? '-' : b.rms.toFixed(2)} (${b.n})`).join(' | ')} mm`}`;

export function timelineReport(a, label) {
  return [
    `Hand timeline | ${label} | ${a.seconds.toFixed(1)} s`,
    `rates/s draw ${a.rates.draw.toFixed(1)} paint ${a.rates.paint.toFixed(1)} present ${a.rates.present.toFixed(1)} sync ${a.rates.sync.toFixed(1)} hands ${a.rates.raw.toFixed(1)} admit ${a.rates.admit.toFixed(1)}`,
    `counts ${Object.entries(a.counts).map(([k, v]) => `${k} ${v}`).join(' ')} | drops ${a.drops.reduce((x, y) => x + y, 0)} tail ${a.pageTailUnknown ? 'unknown' : 'ok'}`,
    row('look-ahead used (ms)', a.lookAhead),
    row('camera->page', a.cameraToPage),
    row('capture->page', a.captureToPage),
    row('camera->publish', a.cameraToPublish),
    row('inference', a.inference),
    row('sample->draw end', a.sampleToDraw),
    row('draw->paint fast', a.drawToPaintFast),
    row('draw->paint slow', a.drawToPaintSlow),
    row('paint->copy', a.paintToCopy),
    row('copy->gpu done seen', a.copyToComplete),
    row('copy->present', a.copyToPresent),
    row('present call', a.presentCall),
    row('present->sync', a.presentToSync),
    row('present gap', a.presentGap),
    row('sample->sync fast', a.sampleToSyncFast),
    row('sample->sync slow', a.sampleToSyncSlow),
    row('sync-target fast', a.missFast),
    row('sync-target slow', a.missSlow),
    row('eye poll->sync fast', a.eyeToSyncFast),
    row('eye poll->sync slow', a.eyeToSyncSlow),
    row('capture->sync fast', a.captureToSyncFast),
    row('capture->sync slow', a.captureToSyncSlow),
    `queued ahead ${a.queuedAhead.queued} of ${a.queuedAhead.presents} presents had an earlier picture still unshown${a.queuedAhead.share === null ? '' : ` (${a.queuedAhead.share.toFixed(0)}%)`}`,
    `refreshes ${a.refreshes.total}, of which ${a.refreshes.repeated} showed a picture again (${a.refreshes.pictures} pictures)`,
    jitterRow(a),
    wristRow(a),
  ].join('\n');
}
