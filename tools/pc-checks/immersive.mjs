import { randomUUID } from 'node:crypto';
import { movable } from './next.mjs';
import { questReason } from './parts.mjs';

// What the person should do, or what the panel waits for, from the panel's own run state, in a few plain words. Every headset
// test that waits for the first immersive frame says it through this one function.
// `queued`: the panel answered the launch with a job that has not started the run yet.
export function headsetWaitText(state, run, queued = false) {
  const head = state.projectId === run.project.id && state.phase !== 'idle' ? state.headset : undefined;
  const warning = state.projectId === run.project.id && state.phase !== 'idle' && state.warning ? `${state.warning} ` : '';
  if (!head) {
    if (queued) return 'The app opens after the current task';
    if (state.projectId === run.project.id && state.phase === 'starting') return `${warning}Starting the app`;
    return 'Preparing the app';
  }
  if (head.stage === 'enter' && !head.automatic) return `${warning}Press Enter in Meta Browser`;
  if (!head.pageLoaded) return `${warning}Opening the app on the headset`;
  // An ordinary session may need a tracked viewer pose before it can count its first frame.
  if (head.stage === 'session') return `${warning}Put on the headset so it can track you`;
  return `${warning}Put on the headset`;
}

const STAGES = ['preparing the copy', 'starting the Dev server', 'opening the app', 'first drawn frame'];
// Which start stage the panel's run state is in; the order of the checks is headsetWaitText's, so the two never disagree.
function startStage(state, run, queued) {
  const head = state.projectId === run.project.id && state.phase !== 'idle' ? state.headset : undefined;
  if (!head) return !queued && state.projectId === run.project.id && state.phase === 'starting' ? 1 : 0;
  return head.pageLoaded || (head.stage === 'enter' && !head.automatic) ? 3 : 2;
}

export function headsetWaitProgress(state, run, queued = false) {
  const stage = STAGES[startStage(state, run, queued)];
  switch (stage) {
    case 'preparing the copy': return { stage:'prepare', display:queued ? 'Waiting for the current task' : 'Preparing the app' };
    case 'starting the Dev server': return { stage:'launch', display:'Starting the app' };
    case 'opening the app': return { stage:'launch', display:'Opening the app on the headset' };
    case 'first drawn frame':
      return state.headset.stage === 'enter' && !state.headset.automatic
        ? { stage:'manual-enter', display:'Press Enter in Meta Browser' }
        : { stage:'immersive-frame', display:'Put on the headset' };
  }
}

/**
 * How long each start stage of a headset launch took, from the panel's own run state read every half second, so each is
 * good to that. The cold prepared copy is the first stage; a stage the launch never showed reads "not seen".
 */
export class StartTimer {
  constructor(begun = Date.now()) { this.begun = begun; this.marks = []; }
  see(state, run, queued, at = Date.now()) {
    const stage = startStage(state, run, queued);
    if (stage > (this.marks.at(-1)?.stage ?? -1)) this.marks.push({ stage, at });
  }
  line(over, outcome, at = Date.now()) {
    const parts = STAGES.map((name, stage) => {
      const index = this.marks.findIndex(mark => mark.stage === stage);
      if (index < 0) return `${name} not seen`;
      return `${name} ${(((this.marks[index + 1]?.at ?? at) - this.marks[index].at) / 1000).toFixed(1)} s`;
    });
    return `Start stages${over ? ` over ${over}` : ''} (${outcome}): ${parts.join(', ')}; ${((at - this.begun) / 1000).toFixed(1)} s in all.`;
  }
}

// The panel's own reason for a launch that ended, kept as the message so the recovery question shows it.
export class LaunchEnded extends Error {}

// An Android launch or a loaded page is not a draw. Keep the document lease with the reading so a replacement document cannot answer for this attempt.
// `job` is the panel's launch answer, or a function returning it while the launch request is still pending.
// `wait.pending()` is true while that request has not answered; `wait.failure()` is its error; `wait.moved()` is true once the person pressed Next,
// which ends the wait and resolves to null. Each wait stage is said through `run.waiting`, never as a numbered step of the check.
// `wait.undrawn` (with `wait.undrawnMs`, 60 s by default) lets a test that reads the page itself go on without a drawn frame: once that long has passed
// it is asked each half second, and answers true to go on (the wait resolves to `{ undrawn: true }`), or throws to end the run.
// `wait.drawn` is the launching test's own text, said the moment the app draws: no waiting text may stay up over a drawing app.
export async function freshImmersion(run, job, api, sleep, previous, wait = {}) {
  if (!wait.drawn) throw new TypeError('A headset launch needs the text the dialog shows once its app draws.');
  const jobOf = typeof job === 'function' ? job : () => job;
  const timer = new StartTimer();
  let outcome = 'ended before the first drawn frame';
  try { return await watchForFrame(); } finally { run.log?.record?.(timer.line(wait.over, outcome)); }
  async function watchForFrame() {
    const began = Date.now();
    let deadline = Date.now() + 240000, enteredAt = 0, admitted = false, shown = '', inEnter = false;
    for (;;) {
      if (wait.moved?.()) { outcome = 'moved on before the first drawn frame'; return null; }
      const failure = wait.failure?.();
      if (failure) throw failure;
      // Read before the state: a launch that answered while the read was in flight may not be in what the read saw.
      const answered = !wait.pending?.(), launch = jobOf();
      const { state } = await api(run.port, 'GET', '/api/run');
      // A test that measures XR Build Dev stops here, before anyone is asked to press Enter or put the headset on.
      if (wait.automaticOnly && state.projectId === run.project.id && state.phase !== 'idle' && state.headset?.stage === 'enter' && !state.headset.automatic)
        throw Object.assign(new Error(`Play opened Meta Browser, and this test measures XR Build Dev only. ${(state.warning ?? 'XR Build Dev was not used.').replace(/ Press Enter in Meta Browser\.$/, '')}`), { fellBack: true });
      const now = Date.now();
      if (!answered) deadline = now + 240000;
      const queued = launch?.id !== undefined && state.phase === 'idle' && answered;
      const text = headsetWaitText(state, run, queued);
      timer.see(state, run, queued, now);
      if (text !== shown) {
        shown = text;
        const progress = headsetWaitProgress(state, run, queued);
        if (run.showHeadsetWait) run.showHeadsetWait(text, progress, wait.offHead);
        else run.waiting(text, progress);
      }
      if (state.projectId === run.project.id && state.phase !== 'idle') {
        admitted = true;
        const head = state.headset;
        const entering = head?.stage === 'enter' && !head.automatic;
        if (entering && !inEnter) enteredAt = now;
        inEnter = entering;
        if (state.phase === 'running' && head?.frameReady && head.frameDocument && head.frameDocument !== previous) {
          run.startedMs = state.startedMs;
          outcome = 'drawn';
          run.waiting(wait.drawn, { display: wait.drawn });
          return head;
        }
      }
      if (state.phase === 'idle' && (admitted || !launch?.id) && answered) throw new LaunchEnded(state.warning || 'The launch ended without an immersive frame.');
      if (state.phase === 'idle' && launch?.id) {
        const status = await api(run.port, 'GET', `/api/jobs/${launch.id}`);
        if (['failed','cancelled','done'].includes(status.state)) throw new LaunchEnded(status.error || state.warning || 'The launch ended without an immersive frame.');
      }
      if (wait.undrawn && now > began + (wait.undrawnMs ?? 60000) && await wait.undrawn()) { outcome = 'no frame drawn, the page reports'; return { undrawn: true }; }
      if (now > (inEnter ? enteredAt + 120000 : deadline)) throw new Error(inEnter ? 'Manual entry did not produce an immersive frame.' : 'The headset did not report a fresh immersive frame.');
      await sleep(500);
    }
  }
}

/**
 * Sends the panel's headset launch and waits for the first fresh immersive frame while that request is still open: XR Build Dev
 * answers it only at the first frame, so waiting for the answer first would leave the person without a word for the whole launch.
 * Resolves to the frame's readings, or null when `wait.moved()` ended the wait.
 */
export async function launchHeadset(run, body, api, sleep, previous, wait = {}) {
  let launch = null, failure = null, pending = true;
  // The attempt's own id lets the panel cancel this launch before it starts, whatever became of the request.
  const attempt = randomUUID();
  api(run.port, 'POST', `/api/projects/${run.id}/headset-run`, { ...body, attempt }, 600000).then(job => { launch = job; }, error => { failure = error; }).finally(() => { pending = false; });
  // A request still open when the wait ends is cancelled by the caller's Stop; its rejection is already handled above.
  let head = null, thrown = null;
  try { head = await freshImmersion(run, () => launch, api, sleep, previous, { over: body.connection, ...wait, pending: () => pending, failure: () => failure }); } catch (error) { thrown = error; }
  const undrawn = head?.undrawn === true;
  if (undrawn) head = null;
  if (!head && !undrawn) await (wait.cleanup ?? (work => work()))(async () => {
    // Next or Stop before the first frame: the panel is asked to cancel this attempt, and its answer (not the request's) says whether
    // the launch can still start. The waits here ignore the check's stop signal, which is already set when Stop is what ended the wait.
    const settle = wait.settle ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
    let answer = null;
    for (let tries = 0; tries < 3 && !answer?.cancelled && !answer?.started; tries++) {
      answer = await api(run.port, 'POST', `/api/projects/${run.id}/headset-run-cancel`, { attempt }, 10000).catch(() => null);
      if (!answer?.cancelled && !answer?.started) await settle(500);
    }
    if (!answer?.cancelled && !answer?.started) { run.launchUnconfirmed = true; thrown ??= new Error('The headset launch could not be cancelled in the panel, so it may still start and its disposable copy is kept.'); }
    else {
      // The panel counts a cancel only before the runner is reserved. A launch past that point (started) is not cancelled: the caller's owned stop ends it once the Run is seen; a queued job is cancelled to a confirmed terminal state.
      if (answer.started) { for (let until = Date.now() + (wait.startedMs ?? 30000); pending && Date.now() < until;) { const state = await run.state(); if (state.projectId === run.project.id && state.phase !== 'idle') { run.startedMs = state.startedMs; break; } await settle(250); } }
      const job = answer.job ?? launch?.id ?? null;
      if (job !== null) {
        await api(run.port, 'POST', `/api/jobs/${job}/cancel`, {}).catch(() => {});
        let ended = false;
        // A failed read is no answer: only a job read that says it is no longer queued or running ends the cleanup.
        for (let until = Date.now() + (wait.terminalMs ?? 30000); Date.now() < until && !ended; ended || await settle(250)) {
          const read = await api(run.port, 'GET', `/api/jobs/${job}`).catch(() => null);
          ended = !!read && !['queued', 'running'].includes(read.state);
        }
        if (!ended) { run.launchUnconfirmed = true; thrown ??= new Error('The headset launch could not be confirmed ended, so its disposable copy is kept.'); }
      }
    }
  });
  if (thrown) throw thrown;
  return { head, job: launch };
}

// `shown`: what the dialog shows once the app draws (freshImmersion's `wait.drawn`).
export async function observeHeadset(run, values, api, sleep, step, observe, advance, shown, launchWait = {}) {
  await run.stopAny();
  let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  if (view.platform !== 'headset') view = await run.runOnDesktop(view, 'headset');
  const configured = { ...view.values, ...values, general: { ...view.values.general, ...values.general } };
  await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: configured });
  view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
  const device = await api(run.port, 'GET', '/api/headset/device?connection=cable');
  if (!device.quest || device.problem || device.setup) throw new Error(questReason(device, null) || 'Connect an authorized headset over USB.');
  const previous = (await run.state()).headset?.frameDocument;
  run.started = true; run.startedMs = null;
  // Next stays offered through the wait and the measuring that follows, and once pressed it stays pressed for this step.
  const next = movable(advance), moved = next.moved;
  try {
    const { head: drawn } = await launchHeadset(run, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, api, sleep, previous, { moved, drawn: shown, ...launchWait });
    if (drawn) run.wear?.begin();
    const read = async () => {
      if (!drawn) return {};
      const { state } = await api(run.port, 'GET', '/api/run');
      if (state.phase !== 'running' || state.projectId !== run.project.id || state.startedMs !== run.startedMs || !state.headset?.frameReady || state.headset.frameDocument !== drawn.frameDocument) {
        if (moved()) return {};
        throw new Error('The headset left the measured immersive document.');
      }
      return state.headset;
    };
    const settings = { lane: drawn ? (drawn.automatic ? 'XR Build Dev' : 'Meta Browser') : null, mode: drawn?.mrFallback ? 'vr' : (view.values.general?.mode ?? 'mr'), document: drawn?.frameDocument ?? null, controllerModels: view.values.general?.controllerModels ?? 'realistic', preset: view.values.hands?.presetId ?? null };
    const evidence = await observe(read, settings, { moved, pause: next.pause, noFrame: !drawn });
    if (drawn && !moved()) await read();
    return evidence;
  } finally {
    next.end();
    step('Stopping the app on the headset.');
    const state = await run.state();
    if (state.phase !== 'idle' && state.projectId === run.project.id) await run.stopRun();
    run.started = false;
  }
}
