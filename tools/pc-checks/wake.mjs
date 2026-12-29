// An unattended run cannot confirm sleep: these are wait budgets, not evidence that the headset slept.
export const WAKE_WAIT_S = { asleep: 120, again: 240 };

export async function wakeCheck(run, seconds, { step, sleep, api, answer, reading, relaunch }) {
  const minutes = Math.round(WAKE_WAIT_S.again / 60);
  let survival = 'not measured: the run ended before the headset slept again';
  let lease = null, wearer = null;
  const beforeStart = async () => {
    step('Take the headset off and let it fall asleep. Do not touch it again: Play must wake it.');
    if (answer) await answer('Is the headset off your head with its screen dark?', ['Ready to press Play']);
    else {
      run.note(`Unattended run: waiting ${WAKE_WAIT_S.asleep} s for the headset to fall asleep.`);
      await sleep(WAKE_WAIT_S.asleep * 1000);
    }
  };
  const afterStart = async () => {
    step(`The app is drawing. Take the headset off again and leave it about ${minutes} minutes, until its screen is dark, with the app still open.`);
    await sleep(WAKE_WAIT_S.again * 1000);
    const { state } = await api(run.port, 'GET', '/api/run');
    if (state.phase !== 'running' || state.projectId !== run.project.id || state.startedMs !== run.startedMs) return;
    lease = state.headset?.frameReady === true;
    run.note(`After the headset slept again the panel shows the run running${lease ? ' and still drawing' : ' and not drawing'}.`);
    survival = `the second sleep is unconfirmed (the check only waited ${minutes} min); the panel's run is running${lease ? ' and reports a drawn frame (its lease, not a wearer’s view)' : ' without a drawn frame'}`;
    if (answer) {
      const saw = await answer('Put the headset on. Does the app still draw?', ['Yes','No','Could not tell']);
      wearer = /^(yes|y)$/i.test(saw) ? true : /^(no|n)$/i.test(saw) ? false : null;
      survival += `; the wearer ${wearer === true ? 'saw it still drawing' : wearer === false ? 'saw it not drawing' : 'gave no clear answer'}`;
    } else survival += '; no wearer answered';
  };
  let cable;
  try { cable = await relaunch(() => run.runOnHeadset('cable', seconds, run.headsetSource, afterStart, { reload: false, tolerateEnd: true, beforeStart })); }
  catch (error) { throw new Error(`Cable failed: ${error.message}. Survival after hand-back: ${survival}.`, {cause:error}); }
  const at = pattern => cable.lines.findIndex(line => pattern.test(line));
  const power = at(/headset power /), asleep = power >= 0 && /headset power \S*(?:asleep|dozing|sleep|standby)/.test(cable.lines[power]);
  const worn = at(/put-on simulated/), awake = at(/headset awake/), back = at(/proximity sensor handed back/);
  const woke = asleep && worn > power && awake > worn, handedBack = awake >= 0 && back > awake;
  const words = power < 0 ? 'no reading logged' : cable.lines[power].replace(/^.*headset power /, '').replace(/ \+\d+ms$/, '');
  const parts = [`Cable: ${cable.quest.name}, first power reading ${words}`];
  parts.push(!asleep ? 'not read as asleep before Play, so waking was not exercised' : woke ? 'read as asleep, then the put-on was acknowledged, then an awake reading followed' : 'read as asleep, but the put-on and awake readings are missing or out of order');
  parts.push(`the app drew in ${cable.lane}${cable.enterPrompted ? '; the panel asked for Enter by hand, so Play alone did not enter XR' : '; no Enter prompt was seen while polling'}`);
  parts.push(handedBack ? 'the proximity sensor was handed back after the awake reading' : 'no hand-back after an awake reading was logged');
  if (cable.ended) { survival = `not measured: the run ended (${cable.ended}) before the headset slept again`; lease = wearer = null; }
  reading({ label:'Wake on Play',lane:cable.lane,asleep,woke,handedBack,enterPrompted:cable.enterPrompted,lease,wearer });
  return { phases: [], results: [`${parts.join('; ')}.${cable.ended ? ` The cable run ended (${cable.ended}) before the check finished.` : ''}`, `Survival after hand-back: ${survival}.`] };
}
