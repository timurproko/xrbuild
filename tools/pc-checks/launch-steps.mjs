// The App launch test on Browser and Desktop (docs/pc-checks.md): Open app, Relaunch app, Stop while the app is launching,
// a second press while it is launching, and each connected monitor in turn. Every launch writes the readings of
// launch-readings.mjs into the report. A step that fails still ends with its readings; the test fails after the last step.
import { randomUUID } from 'node:crypto';
import * as readings from './launch-readings.mjs';
import { YES_NO, isYes } from './answers.mjs';
import { BROWSER_VISIBLE } from './dialog-copy.mjs';

const POLL_MS = 100;
// Longer than the panel's own 15 s search for the browser window, so a late start after Stop is seen.
const AFTER_STOP_WATCH_MS = 20000;
const READY_DEADLINE_MS = 240000;
const DRAWING_WAIT_MS = 10000;
const reasonOf = error => String(error?.message ?? error).replace(/^.*? answered \d+: /s, '');
// The panel's refusal of a launch that Stop ended: "The preview was stopped" on Browser (preview-browser.ts) and "Native launch
// was cancelled" on Desktop (host-runner.ts).
const STOPPED = /was stopped|^Native launch was cancelled$/i;

/**
 * Runs the selected parts. `deps` is the engine's: api, sleep, ask, begin, step, context, withRelaunch, movable; with
 * `keep`, the last app opened stays running for the caller, as WebXR Hands records it.
 * `probes` reads the PC (default: launch-readings.mjs); tests give recorded answers.
 */
export async function launchCheck(run, options, deps, probes = readings) {
  const { api, sleep, ask, begin, step, context, withRelaunch, movable } = deps;
  const watchAfterStopMs = deps.afterStopWatchMs ?? AFTER_STOP_WATCH_MS;
  const platform = options.platform ?? 'desktop', route = platform === 'browser' ? 'preview' : 'run';
  const results = [], failures = [];
  const emit = lines => { for (const line of lines) { run.note(line); } results.push(lines.join('\n')); };
  // Each failure under the step it happened in, so each step shows its own result: a Stop that leaves a process behind
  // belongs to the step whose app it stopped.
  let at = null;
  const fail = text => { failures.push({ part: at, text }); run.note(`FAILED: ${text}`); };
  const facts = { elevation: null, list: undefined };
  let live = null;

  async function view() {
    const current = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
    return current.platform === platform ? current : run.runOnDesktop(current, platform);
  }
  const requestOf = current => ({ receipt: current.receipt, mode: run.project.manifest?.scripts?.dev ? 'dev' : 'built', ...(platform === 'browser' ? { token: randomUUID() } : {}) });

  async function screens(current) {
    const options = (await api(run.port, 'GET', '/api/monitors')).monitors;
    const saved = current?.values?.general?.monitor ?? current?.effective?.general?.monitor;
    return { options, chosen: probes.chosenMonitor(saved, options) };
  }

  /** Presses Play without waiting for the answer, so a step can act while the launch goes on. */
  function press(current) {
    const t0 = Date.now(), marks = [{ name: 'pressed', at: 0 }];
    const launch = { t0, marks, outcome: {}, mark(name) { if (!marks.some(m => m.name === name)) marks.push({ name, at: Date.now() - t0 }); } };
    launch.posted = api(run.port, 'POST', `/api/projects/${run.id}/${route}`, requestOf(current), 600000)
      .then(job => { launch.outcome.job = job; launch.mark('panel answered'); return job; }, error => { launch.outcome.error = error; launch.mark('panel refused'); return null; });
    return launch;
  }

  /** The panel's own words for a launch that ended: the refusal, the host's exit code and its last lines. */
  async function failureOf(launch, state) {
    const { error, job } = launch.outcome;
    let reason = error ? reasonOf(error) : null;
    if (!reason && job?.id) { const status = await api(run.port, 'GET', `/api/jobs/${job.id}`).catch(() => null); if (status && ['failed', 'cancelled'].includes(status.state)) reason = status.error || status.state; }
    const last = state?.last && state.last.projectId === run.project.id && state.last.endedMs >= launch.t0 ? state.last : null;
    return { reason: reason ?? state?.warning ?? 'The app ended without a reason.', exitCode: last?.exitCode ?? null, lines: last?.lines ?? [] };
  }

  /** Waits until the app runs, the launch is refused, or Next is pressed. */
  async function untilReady(launch, previous, next) {
    const deadline = Date.now() + READY_DEADLINE_MS;
    let seenStarting = false;
    for (;;) {
      const state = await run.state(), ours = state.projectId === run.project.id;
      if (ours && state.phase === 'starting') { seenStarting = true; launch.mark('starting'); }
      if (ours && state.phase === 'running' && state.startedMs && state.startedMs !== previous) {
        launch.mark('running');
        return { state };
      }
      let ended = !!launch.outcome.error;
      if (!ended && state.phase === 'idle' && (seenStarting || launch.outcome.job)) {
        // A press answered before the state left idle is not an end; a failed job or a run seen starting is.
        const status = launch.outcome.job?.id ? await api(run.port, 'GET', `/api/jobs/${launch.outcome.job.id}`).catch(() => null) : null;
        ended = seenStarting || ['failed', 'cancelled'].includes(status?.state);
      }
      if (ended) {
        await launch.posted;
        return { state, failure: await failureOf(launch, state) };
      }
      if (Date.now() > deadline) return { state, failure: { reason: 'The selected app did not become ready.', exitCode: null, lines: [] } };
      if (await next.pause(POLL_MS)) return { state, moved: true };
    }
  }

  async function stopNow(state) {
    if (context().ownedOnly) {
      run.started = true; run.startedMs = state?.startedMs ?? run.startedMs;
      await run.stopRun();
    } else await api(run.port, 'POST', '/api/run/stop', {});
  }

  /** Stops what `live` started, reads what it left, and writes its report lines. */
  async function retire() {
    if (!live) return;
    const current = live; live = null;
    const stopped = Date.now();
    if (current.record.failure) await run.stopAny().catch(() => {}); else await stopNow(current.state);
    current.launch.mark('Stop answered');
    let after = await probes.readLeftovers();
    for (let i = 0; i < 3 && after && after.some(p => !current.before?.some(b => b.pid === p.pid)); i++) { await sleep(1000); after = await probes.readLeftovers(); }
    current.record.after = after;
    run.note(`Stop took ${Date.now() - stopped} ms.`);
    emit(probes.launchLines({ ...current.record, marks: current.launch.marks }));
    if (current.record.before && after && after.some(p => !current.record.before.some(b => b.pid === p.pid))) fail(`${current.record.label}: Stop left an app process.`);
  }

  /** Presses Play and waits; resolves to the record, with `live` set when the app runs. */
  async function open(label, { silent = false, saved } = {}) {
    await run.stopAny();
    const next = movable(context().advance, context().signal);
    try {
      const current = await view();
      facts.elevation ??= await probes.readElevation();
      facts.list ??= await probes.readMonitorList();
      const { chosen } = await screens(current);
      const before = await probes.readLeftovers();
      const launch = press(current);
      run.started = true; run.startedMs = null;
      const ready = await untilReady(launch, saved?.previous ?? null, next);
      const record = { label, platform, elevation: facts.elevation, chosen, list: facts.list, windows: null, failure: ready.failure, before };
      if (ready.state?.startedMs && !ready.failure) { run.startedMs = ready.state.startedMs; }
      if (!ready.failure && !ready.moved) {
        // Running is the panel's own word (the host's first status line). Whether frames are drawn is a reading: a runner without a GPU reports none.
        if (platform === 'desktop') {
          let drawn = ready.state.status?.pageFps > 0;
          for (const until = Date.now() + DRAWING_WAIT_MS; !drawn && Date.now() < until;) { await sleep(250); drawn = (await run.state()).status?.pageFps > 0; }
          if (drawn) launch.mark('drawing'); else run.note(`${label}: the host reported no page frame rate within ${DRAWING_WAIT_MS / 1000} s of running.`);
        }
        record.windows = await probes.readWindows([ready.state.pid].filter(Boolean));
        launch.mark('window found');
        const target = chosen && facts.list?.find(m => m.index === chosen.index)?.device;
        if (record.windows && target && record.windows.some(w => w.device.toUpperCase() !== target.toUpperCase())) fail(`${label}: the window is not on the chosen monitor.`);
        if (!record.windows?.length && record.windows !== null) fail(`${label}: no visible window.`);
      }
      if (ready.failure) fail(`${label}: ${ready.failure.reason}`);
      live = { record, launch, state: ready.state, before };
      return { ...ready, record, launch };
    } finally { next.end(); }
  }

  let previous = null;
  for (const part of deps.parts) {
    if (part.id === 'open' || part.id === 'reopen') {
      if (part.id === 'reopen' && !run.started) { at = part.id; run.note('Preparing an owned launch to relaunch.'); await open('Preparing launch'); }
      await retire();
      run.started = false;
      at = deps.parentPart ?? part.id;
      if (!deps.parentPart) begin(options, part.id);
      step(`${part.name} on ${platform}.`);
      const label = part.id === 'open' ? 'Open app' : 'Relaunch app';
      const opened = await withRelaunch(run, () => open(label, { saved: { previous } }));
      if (opened.state?.startedMs && !opened.failure) previous = opened.state.startedMs;
      context().reading?.({ label: part.id === 'open' ? 'Open' : 'Relaunch', document: String(previous), ...(opened.moved ? { movedOn: true } : {}) });
      if (!opened.failure && !opened.moved && platform === 'browser') {
        if (context().answer) {
          if (!isYes(await ask(BROWSER_VISIBLE, YES_NO))) fail(`${label}: the new browser view was not confirmed.`);
        } else run.note('Unattended run: the person\'s answer that the browser view is visible is skipped.');
      }
      if (opened.failure) { results.push(`${label}: refused (${opened.failure.reason}).`); }
      else results.push(opened.moved ? `${label}: moved on by the person before the new ${platform} run was confirmed.` : `${label}: confirmed a new ${platform} run.`);
      continue;
    }
    await retire();
    begin(options, part.id); at = part.id; step(`${part.name} on ${platform}.`);
    if (part.id === 'stop-launching') await stopWhileLaunching();
    else if (part.id === 'second-press') await secondPress();
    else if (part.id === 'monitors') await eachMonitor();
  }
  if (!deps.keep) await retire();
  if (failures.length) throw Object.assign(new Error(`App launch on ${platform} failed: ${failures.map(failure => failure.text).join(' ')}`), { faults: failures });
  return { results };

  /** Waits for the state to show the launch has begun (or its answer), so Stop lands inside it. */
  async function whileStarting(launch) {
    const deadline = Date.now() + 30000;
    for (;;) {
      const state = await run.state();
      if (state.projectId === run.project.id && state.phase === 'starting') return state;
      if (launch.outcome.error || launch.outcome.job && state.phase === 'idle' || Date.now() > deadline) return null;
      await sleep(50);
    }
  }

  async function stopWhileLaunching() {
    await run.stopAny();
    const current = await view();
    facts.elevation ??= await probes.readElevation();
    const before = await probes.readLeftovers();
    const launch = press(current);
    run.started = true;
    const starting = await whileStarting(launch);
    if (!starting) { fail('Stop while launching: the launch was over before Stop could be pressed.'); await launch.posted; return; }
    launch.mark('starting');
    run.startedMs = starting.startedMs;
    await stopNow(starting);
    launch.mark('Stop answered');
    await Promise.race([launch.posted, sleep(30000)]);
    let started = null;
    const watched = Date.now() + watchAfterStopMs;
    while (Date.now() < watched) {
      const state = await run.state();
      if (state.projectId === run.project.id && state.phase !== 'idle' && launch.marks.some(m => m.name === 'Stop answered')) { started = state; launch.mark('app started after Stop'); break; }
      await sleep(250);
    }
    const idle = Date.now() - launch.t0;
    let after = await probes.readLeftovers();
    if (started) { await stopNow(started).catch(() => {}); after = await probes.readLeftovers(); }
    const reason = launch.outcome.error ? reasonOf(launch.outcome.error) : null;
    emit([`Stop while launching on ${platform}:`,
      `  ${readings.elevationLine(facts.elevation)}`,
      `  ${readings.stepLine(launch.marks)}`,
      `  Launch ended with: ${reason ? `refusal "${reason}"` : 'an answer with no refusal'}. ${started ? `The app started anyway: the run state read ${started.phase} after Stop.` : `The run state stayed idle for ${watchAfterStopMs / 1000} s after Stop.`}`,
      `  ${readings.leftoverLine(before, after)}`]);
    // A launch that was refused for its own reason never opened, so the test had no launch to stop.
    if (reason && !STOPPED.test(reason)) fail(`Stop while launching: the launch never opened (${reason}).`);
    if (started) fail('Stop while launching: the app started after Stop.');
    if (before && after?.some(p => !before.some(b => b.pid === p.pid))) fail('Stop while launching: Stop left an app process.');
  }

  async function secondPress() {
    await run.stopAny();
    const current = await view();
    facts.elevation ??= await probes.readElevation();
    facts.list ??= await probes.readMonitorList();
    const { chosen } = await screens(current);
    const before = await probes.readLeftovers();
    const next = movable(context().advance, context().signal);
    try {
      const first = press(current);
      run.started = true; run.startedMs = null;
      const starting = await whileStarting(first);
      const second = press(current);
      await second.posted;
      const answerMs = second.marks.at(-1).at;
      const ready = await untilReady(first, null, next);
      first.mark('first launch ended');
      const record = { label: 'First launch of the second-press step', platform, elevation: facts.elevation, chosen, list: facts.list, windows: null, failure: ready.failure, before };
      if (ready.state?.startedMs && !ready.failure) { run.startedMs = ready.state.startedMs; record.windows = await probes.readWindows([ready.state.pid].filter(Boolean)); first.mark('window found'); }
      const refusal = second.outcome.error ? `refused with "${reasonOf(second.outcome.error)}"` : 'answered without a refusal';
      emit([`Second press while launching on ${platform}:`,
        `  The second press was ${refusal} after ${answerMs} ms${starting ? '' : ' (the first launch was already over)'}.`]);
      if (ready.failure) fail(`Second press: the first launch did not run (${ready.failure.reason}).`);
      else if (!starting) fail('Second press: the first launch was over before the second press.');
      else if (answerMs > 2000) fail(`Second press: it was answered after ${answerMs} ms, not at once.`);
      live = { record, launch: first, state: ready.state, before };
    } finally { next.end(); }
  }

  async function eachMonitor() {
    const current = await view();
    const { options: choices, chosen: original } = await screens(current);
    const saved = current?.values?.general?.monitor ?? current?.effective?.general?.monitor ?? 'primary';
    const handleOf = option => option?.handle ?? (option?.primary ? 'primary' : null);
    if (!choices.length) { fail('Each monitor: the panel listed no monitor.'); return; }
    emit([`Monitors: ${choices.map(m => `${m.index + 1} ${m.name}${m.primary ? ' (primary)' : ''}`).join('; ')}.`]);
    try {
      for (const option of choices) {
        const handle = option.primary ? 'primary' : option.handle;
        if (!handle) { fail(`Each monitor: ${option.name} cannot be chosen by identity, so it was skipped.`); continue; }
        const latest = await view();
        await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'monitor', platform, revision: latest.workingRevision, handle: option.primary ? 'primary' : (await api(run.port, 'GET', '/api/monitors')).monitors.find(m => m.index === option.index)?.handle ?? handle });
        run.note(`Monitor ${option.index + 1}: ${option.name}.`);
        await retire();
        const opened = await open(`Monitor ${option.index + 1} (${option.name})`);
        await retire();
      }
    } finally {
      const back = (await api(run.port, 'GET', '/api/monitors')).monitors.find(m => (saved === 'primary' ? m.primary : m.slots?.includes(saved))) ?? original;
      const latest = await view();
      const handle = saved === 'primary' ? 'primary' : handleOf(back);
      if (handle) await api(run.port, 'PUT', `/api/projects/${run.id}/portable-run`, { action: 'monitor', platform, revision: latest.workingRevision, handle }).catch(error => run.note(`The saved monitor choice was not restored: ${reasonOf(error)}`));
    }
  }
}
