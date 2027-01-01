import { randomUUID } from 'node:crypto';
import { dialogSettings } from './dialog-copy.mjs';
import { countedPause } from './waits.mjs';

export async function switchHeadsetModes(run, document, mode, seconds, step, lane, next, { api, sleep, context, hold, targets = [mode === 'vr' ? 'mr' : 'vr', mode], timed = true, report = true }) {
  const switches = [];
  const settingsUrl = `/api/projects/${run.id}/runtime-settings`;
  const current = async () => {
    const state = await run.state();
    if (state.projectId !== run.project.id || state.startedMs !== run.startedMs || state.phase !== 'running' || !state.headset?.frameReady || state.headset.frameDocument !== document) throw new Error('The headset run or document changed during the Output comparison.');
    return state.headset;
  };
  const waitFor = async (read, description, interval = 500, explain = null) => {
    const deadline = performance.now() + 20000;
    while (performance.now() < deadline) {
      if (next?.moved()) return null;
      const headset = await current();
      const value = await read(headset);
      if (value) return value;
      if (next) await next.pause(Math.min(interval, Math.max(0, deadline - performance.now())));
      else await sleep(Math.min(interval, Math.max(0, deadline - performance.now())));
    }
    throw new Error(`Could not confirm ${description} in the running headset.${explain ? ` ${await explain().catch(() => '')}` : ''}`);
  };
  for (const [at, target] of targets.entries()) {
    if (next?.moved()) break;
    step(`switching live to ${target.toUpperCase()}; look at whether the room or the app background is visible.`, undefined, dialogSettings(['Mode', target.toUpperCase()]));
    let asked = 0, probeId = null;
    const generation = await waitFor(async () => {
      const headset = (await api(run.port, 'GET', settingsUrl))?.headset;
      if (headset?.confirmedMode?.document === document && headset.modeGeneration && (!headset.mode || headset.mode.requestId === headset.confirmedMode.requestId)) return headset.modeGeneration;
      // Only the app page's Output observer asks the headset page for its current Output; a Debug-launched run may have none open, so this check asks itself.
      if (!headset?.modeProbe && !headset?.mode && Date.now() - asked > 5000) {
        asked = Date.now();
        const requestId = randomUUID();
        await api(run.port, 'PUT', settingsUrl, { run: run.startedMs, headset: { modeProbe: { requestId, document, ...(probeId ? { supersedes: probeId } : {}) } } }).then(() => { probeId = requestId; }, () => {});
      }
      return null;
    }, 'the current Output before switching', 500, async () => {
      // Says which side stayed silent: the panel never asked, or the page never answered.
      const held = (await api(run.port, 'GET', settingsUrl))?.headset;
      return `The panel had ${held?.modeProbe ? 'a check waiting for the page' : held?.modeGeneration ? 'asked once and heard no answer' : 'not asked the page yet'}; ${held?.confirmedMode ? `the last answer was for ${held.confirmedMode.document === document ? 'this' : 'an earlier'} page` : 'no answer was recorded'}.`;
    });
    if (!generation || next?.moved()) break;
    const requestId = randomUUID();
    const started = Date.now();
    await api(run.port, 'PUT', settingsUrl, { run: run.startedMs, headset: { mode: { mode: target, requestId, document, generation } } });
    const confirmed = await waitFor(headset => headset.mode?.requestId === requestId && headset.mode.mode === target,
      `the switch to ${target.toUpperCase()}`, 50);
    if (!confirmed || next?.moved()) break;
    const change = { mode: target, ...(timed ? { elapsedMs: Date.now() - started } : {}) };
    switches.push(change);
    if (report) context().reading?.({ label: 'Live Output', lane, document, ...change });
    if (hold) await hold(target, at);
    else await countedPause(seconds, at < targets.length - 1 ? 'Switching the mode.' : 'Moving on.', ms => next ? next.pause(ms) : sleep(ms));
  }
  if (next?.moved()) context().reading?.({ label: 'Live Output', lane, document, movedOn: true });
  return switches;
}

