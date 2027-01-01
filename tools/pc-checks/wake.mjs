import { movable } from './next.mjs';
import { YES_NO, isYes } from './answers.mjs';
import { countDown, countedPause } from './waits.mjs';
import { powerReader } from './connection.mjs';
import { survivalLine, wakeAttempt, wakeResults } from './wake-evidence.mjs';

// An unattended run cannot confirm sleep: these are wait budgets, not evidence that the headset slept.
export const WAKE_WAIT_S = { asleep: 120, again: 240 };

export async function wakeCheck(run, seconds, { step, sleep, api, answer, reading, relaunch, advance, signal }) {
  const beforeStart = async () => {
    step('Take the headset off and let it fall asleep. Do not touch it again: Play must wake it.');
    const power = answer ? await powerReader(run.workspace) : null;
    if (power) {
      // The panel reads the Quest's power over adb: nobody confirms the sleep, and nothing is needed from the person meanwhile.
      const count = countDown(WAKE_WAIT_S.asleep, 'Pressing Play.', { upTo: true }), begun = Date.now();
      let state = null;
      try {
        while (Date.now() - begun < WAKE_WAIT_S.asleep * 1000 && !signal?.aborted) {
          state = await power();
          if (state === 'asleep' || state === null) break;
          await sleep(2000);
        }
      } finally { count.end(); }
      run.note(state === 'asleep' ? 'The Quest read asleep over adb.' : state === null ? 'adb could not read the Quest\'s power.' : `The Quest still read ${state} after ${WAKE_WAIT_S.asleep} s.`);
      if (state === null && !isYes(await answer('Is the headset off your head with its screen dark?', YES_NO))) run.note('The wearer said the screen was not dark.');
    } else if (answer) {
      if (!isYes(await answer('Is the headset off your head with its screen dark?', YES_NO))) run.note('The wearer said the screen was not dark.');
    } else {
      run.note(`Unattended run: waiting ${WAKE_WAIT_S.asleep} s for the headset to fall asleep.`);
      await countedPause(WAKE_WAIT_S.asleep, 'Pressing Play.', sleep);
    }
  };
  const sameRun = state => state.projectId === run.project.id && state.startedMs === run.startedMs;
  // `next` is the step's one Next: it also cuts the wait for the draw short, so one press never leaves a later wait running.
  const observe = async next => {
    const waitS = WAKE_WAIT_S.again, minutes = Math.round(waitS / 60), begun = Date.now();
    step(`The panel confirmed a draw. Take the headset off again and leave it about ${minutes} minutes, until its screen is dark, with the app still open.`);
    let endedAtS = null;
    const count = countDown(waitS, 'Checking the app.', { upTo: true });
    while (endedAtS === null && Date.now() - begun < waitS * 1000 && !next.moved()) {
      if (await next.pause(Math.min(5000, waitS * 1000 - (Date.now() - begun)))) break;
      const now = await run.state();
      if (now.phase !== 'running' || !sameRun(now)) endedAtS = Math.round((Date.now() - begun) / 1000);
    }
    count.end();
    const { state, log } = await api(run.port, 'GET', '/api/run');
    const phase = sameRun(state) ? state.phase : 'replaced';
    const running = endedAtS === null && phase === 'running';
    const lease = running && state.headset?.frameReady === true;
    const found = { waitS, movedOn: next.moved(), endedAtS: running ? null : endedAtS ?? 0, phase, lease, wearer: null, sensor: wakeAttempt(sameRun(state) ? log : []).sensor };
    run.note(`After the ${minutes}-minute wait the panel shows the run ${phase}${running ? ` with its frame lease ${lease ? 'current' : 'lapsed'}` : ''}; the check does not know whether the headset slept.`);
    if (running && answer) {
      run.wear?.begin();
      const saw = await answer('Put the headset on. Does the app still draw?', YES_NO);
      run.wear?.end();
      found.wearer = isYes(saw) ? 'yes' : /^(no|n)$/i.test(saw) ? 'no' : 'unclear';
    }
    return found;
  };
  // A relaunch is another observation. Never combine a first attempt's answer or power lines with the second's draw.
  return relaunch(async () => {
    let survival = null, evidence = null;
    const next = movable(advance, signal);
    try {
      await run.runOnHeadset('cable', 0, run.headsetSource, async () => { survival = await observe(next); }, {
        reload: false, tolerateEnd: true, offHead: true, beforeStart, next, drawn: 'App open', evidence: drawn => { evidence = drawn; },
      });
    } catch (error) {
      const partial = [...(evidence ? wakeResults('Cable', evidence) : []), survivalLine(survival, null)];
      throw new Error(`Cable failed: ${error.message} Results so far: ${partial.join(' ')}`, { cause: error });
    } finally { next.end(); }
    const attempt = wakeAttempt(evidence.lines, evidence.afterStop);
    reading({ label: 'Wake on Play', lane: evidence.lane, asleep: attempt.asleep, woke: attempt.qualified,
      handedBack: attempt.sensor === 'handed back', page: attempt.page, entry: attempt.entry, drew: attempt.drew,
      lease: survival?.endedAtS === null ? survival.lease : null, wearer: survival?.wearer === 'yes' ? true : survival?.wearer === 'no' ? false : null,
      ...(next.moved() ? { movedOn: true } : {}) });
    // The wearer who saw the app no longer drawing after the wait is the survival this check asks about, failed.
    const faults = [attempt.handBackFailed ? 'Proximity hand-back failed.' : '', survival?.endedAtS === null && survival.wearer === 'no' ? 'App stopped drawing after the wait.' : ''].filter(Boolean);
    return { phases: [], results: [...wakeResults('Cable', evidence), survivalLine(survival, evidence.ended)], faults };
  });
}
