// The PC checks' summaries: the lines each check's Results section is built from its samples, timelines and host log.
// They only read what a run collected and write nothing, so they stay apart from the engine that runs the checks.
import { fmt, median, pct } from './timeline.mjs';

/** The seconds a phase is left to settle before its samples count. */
export const SETTLE_S = 10;

// The host logs each change of its camera image stream with the seconds since it started.
export const CAMERA_IMAGES = /^\s*([\d.]+) \[host\] camera images (on|off)\b/;

export const lowest = values => pct(values, 0);

export function phaseSummary(phase) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  const page = settled.map(s => s.pageFps), hands = settled.map(s => s.handsHz);
  const seen = phase.samples.filter(s => s.hands > 0).length;
  return `${phase.name.padEnd(9)} page ${fmt(median(page))} fps (lowest ${fmt(lowest(page))}) | hands ${fmt(median(hands))} fps (lowest ${fmt(lowest(hands))}) | a hand seen in ${seen} of ${phase.samples.length} s`;
}

export function sampleTable(phase) {
  return [`${phase.name}, every second: s | page fps | hand fps | hands | hand state`,
    ...phase.samples.map(s => `${String(s.t).padStart(4)} | ${fmt(s.pageFps).padStart(6)} | ${fmt(s.handsHz).padStart(6)} | ${s.hands ?? '-'} | ${s.handState}${s.handText ? `: ${s.handText}` : ''}`)];
}

// Hosts name tracking rates in fps; hosts built before that change wrote Hz.
function pacingByPhase(lines) {
  const phases = new Map();
  let sync = null, eye = null, images = null;
  for (const line of lines) {
    const g = /frame governor (on|off), lowest (\d+) fps, tracking target (\d+) (?:fps|Hz), step (\d+) fps/.exec(line);
    if (g) { sync = g[1] === 'off' ? 'Sync off' : `Sync on (Render ${g[2]}, Tracking ${g[3]}, Rate step ${g[4]})`; continue; }
    // The page logs Eye width only when it changes what it draws, so a run at Full has no such line until Panel.
    const e = /\[render\] eye width (?:full\b|panel: drawn (\d+x\d+))/.exec(line);
    if (e) { eye = e[1] ? `Eye width Panel (drawn ${e[1]} per eye)` : 'Eye width Full'; continue; }
    const c = CAMERA_IMAGES.exec(line);
    if (c) { images = `camera images ${c[2]}`; continue; }
    const p = /pacing \(([^)]*)\): page ([\d.]+) fps, tracking ([\d.]+) (?:fps|Hz), pass ([\d.]+) ms/.exec(line);
    if (!p) continue;
    const current = [sync, eye, images].filter(Boolean).join(', ') || 'start (saved settings)';
    if (!phases.has(current)) phases.set(current, []);
    phases.get(current).push({ page: Number(p[2]), tracking: Number(p[3]), pass: Number(p[4]) });
  }
  return phases;
}

/**
 * The host's pacing reports from host.log, one line per state of Sync render with tracking, Eye width and the camera
 * images; `run` names the run when a check reads the host.log of more than one.
 */
export function pacingSummary(hostLines, run = null) {
  const out = [`Host pacing reports${run ? ` of the ${run} run` : ''}, every 5 s (median page fps, tracking fps, tracker pass ms; pass max):`];
  if (!hostLines) return [...out, 'host.log was not readable.'];
  const phases = pacingByPhase(hostLines);
  if (!phases.size) out.push('No pacing reports: the host paced frames by its clock (no hand input or no host-driven frames).');
  for (const [name, rows] of phases) out.push(`${name}: page ${fmt(median(rows.map(r => r.page)))} | tracking ${fmt(median(rows.map(r => r.tracking)))} fps | pass ${fmt(median(rows.map(r => r.pass)))} ms (max ${fmt(Math.max(...rows.map(r => r.pass)))}) | ${rows.length} reports`);
  return out;
}

export const signed = x => x === null || !Number.isFinite(x) ? '-' : `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;

/** The width x height per eye the page drew in most settled seconds of a phase, from the host's status. */
function drawnSize(phase) {
  const counts = new Map();
  for (const s of phase.samples) if (s.t >= SETTLE_S && s.eyeW && s.eyeH) { const k = `${s.eyeW}x${s.eyeH}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The results of the eyewidth check: the two rates the header fps widgets show (page and hand tracking) at Full and at
 * Panel, how wide each eye was drawn, the difference, whether this display squeezes each eye at all, and the verdict.
 * `report` is the run's { page, shown } eye width, or null when the page did not say; `verdict` is null when unasked.
 */
export function eyeWidthResults({ full, panel, report, verdict }) {
  const settled = (phase, key) => median(phase.samples.filter(s => s.t >= SETTLE_S).map(s => s[key]));
  const gap = key => { const a = settled(panel, key), b = settled(full, key); return a === null || b === null ? null : a - b; };
  const drawn = { full: drawnSize(full), panel: drawnSize(panel) };
  const out = [`Status samples after ${SETTLE_S} s settling (median, lowest):`,
    `${phaseSummary(full)} | drawn ${drawn.full ?? '-'} per eye`,
    `${phaseSummary(panel)} | drawn ${drawn.panel ?? '-'} per eye`,
    `Panel minus Full (medians): page ${signed(gap('pageFps'))} fps | hands ${signed(gap('handsHz'))} fps`];
  if (!report) out.push('The page did not say how wide the display shows each eye, so Panel drew the whole width like Full. Update XR Build, then run this again.');
  else if (report.shown >= report.page) out.push(`This display shows each eye at the page's whole width (${report.page} px), so Panel draws the same as Full here.`);
  else {
    out.push(`The display shows ${report.shown} of each ${report.page}-pixel eye, so Panel draws ${Math.round((100 * report.shown) / report.page)}% of the pixels Full draws.`);
    if (panelIgnored(panel, report)) out.push(`Panel did not take effect: the page kept drawing ${drawn.panel} per eye.`);
  }
  out.push(verdict === null ? 'What you saw at Full and Panel: not asked (unattended run).' : `What you saw at Full and Panel: ${verdict}`);
  return out;
}

/** Whether Panel drew the page's whole eye width on a display that shows less of it, so the setting did not take effect. */
const panelIgnored = (panel, report) => !!report && !!panel && report.shown < report.page && Number(drawnSize(panel)?.split('x')[0]) >= report.page;
/** The Eye width check's own failures, for the run's outcome. */
export const eyeWidthFaults = ({ panel, report }) => panelIgnored(panel, report) ? ['Panel did not take effect.'] : [];
/** Why a run that read Panel took no valid reading of it: without the page's eye width Panel draws the whole width like Full. */
export const eyeWidthGaps = report => report ? [] : ['The page did not report its eye width.'];

// The present check: the same hand timeline read with the host's present option off and on.

/** The trace without its first `skipMs`, which hold the page settling after the start (every event has its time in field 5). */
export function settledTimeline(trace, skipMs = SETTLE_S * 1000) {
  const from = trace.startQpcMs + skipMs;
  return { ...trace, startQpcMs: from, events: trace.events.filter(e => e[5] >= from) };
}

// The plan's bar for this log: the picture reaches the display within about one refresh of the call (present to sync of
// 17 ms or less) and sample to sync falls by a refresh or so. Tracking and page rates wander by a few fps between two runs.
const PRESENT_GAIN_MS = 15;
const PRESENT_TO_SYNC_MS = 17;
const RATE_LOSS_FPS = 3;
const REPEAT_RISE_POINTS = 5;

/** The readings of one variant, from its hand timeline and its status samples (null where the run gave none). */
export function presentReadings({ analysis, phase }) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  const share = analysis.refreshes.total ? (100 * analysis.refreshes.repeated) / analysis.refreshes.total : null;
  return {
    presentCall: median(analysis.presentCall), presentToSync: median(analysis.presentToSync),
    drawToPaint: [median(analysis.drawToPaintFast), median(analysis.drawToPaintSlow)],
    sampleToSync: [median(analysis.sampleToSyncFast), median(analysis.sampleToSyncSlow)],
    pageFps: median(settled.map(s => s.pageFps)), trackingFps: median(settled.map(s => s.handsHz)),
    queuedShare: analysis.queuedAhead.share,
    refreshes: analysis.refreshes.total, repeated: analysis.refreshes.repeated, repeatedShare: share,
  };
}

/**
 * The results of the present check: both variants side by side, then the verdict. `optionSeen` is whether the host said in its
 * log that it presented at the next refresh. The verdict names the first thing that makes the comparison meaningless, else
 * whether the option shortened sample to sync (the picture's whole way from the hand's sample to the display) and brought present to sync under one refresh, without
 * costing page or tracking fps or more repeated pictures.
 */
export function presentResults({ off, on }) {
  const a = presentReadings(off), b = presentReadings(on);
  const range = ([fast, slow]) => `${fmt(fast)} to ${fmt(slow)}`;
  const lines = [
    `Medians over the settled part of each 60-second hand timeline (after ${SETTLE_S} s), Sync off:`,
    `${''.padEnd(34)}${'option off'.padStart(16)}${'option on'.padStart(16)}`,
    ...[
      ['present call (ms)', x => fmt(x.presentCall)],
      ['present to sync (ms)', x => fmt(x.presentToSync)],
      ['draw to paint (ms)', x => range(x.drawToPaint)],
      ['sample to sync (ms)', x => range(x.sampleToSync)],
      ['presents with a picture queued ahead', x => x.queuedShare === null ? '-' : `${fmt(x.queuedShare)} %`],
      ['page (fps)', x => fmt(x.pageFps)],
      ['tracking (fps)', x => fmt(x.trackingFps)],
      ['refreshes that repeated a picture', x => x.refreshes ? `${x.repeated} of ${x.refreshes}` : '-'],
    ].map(([label, read]) => `${label.padEnd(34)}${read(a).padStart(16)}${read(b).padStart(16)}`),
  ];
  const gain = chainGain(a, b);
  const verdict = (() => {
    if (!on.optionSeen) return 'Not tested: the host did not present at the next refresh with the option on (see the present line of its host.log). Update XR Build, then run this again.';
    if (off.optionSeen) return 'Not tested: the host presented at the next refresh with the option off.';
    if (gain === null) return 'Not tested: a hand timeline gave no complete chain from sample to display. Keep a hand moving in front of the cameras for the whole recording.';
    const losses = [];
    if (a.pageFps !== null && b.pageFps !== null && a.pageFps - b.pageFps > RATE_LOSS_FPS) losses.push(`page fps fell ${fmt(a.pageFps - b.pageFps)}`);
    if (a.trackingFps !== null && b.trackingFps !== null && a.trackingFps - b.trackingFps > RATE_LOSS_FPS) losses.push(`tracking fps fell ${fmt(a.trackingFps - b.trackingFps)}`);
    if (a.repeatedShare !== null && b.repeatedShare !== null && b.repeatedShare - a.repeatedShare > REPEAT_RISE_POINTS) losses.push(`repeated refreshes rose ${fmt(b.repeatedShare - a.repeatedShare)} points`);
    if (losses.length) return `Worse: sample to sync changed by ${signed(-gain)} ms, but ${losses.join(' and ')}.`;
    if (gain >= PRESENT_GAIN_MS && b.presentToSync !== null && b.presentToSync <= PRESENT_TO_SYNC_MS) return `Better: sample to sync fell ${fmt(gain)} ms (the present call ${fmt(a.presentCall)} to ${fmt(b.presentCall)} ms), with page fps, tracking fps and repeated refreshes no worse.`;
    return `No gain: sample to sync changed by ${signed(-gain)} ms and present to sync is ${fmt(b.presentToSync)} ms with the option on; Better needs a fall of ${PRESENT_GAIN_MS} ms or more and present to sync of ${PRESENT_TO_SYNC_MS} ms or less.`;
  })();
  lines.push('', `Verdict: ${verdict}`);
  return lines;
}

/** How much the option on shortened sample to sync (fast draws), in ms; null when either variant gave no complete chain from sample to display. */
const chainGain = (a, b) => a.sampleToSync[0] === null || b.sampleToSync[0] === null || [a.presentCall, b.presentCall].includes(null) ? null : a.sampleToSync[0] - b.sampleToSync[0];

/**
 * What makes the present check's run no reading of the option, each a short sentence for the run's outcome: Sync render with
 * tracking on, where the option does nothing; a host that presented at the next refresh otherwise than its option asked; and,
 * with both variants, no complete chain from sample to display. `variants` are `{ name, sync, optionSeen, analysis, phase }`;
 * `analysis` is null without a hand timeline, which its own Hand timeline reading reports.
 */
export function presentGaps(variants) {
  const gaps = variants.flatMap(v => [v.sync ? `Option ${v.name}: Sync render with tracking on.` : '',
    v.optionSeen !== (v.name === 'on') ? `Option ${v.name}: ${v.optionSeen ? 'presented' : 'not presented'} at the next refresh.` : ''].filter(Boolean));
  const [off, on] = variants;
  if (off?.analysis && on?.analysis && chainGain(presentReadings(off), presentReadings(on)) === null) gaps.push('No complete chain from sample to display.');
  return gaps;
}

// The shake check: five variants of the hand's path to the screen, each from its own hand timeline.

/** Smoothing, the rebuilt corrective skeleton filter (hand-correction-modules.ts). */
export const SMOOTHING = { owner: 'core', id: 'experimental-refiner' };
/** Sync render with tracking at the values the plan measured (XR2-660). */
export const SHAKE_SYNC = { frameGovernorMinFps: 45, frameGovernorTargetHz: 60, frameGovernorStepFps: 10 };
/** `layer`: null runs no correction layer; else Smoothing alone with these settings, the others at their defaults. */
export const SHAKE_VARIANTS = [
  { file: 'no-layer', column: 'no layer', title: 'No correction layer, Sync render off', sync: false, layer: null },
  { file: 'sync-on', column: 'Sync on', title: 'No correction layer, Sync render on (Render 45, Tracking 60, Rate step 10)', sync: true, layer: null },
  { file: 'smoothing-0', column: 'Smooth 0%', title: 'Smoothing, Prediction 0%, Sync render off', sync: false, layer: { prediction: 0 } },
  { file: 'smoothing-50', column: 'Smooth 50%', title: 'Smoothing, Prediction 50%, Sync render off', sync: false, layer: { prediction: 50 } },
  { file: 'smoothing-100', column: 'Smooth 100%', title: 'Smoothing, Prediction 100%, Sync render off', sync: false, layer: { prediction: 100 } },
];

/**
 * Why a shake variant's run is no reading of its Sync render with tracking, as a short sentence, or null when it is one. `s` is the
 * host's status once the run set it up: Sync on at the plan's Render, Tracking and Rate step for the Sync on variant, else off.
 */
export function shakeSyncGap(variant, s) {
  const state = s.frameGovernor === undefined ? 'not reported' : s.frameGovernor ? 'On' : 'Off', name = `${variant.column[0].toUpperCase()}${variant.column.slice(1)}`;
  if (!variant.sync) return s.frameGovernor === false ? null : `${name}: Sync render with tracking ${state}.`;
  if (!s.frameGovernor) return `${name}: Sync render with tracking ${state}.`;
  const values = [s.frameGovernorMinFps, s.frameGovernorTargetHz, s.frameGovernorStepFps];
  return values.join() === [SHAKE_SYNC.frameGovernorMinFps, SHAKE_SYNC.frameGovernorTargetHz, SHAKE_SYNC.frameGovernorStepFps].join() ? null
    : `${name}: Render ${values[0] ?? '-'}, Tracking ${values[1] ?? '-'}, Rate step ${values[2] ?? '-'}.`;
}

/** The readings of one variant from its settled hand timeline and its status samples (null or empty where the run gave none). */
export function shakeReadings({ analysis: a, phase }) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  return {
    poseBins: a.poseJitter.bins, drawnMoving: a.drawnJitter.moving, drawnStill: a.drawnJitter.still,
    steps: a.wristSteps, ageSample: a.poseAge.atSample, ageTarget: a.poseAge.atTarget,
    refreshes: a.refreshes, pageFps: median(settled.map(s => s.pageFps)), trackingFps: median(settled.map(s => s.handsHz)),
    pass: a.inference, loss: a.handLoss, recorded: a.wristsRecorded && a.counts.poseWrists > 0,
  };
}

/**
 * The results of the shake check: every variant in a column, then how each differs from the first. `variants` are
 * `{ column, title, analysis, phase }` in order. No verdict: the log informs the Sync render default and the layer's
 * default Prediction, which the person picks.
 */
export function shakeResults(variants) {
  const reads = variants.map(shakeReadings);
  const width = 14;
  const mm = (reading, digits = 2) => reading.rms === null ? '-' : `${reading.rms.toFixed(digits)} (${reading.n})`;
  const both = (values, f = fmt) => values.length ? `${f(median(values))} / ${f(pct(values, .95))}` : '-';
  const table = (label, read) => `${label.padEnd(44)}${reads.map(r => String(read(r)).padStart(width)).join('')}`;
  const lines = [
    `Medians over the settled part of each hand timeline (after ${SETTLE_S} s). Jitter is RMS in mm, with the number of wrists in brackets.`,
    `${''.padEnd(44)}${variants.map(v => v.column.padStart(width)).join('')}`, '',
  ];
  lines.push(
    'Tracker wrist jitter by speed (m/s):',
    ...reads[0].poseBins.map((b, i) => table(`  ${b.name}`, r => mm(r.poseBins[i]))),
    table('Drawn wrist jitter moving, over 0.3 m/s', r => mm(r.drawnMoving)),
    table('Drawn wrist jitter still, under 0.05', r => mm(r.drawnStill)),
    table('Wrist steps uneven (%)', r => r.steps.draws ? (r.steps.uneven * 100).toFixed(0) : '-'),
    table('Wrist step error (mm)', r => fmt(r.steps.errorMm)),
    table('Lag behind the tracker (mm)', r => fmt(r.steps.lagMm)),
    table('Pose age at sample p50 / p95 (ms)', r => both(r.ageSample)),
    table('Pose age at display target p50 / p95 (ms)', r => both(r.ageTarget)),
    table('Refreshes that repeated a picture', r => r.refreshes.total ? `${r.refreshes.repeated} of ${r.refreshes.total}` : '-'),
    table('Page (fps)', r => fmt(r.pageFps)),
    table('Tracking (fps)', r => fmt(r.trackingFps)),
    table('Tracker pass p50 / p95 (ms)', r => both(r.pass)),
    table('Hands lost: drops / lost', r => `${r.loss.drops} / ${r.loss.lost}`),
    '',
  );
  const base = reads[0], change = (a, b, digits = 2) => a === null || b === null ? 'not measured' : `${b - a >= 0 ? '+' : ''}${(b - a).toFixed(digits)}`;
  lines.push(`Against ${variants[0].column}:`);
  reads.slice(1).forEach((r, i) => lines.push(`  ${variants[i + 1].column}: drawn jitter moving ${change(base.drawnMoving.rms, r.drawnMoving.rms)} mm, lag ${change(base.steps.lagMm, r.steps.lagMm, 1)} mm, page ${change(base.pageFps, r.pageFps, 1)} fps, tracking ${change(base.trackingFps, r.trackingFps, 1)} fps, repeated refreshes ${r.refreshes.total ? `${r.refreshes.repeated} of ${r.refreshes.total}` : '-'}`));
  if (reads.some(r => !r.recorded)) lines.push('', 'A variant shows no wrist figure when its hand timeline holds no tracker wrist: use Update, then Rebuild in the panel, keep a hand moving in front of the cameras, and run the check again.');
  return lines;
}

/**
 * A variant's `live` entries: a Foveation number, or the Render values to change while the app runs. A variant with a `lane` is
 * a Foveation lane: it starts at Foveation 0, changes to 1 while running, and is traced with Meta's GPU profiler at each value;
 * `noDepth` adds the test-only page marker that makes the projection layer without a depth format.
 */
export const RENDER_VARIANTS = [
  { name: 'Defaults (Anti-aliasing Auto, Render scale 100%, Foveation 0.5)', render: {} },
  { name: 'Anti-aliasing On', render: { antialias: 'on' } },
  { name: 'Anti-aliasing Off', render: { antialias: 'off' } },
  { name: 'Render scale 150%', render: { renderScale: 1.5 } },
  { name: 'Foveation 0 at startup', render: { foveation: 0 }, live: [1, 0], lane: 'Anti-aliasing Auto' },
  { name: 'Foveation 1 at fresh startup', render: { foveation: 1 } },
  { name: 'Foveation, Anti-aliasing Off', render: { antialias: 'off', foveation: 0 }, live: [1], lane: 'Anti-aliasing Off' },
  { name: 'Foveation, Anti-aliasing On, layer without depth', render: { antialias: 'on', foveation: 0 }, live: [1], lane: 'Anti-aliasing On with the marker', noDepth: true },
  { name: 'Anti-aliasing and Render scale while running', render: {}, live: [{ antialias: 'off' }, { renderScale: 1.5 }, { antialias: 'on' }, { renderScale: 1 }] },
];

/** The Input ticks the inputs check starts, each by itself: what is saved (`null`: nothing, so both are ticked) and what to do. */
export const INPUT_VARIANTS = [
  { name: 'Hands only', inputs: ['hand'], hands: true, controllers: false, cue: 'raise your hands in front of you, then pick up a controller and press its trigger: only the hands should work.' },
  { name: 'Controllers only', inputs: ['controller'], hands: false, controllers: true, cue: 'pick up the controllers, then put them down and raise your hands: only the controllers should work.' },
  { name: 'Both', inputs: null, hands: true, controllers: true, cue: 'put the controllers down and touch a button with a hand, pick one up, then hold one controller and touch with the other hand.' },
];

// The page's controller diagnostic (packages/runtime/src/index.ts): frame, then hands and controllers left and right as
// active, tracked only or absent, the controller models it uses, the model's load state, whether the dot is on a control,
// the dot's distance from the aim and, from newer pages, how far from its ray's tip it is drawn, in mm (-1: none).
const DIAGNOSTIC = /^diagnostic:(\d+):([atx]{4}):(\w+):(\w+):([01]):(-?\d+)(?::(-?\d+))?$/;
const SIDES = { a: 'active', t: 'tracked-only', x: 'absent' }, BEST = 'atx';
const sameCount = (a, b) => a.hands === b.hands && a.controllers === b.controllers && a.tracked === b.tracked;

/**
 * What the page showed at any time in `heads`, its readings while a question was open: each distinct input count in order,
 * each hand's and controller's best state (active over tracked only over absent), the controller models and model load states
 * in the order seen, whether a dot was ever on a control, and the lowest and highest distance of the dot from the aim and from
 * its ray's tip in mm. `before` is the diagnostic the page had reported when the question showed, which does not count.
 */
export function seenWhile(heads, before = null) {
  const counts = [], frames = new Set(), models = [], loads = [];
  let sides = null, hit = null, aim = null, tip = null;
  const widen = (range, mm) => mm < 0 ? range : [Math.min(range?.[0] ?? mm, mm), Math.max(range?.[1] ?? mm, mm)];
  for (const { inputs, diagnostic } of heads) {
    if (inputs && !counts.some(seen => sameCount(seen, inputs))) counts.push({ hands: inputs.hands, controllers: inputs.controllers, tracked: inputs.tracked });
    const d = diagnostic && diagnostic !== before ? DIAGNOSTIC.exec(diagnostic) : null;
    if (!d || frames.has(d[1])) continue;
    frames.add(d[1]);
    sides = [...d[2]].map((state, i) => sides && BEST.indexOf(sides[i]) < BEST.indexOf(state) ? sides[i] : state);
    if (!models.includes(d[3])) models.push(d[3]);
    if (!loads.includes(d[4])) loads.push(d[4]);
    hit = !!hit || d[5] === '1';
    aim = widen(aim, Number(d[6]));
    if (d[7] !== undefined) tip = widen(tip, Number(d[7]));
  }
  const side = i => ({ left: SIDES[sides[i]], right: SIDES[sides[i + 1]] });
  return { reads: heads.length, diagnostics: frames.size, counts, sides: sides && { hands: side(0), controllers: side(2) }, models, loads, hit, dotToAimMm: aim, dotToTipMm: tip };
}

/** A reading's window, or for one without (an older run's, or the unattended check's), what its one reading showed. */
export const windowOf = row => row.window ?? seenWhile([{ inputs: Number.isInteger(row.hands) ? row : null, diagnostic: row.diagnostic }]);

/** The distinct input counts an Input choice's readings saw, in order. */
function countsOf(v) {
  const out = [];
  for (const count of (v.reading?.seen ?? []).flatMap(row => windowOf(row).counts)) if (!out.some(seen => sameCount(seen, count))) out.push(count);
  return out;
}

/** What the session reported although its Input tick was off, and a ticked input it never showed. */
function inputsWrong(v) {
  const seen = countsOf(v);
  if (!seen.length) return [];
  const most = key => Math.max(...seen.map(r => r[key]));
  return [!v.hands && most('hands') > 0 ? 'a hand was drawn although Hands is off' : '', !v.controllers && most('controllers') + most('tracked') > 0 ? 'a controller was read although Controllers is off' : '',
    v.hands && !most('hands') ? 'no hand was drawn although Hands is on' : '', v.controllers && !most('controllers') ? 'no controller was active although Controllers is on' : ''].filter(Boolean);
}

/** What each answer says the page showed at least once while its question was open. An answer not listed says nothing seen. */
const ANSWER_SHOWS = { 'Hands only': ['hand'], 'Controller also worked': ['hand', 'controller'], 'Hands raised': ['hand'], 'Picked up': ['controller'],
  'On target': ['controller', 'dot'], Offset: ['controller', 'dot'], Sharp: ['controller', 'dot'], Blurred: ['controller', 'dot'] };
// A Yes answers the question of its own row, so the row's label says what it claims was seen.
const YES_SHOWS = label => /^(Hands only|Before pickup)$/.test(label) ? ['hand'] : label === 'After pickup' ? ['controller'] : /: (aim|dot look)$/.test(label) ? ['controller', 'dot'] : null;
const showsOf = row => ANSWER_SHOWS[row.answer] ?? (/^yes\b/i.test(row.answer) ? YES_SHOWS(row.label) : null);
const NOT_SHOWN = { hand: 'no hand was drawn', controller: 'no controller was active', dot: 'no dot was on a control' };

/**
 * Each answer compared with what the page showed while its question was open: `wrong` names what it says was seen that the
 * readings never showed, `missing` what they cannot say because the page did not report it. An answer that says nothing
 * seen, such as No dot or Could not tell, has nothing to compare.
 */
function answerChecks(v) {
  return (v.reading?.seen ?? []).filter(row => showsOf(row)).map(row => {
    const w = windowOf(row), wrong = [], missing = [];
    for (const shown of showsOf(row)) {
      const known = shown === 'dot' ? w.diagnostics > 0 : w.counts.length > 0;
      const seen = shown === 'dot' ? w.hit : w.counts.some(count => (shown === 'hand' ? count.hands : count.controllers) > 0);
      if (!known) missing.push(shown); else if (!seen) wrong.push(NOT_SHOWN[shown]);
    }
    return { label: row.label, answer: row.answer, wrong, missing };
  });
}

/** The Hands and Controllers check's own failures, for the run's outcome. */
export const inputsFaults = variants => variants.flatMap(v => [...inputsWrong(v).map(wrong => `${v.name}: ${wrong}.`),
  ...answerChecks(v).filter(c => c.wrong.length).map(c => `${c.label}: ${c.answer}, but ${c.wrong.join(' and ')}.`)]);
/** The answers the check could not compare, a reading being missing, which leave the run incomplete, never failed. */
export const inputsGaps = variants => variants.flatMap(v => answerChecks(v).filter(c => !c.wrong.length && c.missing.length).map(c => `${c.label}: ${c.answer} unconfirmed.`));

/**
 * One line per Input choice: the distinct readings the page's session reported while each question was open, in order, as
 * hands drawn : active controllers : controllers only tracked, and whether they match the ticks, then each answer against
 * what its question's readings showed. Hand and controller at once is reported, never required: it depends on Meta's
 * browser, and a headset that only switches between them never shows a reading with both.
 */
export function inputsResults(variants) {
  const lines = ['Headset Hands and Controllers (what the session reported while each question was open, not what was saved):'];
  for (const v of variants) {
    const seen = countsOf(v);
    if (!v.reading?.seen) { lines.push(`  ${v.name}: unconfirmed, no reading`); continue; }
    if (!seen.length) lines.push(`  ${v.name}: unconfirmed, the page reported no inputs`);
    else {
      const wrong = inputsWrong(v);
      lines.push(`  ${v.name}: ${seen.map(r => `${r.hands}:${r.controllers}:${r.tracked}`).join('  ')}  (hands:controllers:tracked)  ${wrong.length ? `WRONG: ${wrong.join('; ')}` : 'matches the ticks'}${v.reading.stillRunning ? '' : ', but the run had ended when it was read'}`);
    }
    for (const c of answerChecks(v)) lines.push(`    ${c.label}: ${c.answer}${c.wrong.length ? `, but ${c.wrong.join(' and ')} (WRONG)` : c.missing.length ? ', unconfirmed: the page did not report it' : ', seen'}`);
    if (v.hands && v.controllers && seen.length) {
      const together = seen.some(r => r.hands > 0 && r.controllers > 0);
      lines.push(`    hand and controller at the same time: ${together ? 'seen' : 'not seen (this headset or browser may only switch between them, or you did not hold both)'}`);
      lines.push(`    a controller tracked but not active: ${seen.some(r => r.tracked > 0) ? 'seen' : 'not seen'}`);
    }
  }
  const lanes = [...new Set(variants.map(v => v.reading?.lane).filter(Boolean))];
  lines.push('', lanes.length ? `Lane: ${lanes.join(', ')}.` : 'No lane was read.');
  return lines;
}
