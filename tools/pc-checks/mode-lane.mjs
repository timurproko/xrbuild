import { switchHeadsetModes } from './mode-check.mjs';
import { liveSwitchUnavailableReason } from './render-results.mjs';
import { framesBetween } from './mode-matrix.mjs';

/** Holds one appearance for `seconds`, reading the page's rate and frame time every second, or until the person moves on. */
async function sampleHold(run, document, seconds, next) {
  const samples = [], reports = [], end = Date.now() + seconds * 1000;
  while (Date.now() < end && !next.moved()) {
    const state = await run.state();
    if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || state.phase !== 'running' || state.headset?.frameDocument !== document) throw new Error('The headset run or document changed during the lane measurement.');
    samples.push({ t: samples.length, pageFps: state.status?.pageFps ?? null, frameMs: state.status?.frameMs ?? null });
    const frames = state.headset.frames;
    if (frames && reports.at(-1)?.seq !== frames.seq) reports.push(frames);
    await next.pause(Math.min(1000, Math.max(0, end - Date.now())));
  }
  // The histogram counts since the session began: two of its reports inside the hold bound exactly the frames drawn between them.
  return { samples, frames: reports.length > 1 ? framesBetween(reports[0], reports.at(-1)) : null };
}

/**
 * One lane of the Headset VR and MR matrix on the Quest. The disposable app saves Mode `start` (VR, or MR for none), starts through the lane's link, entry and
 * server, holds it, switches to the other and back while it runs, and its Run settings are written back at the end. With `native` the page
 * keeps VR native (see the test-only meta tag the engine adds), so the lane only holds VR. Resolves to the lane's result, or to a
 * skip naming why this Quest or panel cannot run it.
 */
export async function runHeadsetLane(run, lane, seconds, step, { api, launchHeadset, sleep, movable, context, native = false, start: first = 'vr', during = null }) {
  const other = first === 'vr' ? 'mr' : 'vr', words = { vr: 'VR', mr: 'MR' };
  const row = { id: lane.id, name: lane.starts?.length > 1 ? `${lane.name} (starts in ${words[first]})` : lane.name, lane: lane.lane, phases: [] };
  const device = await api(run.port, 'GET', `/api/headset/device?connection=${lane.connection}`);
  // A remembered Wi-Fi Quest that does not answer yet is woken by Play itself.
  if (device.problem || device.setup || !device.quest && !(lane.connection === 'wifi' && device.waiting))
    return { ...row, skipped: `${device.reason ?? `no Quest is ready over ${lane.connection === 'wifi' ? 'Wi-Fi' : 'the cable'}`}` };
  if (lane.entry === 'runtime' && device.runtime?.installed === false) return { ...row, skipped: 'XR Build Dev is not installed on this Quest (Install under Headset in the panel).' };
  await run.stopAny();
  let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  if (view.platform !== 'headset') view = await run.runOnDesktop(view, 'headset');
  const saved = view.values, { mode: _saved, ...general } = saved.general ?? {};
  const write = async values => {
    const current = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
    await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'write', platform: 'headset', revision: current.workingRevision, values });
    return api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  };
  run.started = true;
  const next = movable(context().advance, context().signal);
  try {
    // MR is what an app with no saved Mode uses.
    view = await write({ ...saved, general: first === 'vr' ? { ...general, mode: 'vr' } : general });
    // `lane` is read by the panel only while a Debug test holds it; it keeps XR Build Dev out of the launch.
    const request = { receipt: view.receipt, mode: lane.server, connection: lane.connection, ...(lane.entry === 'manual' ? { lane: 'meta-browser' } : {}) };
    const { head: drawn } = await launchHeadset(run, request, api, sleep, undefined, { moved: next.moved, drawn: `Mode: ${words[first]}` });
    if (!drawn) { context().reading?.({ label: 'Output', movedOn: true }); return { ...row, drawn: false, movedOn: true }; }
    const through = drawn.automatic ? 'XR Build Dev' : 'Meta Browser';
    const start = await run.state(), now = start.headset;
    if (start.projectId !== run.project.id || start.startedMs !== run.startedMs || !now?.frameReady || now.frameDocument !== drawn.frameDocument) throw new Error('The measured headset session ended before mode readback.');
    const available = now.modeAvailable === true && !now.mrFallback;
    if (native && available) return { ...row, skipped: 'the page still offered live switching, so its VR was not native; the Quest runs an older runtime than this check.' };
    context().reading?.({ label: 'Output', lane: through, mode: first, document: drawn.frameDocument, modeAvailable: native || available, link: lane.connection, server: lane.server, ...(next.moved() ? { movedOn: true } : {}) });
    // `during` reads something of the appearance just confirmed (the eye photo test takes its photo) before the hold's samples start.
    const hold = async (name, mode) => { const reading = during && !next.moved() ? await during(mode, name) : undefined; row.phases.push({ name, mode, ...(reading ? { reading } : {}), ...await sampleHold(run, drawn.frameDocument, seconds, next) }); };
    step(`${row.name}: holding ${words[first]} for ${seconds} s${native ? '' : `, then switching to ${words[other]} and back by itself`}. Wear the headset.`);
    await hold(native ? 'VR (native session)' : `${words[first]} (at start)`, first);
    let switches = [];
    if (!native && available && !next.moved()) {
      switches = await switchHeadsetModes(run, drawn.frameDocument, first, seconds, step, through, next, { api, sleep, context,
        hold: target => hold(target === first ? `${words[first]} (back)` : words[target], target) });
    }
    const final = await run.state();
    return { ...row, drawn: true, through, switches, fellBack: !!now.mrFallback,
      unavailable: available && !native ? null : native ? liveSwitchUnavailableReason(now.modeUnavailableReason ?? 'not reported') : now.mrFallback ? 'MR fell back to VR.' : liveSwitchUnavailableReason(now.modeUnavailableReason ?? 'not reported'),
      stillRunning: final.projectId === run.project.id && final.startedMs === run.startedMs && final.phase === 'running' && final.headset?.frameDocument === drawn.frameDocument,
      ...(next.moved() ? { movedOn: true } : {}) };
  } finally {
    next.end();
    const active = await run.state();
    if (active.projectId === run.project.id && active.phase !== 'idle') await run.stopRun();
    run.started = false;
    await write(saved).catch(error => run.log?.record?.(`Could not write ${lane.name}'s Run settings back: ${error.message}`));
  }
}
