// An Android launch or a loaded page is not a draw. Keep the document lease with the reading so a replacement document cannot answer for this attempt.
export async function freshImmersion(run, job, api, sleep, instruction, previous) {
  const deadline = Date.now() + 240000;
  let enteredAt = 0, admitted = false;
  for (;;) {
    const { state } = await api(run.port, 'GET', '/api/run');
    if (state.projectId === run.project.id && state.phase !== 'idle') {
      admitted = true;
      const head = state.headset;
      if (head?.stage === 'enter' && !head.automatic && !enteredAt) {
        enteredAt = Date.now(); instruction('Press Enter in Meta Browser on the headset.');
      }
      if (state.phase === 'running' && head?.frameReady && head.frameDocument && head.frameDocument !== previous) {
        run.startedMs = state.startedMs;
        return head;
      }
    }
    if (state.phase === 'idle' && (admitted || !job?.id)) throw new Error('The launch ended without an immersive frame.');
    if (state.phase === 'idle' && job?.id) {
      const status = await api(run.port, 'GET', `/api/jobs/${job.id}`);
      if (['failed','cancelled','done'].includes(status.state)) throw new Error(status.error || 'The launch ended without an immersive frame.');
    }
    if (Date.now() > (enteredAt ? enteredAt + 120000 : deadline)) throw new Error(enteredAt ? 'Manual entry did not produce an immersive frame.' : 'The headset did not report a fresh immersive frame.');
    await sleep(500);
  }
}

export async function observeHeadset(run, values, api, sleep, step, observe) {
  await run.stopAny();
  let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  if (view.platform !== 'headset') view = await run.runOnDesktop(view, 'headset');
  const configured = { ...view.values, ...values, general: { ...view.values.general, ...values.general } };
  await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: configured });
  view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  const device = await api(run.port, 'GET', '/api/headset/device?connection=cable');
  if (!device.quest || device.problem || device.setup) throw new Error(device.reason || 'Connect an authorized headset over USB.');
  const previous = (await run.state()).headset?.frameDocument;
  step('Wear the headset. Opening the prepared app over USB.');
  run.started = true; run.startedMs = null;
  try {
    const job = await api(run.port, 'POST', `/api/projects/${run.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, 600000);
    const drawn = await freshImmersion(run, job, api, sleep, step, previous);
    const read = async () => {
      const { state } = await api(run.port, 'GET', '/api/run');
      if (state.phase !== 'running' || state.projectId !== run.project.id || state.startedMs !== run.startedMs || !state.headset?.frameReady || state.headset.frameDocument !== drawn.frameDocument) throw new Error('The headset left the measured immersive document.');
      return state.headset;
    };
    const evidence = await observe(read, { lane: drawn.automatic ? 'XR Build Dev' : 'Meta Browser', mode: drawn.mrFallback ? 'vr' : (view.values.general?.mode ?? 'mr'), document: drawn.frameDocument, controllerModels: view.values.general?.controllerModels ?? 'realistic', preset: view.values.hands?.presetId ?? null });
    await read();
    return evidence;
  } finally {
    const state = await run.state();
    if (state.phase !== 'idle' && state.projectId === run.project.id) await run.stopRun();
    run.started = false;
  }
}
