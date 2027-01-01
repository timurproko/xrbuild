import { switchHeadsetModes } from './mode-check.mjs';
import { liveSwitchUnavailableReason } from './render-results.mjs';
import { framesBetween } from './mode-matrix.mjs';

// A current document can still have old stats. Count only new frame reports inside the worn hold.
async function sampleHold(run, document, seconds, next) {
  let baseline = null;
  const reports = [], end = Date.now() + seconds * 1000;
  while (Date.now() < end && !next.moved()) {
    const state = await run.state();
    if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || state.phase !== 'running' || !state.headset?.frameReady || state.headset.frameDocument !== document) throw new Error('The headset stopped drawing during the lane measurement.');
    const frames = state.headset.frames;
    if (frames) {
      baseline ??= frames.seq;
      if ((reports.at(-1)?.seq ?? baseline) < frames.seq) reports.push(frames);
    }
    await next.pause(Math.min(1000, Math.max(0, end - Date.now())));
  }
  return reports.length > 1 ? framesBetween(reports[0], reports.at(-1)) : null;
}

/** A disposable session starts in MR and changes appearance live. Capture steps do not report performance. */
export async function runHeadsetLane(run, lane, seconds, step, { api, launchHeadset, sleep, movable, context, during, ready, finish, measure = false, targets = ['vr', 'mr'] }) {
  const row = { id: lane.id, name: lane.name, lane: lane.lane, phases: [] };
  const device = await api(run.port, 'GET', `/api/headset/device?connection=${lane.connection}`);
  // Play wakes a remembered Wi-Fi Quest that is not answering yet.
  if (device.problem || device.setup || !device.quest && !(lane.connection === 'wifi' && device.waiting))
    return { ...row, skipped: `${device.reason ?? `no Quest is ready over ${lane.connection === 'wifi' ? 'Wi-Fi' : 'the cable'}`}` };
  if (lane.entry === 'runtime' && device.runtime?.unverified) return { ...row, skipped: `${device.runtime.reason}. Open Headset Setup and install what is missing.` };
  if (lane.entry === 'runtime' && device.runtime?.installed === false) return { ...row, skipped: device.runtime.reason ? `${device.runtime.reason}. Reinstall XR Build Dev under Headset.` : 'XR Build Dev is not installed on this Quest (Install under Headset in the panel).' };
  await run.stopAny();
  const view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  run.started = true;
  const next = movable(context().advance, context().signal);
  try {
    const request = { receipt: view.receipt, mode: lane.server, connection: lane.connection };
    const launched = await launchHeadset(run, request, api, sleep, undefined, { moved: next.moved, drawn: 'Mode: MR', automaticOnly: measure && lane.entry === 'runtime' })
      .catch(error => { if (error.fellBack) return { fellBack: error.message }; throw error; });
    if (launched.fellBack) return { ...row, skipped: launched.fellBack };
    const { head: drawn } = launched;
    if (!drawn) { context().reading?.({ label: 'Output', movedOn: true }); return { ...row, drawn: false, movedOn: true }; }
    run.wear?.begin();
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
      const reading = await during?.(mode, name);
      row.phases.push({ name, mode, ...(reading ? { reading } : {}), samples: [], frames: worn ? await sampleHold(run, drawn.frameDocument, seconds, next) : null });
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
    if (!measured) for (const phase of row.phases) phase.frames = null;
    return { ...row, drawn: true, through, switches: measured ? switches : [], fellBack: !!now.mrFallback, measured,
      unavailable: available ? null : now.mrFallback ? 'MR fell back to VR.' : liveSwitchUnavailableReason(now.modeUnavailableReason ?? 'not reported'),
      stillRunning, ...(next.moved() ? { movedOn: true } : {}) };
  } finally {
    next.end();
    const active = await run.state();
    if (active.projectId === run.project.id && active.phase !== 'idle') await run.stopRun();
    run.started = false;
  }
}
