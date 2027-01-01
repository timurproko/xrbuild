import { movable } from './next.mjs';
import { YES_NO, isYes } from './answers.mjs';
import { countDown, countedPause } from './waits.mjs';
import { powerReader } from './connection.mjs';
import { survivalLine, wakeAttempt, wakeResults } from './wake-evidence.mjs';

// An unattended run cannot confirm sleep: these are wait budgets, not evidence that the headset slept. `again` is the
// longest wait with the app open, and `slept` how long it goes on once adb reads the Quest asleep; `asleep` and `again`
// together are the test's declared waits, which stay within five minutes.
export const WAKE_WAIT_S = { asleep: 120, again: 180, slept: 60 };

// `readPower` resolves the Quest's power reader over the panel's adb, or null without one.
export async function wakeCheck(run, seconds, { step, sleep, api, answer, reading, relaunch, advance, signal }, { readPower = () => powerReader(run.workspace) } = {}) {
  // Only a run with someone at the headset reads its power: an unattended run keeps its timed waits.
  const power = answer ? await readPower() : null;
  const beforeStart = async () => {
    step('Take the headset off and let it fall asleep. Do not touch it again: Play must wake it.');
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
    const waitS = WAKE_WAIT_S.again, minutes = Math.round(waitS / 60), begun = Date.now(), at = () => Math.round((Date.now() - begun) / 1000);
    step(power ? `The panel confirmed a draw. Take the headset off again with the app still open. The wait ends ${WAKE_WAIT_S.slept} s after the Quest reads asleep, at most ${minutes} minutes.`
      : `The panel confirmed a draw. Take the headset off again and leave it about ${minutes} minutes, until its screen is dark, with the app still open.`);
    let endedAtS = null, asleepAtS = null, count = countDown(waitS, 'Checking the app.', { upTo: true });
    const left = () => Math.min(waitS, asleepAtS === null ? Infinity : asleepAtS + WAKE_WAIT_S.slept) * 1000 - (Date.now() - begun);
    while (left() > 0 && !next.moved()) {
      const now = await run.state();
      if (now.phase !== 'running' || !sameRun(now)) { endedAtS = at(); break; }
      if (power && asleepAtS === null && await power() === 'asleep') {
        asleepAtS = at();
        count.end();
        count = countDown(Math.min(WAKE_WAIT_S.slept, waitS - asleepAtS), 'Checking the app.');
      }
      if (await next.pause(Math.max(0, Math.min(5000, left())))) break;
    }
    count.end();
    const { state, log } = await api(run.port, 'GET', '/api/run');
    const phase = sameRun(state) ? state.phase : 'replaced';
    const running = endedAtS === null && phase === 'running';
    const lease = running && state.headset?.frameReady === true;
    const found = { waitS, waitedS: at(), adb: !!power, asleepAtS, movedOn: next.moved(), endedAtS: running ? null : endedAtS ?? 0, phase, lease, wearer: null, sensor: wakeAttempt(sameRun(state) ? log : []).sensor };
    const slept = asleepAtS !== null ? `adb read the Quest asleep ${asleepAtS} s into it` : power ? 'adb never read the Quest asleep' : 'the check does not know whether the headset slept';
    run.note(`After the ${asleepAtS !== null ? `${found.waitedS}-second` : `${minutes}-minute`} wait the panel shows the run ${phase}${running ? ` with its frame lease ${lease ? 'current' : 'lapsed'}` : ''}; ${slept}.`);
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
