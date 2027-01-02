import { switchHeadsetModes } from './mode-check.mjs';
import { liveSwitchUnavailableReason } from './render-results.mjs';
import { framesBetween, reportGap } from './mode-matrix.mjs';
import { questReason } from './parts.mjs';
import { countDown } from './waits.mjs';

// A current document can still have old stats. Count only new frame reports inside the worn hold.
export async function sampleHold(run, document, seconds, next, then, session = null) {
  let baseline = null, drops = null, lastDrops = null, lastSeen = null;
  const reports = [], end = Date.now() + seconds * 1000, count = countDown(seconds, then);
  try {
    while (Date.now() < end && !next.moved()) {
      const state = await run.state();
      if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || state.phase !== 'running' || !state.headset?.frameReady || state.headset.frameDocument !== document || session !== null && state.headset.environmentSession !== session) throw new Error('The headset stopped drawing during the lane measurement.');
      const frames = state.headset.frames;
      lastDrops = state.headset.frameDrops ?? null; drops ??= lastDrops ?? { count: 0 };
      lastSeen = frames?.seq ?? null;
      if (frames) {
        baseline ??= frames.seq;
        if ((reports.at(-1)?.seq ?? baseline) < frames.seq) reports.push(frames);
      }
      await next.pause(Math.min(1000, Math.max(0, end - Date.now())));
    }
  } finally { count.end(); }
  // What the hold saw of the reports, so a missing reading can name which link lost them.
  const seen = { first: reports[0]?.seq ?? null, last: reports.at(-1)?.seq ?? null, received: reports.length, lastSeen,
    dropped: (lastDrops?.count ?? 0) - (drops?.count ?? 0), largest: lastDrops?.largest ?? 0, limit: lastDrops?.limit ?? null };
  const first = reports[0], last = reports.at(-1);
  const frames = reports.length > 1 && (!first.frameRate || !last.frameRate || first.frameRate === last.frameRate) ? framesBetween(first, last) : null;
  return { frames: frames && frames.counts.every(count => count >= 0) ? frames : null, seen };
}

/** A disposable session starts in MR and changes appearance live. Capture steps do not report performance. */
export async function runHeadsetLane(run, lane, seconds, step, { api, launchHeadset, sleep, movable, context, during, ready, finish, measure = false, targets = ['vr', 'mr'], launch = {}, offHead = false, cleanup = work => work() }) {
  const row = { id: lane.id, name: lane.name, lane: lane.lane, phases: [] };
  const device = await api(run.port, 'GET', `/api/headset/device?connection=${lane.connection}`);
  // Play wakes a remembered Wi-Fi Quest that is not answering yet.
  if (device.problem || device.setup || !device.quest && !(lane.connection === 'wifi' && device.waiting))
    return { ...row, skipped: questReason(device, `no Quest is ready over ${lane.connection === 'wifi' ? 'Wi-Fi' : 'the cable'}`) };
  if (lane.entry === 'runtime' && device.runtime?.unverified) return { ...row, skipped: `${device.runtime.reason}. See Prerequisites.` };
  if (lane.entry === 'runtime' && device.runtime?.installed === false) return { ...row, skipped: device.runtime.reason ?? 'XR Build Dev is not installed on this Quest.' };
  await run.stopAny();
  const view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  run.started = true;
  const next = movable(context().advance, context().signal);
  try {
    const request = { receipt: view.receipt, mode: lane.server, connection: lane.connection, ...launch };
    const launchAt = performance.now();
    const launched = await launchHeadset(run, request, api, sleep, undefined, { moved: next.moved, drawn: 'Mode: MR', automaticOnly: (measure || offHead) && lane.entry === 'runtime', offHead, cleanup })
      .catch(error => { if (error.fellBack) return { fellBack: error.message }; throw error; });
    if (launched.fellBack) return { ...row, skipped: launched.fellBack };
    const { head: drawn } = launched;
    if (!drawn) { context().reading?.({ label: 'Output', movedOn: true }); return { ...row, drawn: false, movedOn: true }; }
    const launchMs = Math.round(performance.now() - launchAt);
    if (!offHead) run.wear?.begin();
    const through = drawn.automatic ? 'XR Build Dev' : 'Meta Browser';
    if (measure && through !== lane.lane) return { ...row, skipped: 'Entry fell back to Meta Browser; no XR Build Dev timings were measured.' };
    const start = await run.state(), now = start.headset;
    if (start.projectId !== run.project.id || start.startedMs !== run.startedMs || !now?.frameReady || now.frameDocument !== drawn.frameDocument) throw new Error('The measured headset session ended before mode readback.');
    const available = now.modeAvailable === true && !now.mrFallback;
    context().reading?.({ label: 'Output', lane: through, mode: 'mr', document: drawn.frameDocument, modeAvailable: available, link: lane.connection, server: lane.server, ...(next.moved() ? { movedOn: true } : {}) });
    const worn = !!(measure && available && !next.moved() && ready && await ready());
    const hold = async (name, mode) => {
      if (next.moved()) return;
      if (worn) step(`${row.name}: holding ${mode.toUpperCase()} for ${seconds} s.`);
      const reading = await during?.(mode, name, next);
      const held = worn ? await sampleHold(run, drawn.frameDocument, seconds, next, name === 'MR (back)' ? 'Stopping the app.' : 'Switching the mode.') : null;
      row.phases.push({ name, mode, ...(reading ? { reading } : {}), samples: [], frames: held?.frames ?? null, ...(held ? { reports: held.seen } : {}) });
    };
    let switches = [];
    if (available && !next.moved() && (!measure || worn)) {
      await hold('MR (at start)', 'mr');
      switches = await switchHeadsetModes(run, drawn.frameDocument, 'mr', seconds, step, through, next, { api, sleep, context, targets, timed: worn, report: !measure,
        hold: (target, at) => hold(target === 'vr' ? (at === 0 ? 'VR' : 'VR (again)') : (at === targets.length - 1 ? 'MR (back)' : 'MR'), target) });
      if (switches.length === targets.length && !next.moved()) await finish?.();
    }
    const final = await run.state(), stillRunning = final.projectId === run.project.id && final.startedMs === run.startedMs && final.phase === 'running' && final.headset?.frameDocument === drawn.frameDocument && final.headset?.frameReady;
    const measured = worn && stillRunning && !next.moved() && switches.length === targets.length && row.phases.every(phase => phase.frames?.counts.some(count => count > 0));
    if (measured) for (const change of switches) context().reading?.({ label: 'Live Output', lane: through, document: drawn.frameDocument, ...change });
    const gap = row.phases.map(phase => phase.frames ? '' : reportGap(phase.reports)).find(Boolean);
    return { ...row, drawn: true, through, launchMs, ...(measured || !gap ? {} : { gap }), switches: measured ? switches : [], fellBack: !!now.mrFallback, measured,
      unavailable: available ? null : now.mrFallback ? 'MR fell back to VR.' : liveSwitchUnavailableReason(now.modeUnavailableReason ?? 'not reported'),
      stillRunning, ...(next.moved() ? { movedOn: true } : {}) };
  } finally {
    next.end();
    await cleanup(async () => {
      const active = await run.state();
      if (active.projectId === run.project.id && run.startedMs != null && active.startedMs === run.startedMs && active.phase !== 'idle') await run.stopRun();
      run.started = false;
    });
  }
}
