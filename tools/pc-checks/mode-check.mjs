import { randomUUID } from 'node:crypto';

export async function switchHeadsetModes(run, document, mode, seconds, step, lane, next, { api, sleep, context }) {
  const switches = [];
  const settingsUrl = `/api/projects/${run.id}/runtime-settings`;
  const current = async () => {
    const state = await run.state();
    if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || state.phase !== 'running' || !state.headset?.frameReady || state.headset.frameDocument !== document) throw new Error('The headset run or document changed during the Output comparison.');
    return state.headset;
  };
  const waitFor = async (read, description, interval = 500) => {
    const deadline = performance.now() + 20000;
    while (performance.now() < deadline) {
      if (next?.moved()) return null;
      const headset = await current();
      const value = await read(headset);
      if (value) return value;
      if (next) await next.pause(Math.min(interval, Math.max(0, deadline - performance.now())));
      else await sleep(Math.min(interval, Math.max(0, deadline - performance.now())));
    }
    throw new Error(`Could not confirm ${description} in the running headset.`);
  };
  for (const target of [mode === 'vr' ? 'mr' : 'vr', mode]) {
    if (next?.moved()) break;
    step(`switching live to ${target.toUpperCase()}; look at whether the room or the app background is visible.`);
    const generation = await waitFor(async () => {
      const headset = (await api(run.port, 'GET', settingsUrl))?.headset;
      return headset?.confirmedMode?.document === document && headset.modeGeneration && (!headset.mode || headset.mode.requestId === headset.confirmedMode.requestId) ? headset.modeGeneration : null;
    }, 'the current Output before switching');
    if (!generation || next?.moved()) break;
    const requestId = randomUUID();
    const started = Date.now();
    await api(run.port, 'PUT', settingsUrl, { run: run.startedMs, headset: { mode: { mode: target, requestId, document, generation } } });
    const confirmed = await waitFor(headset => headset.mode?.requestId === requestId && headset.mode.mode === target,
      `the switch to ${target.toUpperCase()}`, 50);
    if (!confirmed || next?.moved()) break;
    const elapsedMs = Date.now() - started;
    switches.push({ mode: target, elapsedMs });
    context().reading?.({ label: 'Live Output', lane, mode: target, document, elapsedMs });
    if (next) await next.pause(seconds * 1000);
    else await sleep(seconds * 1000);
  }
  if (next?.moved()) context().reading?.({ label: 'Live Output', lane, document, movedOn: true });
  return switches;
}


export async function runHeadsetMode(run, mode, seconds, step, { api, launchHeadset, sleep, movable, context }) {
  await run.stopAny();
  let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  if (view.platform !== 'headset') view = await run.runOnDesktop(view, 'headset');
  const { mode: _saved, ...general } = view.values.general ?? {};
  await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, general: mode === 'vr' ? { ...general, mode } : general } });
  view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  const device = await api(run.port, 'GET', '/api/headset/device?connection=cable');
  if (device.problem || device.setup || !device.quest) throw new Error(device.reason ?? 'No Quest is ready over the cable');
  run.started = true;
  const next = movable(context().advance, context().signal);
  try {
    const { head: drawn } = await launchHeadset(run, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, api, sleep, step, undefined, { moved: next.moved });
    if (!drawn) { context().reading?.({ label: 'Output', movedOn: true }); return { lane: null, runtimeInstalled: device.runtime?.installed ?? null, drawn: false, fellBack: false, stillRunning: false, movedOn: true }; }
    await next.pause(seconds * 1000);
    const state = await run.state(), now = state.headset;
    if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || !now?.frameReady || now.frameDocument !== drawn.frameDocument) throw new Error('The measured headset session ended before mode readback.');
    const lane = drawn.automatic ? 'XR Build Dev' : 'Meta Browser';
    context().reading?.({label:'Output',lane,mode:now.mrFallback?'vr':mode,document:drawn.frameDocument,modeAvailable:now.modeAvailable === true && !now.mrFallback,...(next.moved() ? { movedOn: true } : {})});
    const maySwitch = !next.moved() && now.modeAvailable === true && !now.mrFallback;
    const switches = maySwitch ? await switchHeadsetModes(run, drawn.frameDocument, mode, seconds, step, lane, next, { api, sleep, context }) : [];
    const final = await run.state();
    return { lane, runtimeInstalled: device.runtime?.installed ?? null, drawn: !!now?.frameReady, fellBack: !!now?.mrFallback, stillRunning: final.projectId === run.project.id && final.startedMs === run.startedMs && final.phase === 'running' && final.headset?.frameDocument === drawn.frameDocument, switches, unavailableReason: now.modeAvailable === true ? null : now.modeUnavailableReason ?? 'not reported', ...(next.moved() ? { movedOn: true } : {}) };
  } finally {
    next.end();
    const active = await run.state();
    if (active.projectId === run.project.id && active.phase !== 'idle') await run.stopRun();
    run.started = false;
  }
}
