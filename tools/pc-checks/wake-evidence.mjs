// What the wake check (PC check 15) may say about one Play on a sleeping Quest. Everything comes from the run's own log
// lines, never from the check's polls, which can miss a step. The panel writes each step as
// "[panel] [Headset timing] <label> +<ms>ms from <click|request>[ (<ms>ms)]" (HeadsetRunTiming through HostRunner.note);
// the labels are the fixed ones HeadsetWake and Panel.openOnHeadset mark.
const TIMING = /\[Headset timing\] (.+?) \+\d+ms from (?:click|request)(?: \(\d+ms\))?$/;
export const headsetTimingLabel = line => TIMING.exec(line)?.[1] ?? null;

function eventOf(label) {
  if (label.startsWith('headset power ')) return { kind: 'power', words: label.slice('headset power '.length) };
  switch (label) {
    case 'headset asleep, put-on simulated': return { kind: 'put-on', acknowledged: true };
    case 'headset asleep, put-on not sent': case 'proximity record not saved, put-on not sent': return { kind: 'put-on', acknowledged: false };
    case 'headset awake': return { kind: 'awake' };
    case 'VIEW sent': return { kind: 'launch' };
    // Both are marked when the panel admits the page's first report. Play hands the sensor back then for Meta Browser's
    // page, and for XR Build Dev's at its first immersive frame or when it gives way to Meta Browser.
    case 'loaded': return { kind: 'page', lane: 'XR Build Dev' };
    case 'manual page ready': return { kind: 'page', lane: 'Meta Browser' };
    case 'xr-requested': return { kind: 'xr-requested' };
    case 'first immersive frame': return { kind: 'frame' };
    case 'proximity sensor handed back': return { kind: 'hand-back', ok: true };
    case 'proximity hand-back failed': return { kind: 'hand-back', ok: false };
  }
  return null;
}
const eventsOf = lines => lines.map(headsetTimingLabel).filter(Boolean).map(eventOf).filter(Boolean);

/** The run log lines the wake check reads and keeps. */
export const isWakeEvidence = line => eventsOf([line]).length === 1;

/**
 * One attempt, from the first power reading of the run through its admitted page and the hand-back, in log order. The
 * panel decides asleep itself: its put-on line follows the first reading only when it read the headset as asleep, so the
 * check never re-judges the power words. `afterStop` are lines that appeared only once the check had stopped the run.
 * `sensor` says whether the proximity sensor was back with the headset: 'never taken', 'handed back' or 'not handed back'.
 * `handBackFailed` says the panel logged the hand-back after the admitted page as failed: the one result of this attempt
 * that is the product failing, not a step the run missed.
 */
export function wakeAttempt(lines, afterStop = []) {
  const events = eventsOf(lines);
  const find = (kind, from, to = events.length) => { for (let i = from; i < to; i++) if (events[i].kind === kind) return i; return -1; };
  const attempt = { words: null, asleep: false, qualified: false, reason: null, page: null, entry: null, drew: false, sensor: 'never taken', handBackFailed: false };
  const describePage = page => {
    attempt.page = events[page].lane;
    attempt.entry = attempt.page === 'Meta Browser' ? 'manual' : find('xr-requested', page + 1) >= 0 ? 'automatic' : null;
    attempt.drew = find('frame', page + 1) >= 0;
  };
  const read = find('power', 0), firstPage = find('page', 0);
  if (firstPage >= 0) describePage(firstPage);
  if (read < 0) { attempt.reason = 'no power reading was logged, so the attempt cannot be qualified'; return attempt; }
  attempt.words = events[read].words;
  if (events[read + 1]?.kind !== 'put-on') { attempt.reason = 'the panel did not read the headset as asleep at Play, so there was nothing to wake'; return attempt; }
  attempt.asleep = true;
  let putOn = read + 1;
  while (events[putOn + 1]?.kind === 'put-on') putOn++;
  const acknowledged = events.slice(read + 1, putOn + 1).every(event => event.acknowledged);
  attempt.sensor = events.slice(putOn + 1).some(event => event.kind === 'hand-back' && event.ok) ? 'handed back' : 'not handed back';
  const awake = find('awake', putOn + 1), page = awake >= 0 ? find('page', awake + 1) : -1;
  const early = find('hand-back', putOn + 1, page >= 0 ? page : events.length), back = page >= 0 ? find('hand-back', page + 1) : -1;
  if (page >= 0) describePage(page);
  const launches = page >= 0 ? events.slice(awake + 1, page).filter(event => event.kind === 'launch').length : 0;
  if (!acknowledged) attempt.reason = 'the headset did not acknowledge the put-on (a later resend is not logged), so a wake cannot be credited to Play';
  else if (awake < 0) attempt.reason = 'no awake reading followed the put-on';
  else if (early >= 0) attempt.reason = 'the proximity sensor was handed back before any page was admitted (the no-page deadline or a failed start)';
  else if (page < 0) attempt.reason = 'no page was admitted after the awake reading';
  else if (launches !== 1) attempt.reason = launches ? `the page was admitted only after ${launches} launches (a retry or fallback), so it is not the launch the wake let through` : 'no launch was logged between the awake reading and the admitted page';
  else if (back < 0) attempt.reason = `no hand-back followed the admitted page before the check stopped the run${eventsOf(afterStop).some(event => event.kind === 'hand-back' && event.ok) ? '; the sensor was handed back only once the check stopped the run' : ''}`;
  else if (!events[back].ok) Object.assign(attempt, { reason: 'the hand-back after the admitted page failed', handBackFailed: true });
  else attempt.qualified = true;
  return attempt;
}

/** Result lines for one run: the first reading, the attempt, then page admission, manual Enter and draw, each on its own. */
export function wakeResults(name, run) {
  const a = wakeAttempt(run.lines ?? [], run.afterStop ?? []);
  const lines = [`${name}: ${run.quest?.name ?? 'Quest'}. First power reading at Play: ${a.words ?? 'none logged'}${a.asleep ? ', which the panel read as asleep' : ''}.`];
  lines.push(a.qualified
    ? 'Wake attempt: qualified. In one attempt the headset was read as asleep, acknowledged the put-on (a command reply, not proof it woke), was then read as awake, one launch was sent, its page was admitted and the proximity sensor was handed back, in that order, before the check stopped the run.'
    : `Wake attempt: ${a.asleep ? 'not qualified' : 'not exercised'}: ${a.reason}.`);
  lines.push(a.page ? `Page admission: the panel admitted the ${a.page} page.` : 'Page admission: no admitted page was logged.');
  lines.push(a.entry === 'manual' ? 'Manual Enter: needed. The Meta Browser page waited for Enter, so Play alone did not enter XR.'
    : a.entry === 'automatic' ? 'Manual Enter: not needed. The XR Build Dev page requested XR by itself.'
      : 'Manual Enter: not shown in the log.');
  const confirmed = run.lane ? `the panel confirmed an immersive draw in ${run.lane}` : 'the panel confirmed no immersive draw';
  lines.push(`Draw: ${confirmed}, and the log ${a.drew ? 'holds a first immersive frame after the admitted page' : 'holds no first immersive frame after an admitted page'}.`);
  return lines;
}

/**
 * The survival result. `survival` is null when the check never reached the wait, else { waitS, waitedS, adb, asleepAtS,
 * endedAtS, phase, lease, wearer, sensor }: `waitS` is the longest wait and `waitedS` the one that ran, `adb` says whether
 * the check read the Quest's power during it and `asleepAtS` when it first read asleep (null when it never did),
 * `endedAtS` is set when the run ended during the wait, `lease` says whether the panel still held a current frame lease,
 * `wearer` is 'yes', 'no', 'unclear' or null when nobody answered, and `sensor` is wakeAttempt's.
 * A run that ends after the observation keeps it: `laterEnded` only adds when.
 */
export function survivalLine(survival, laterEnded) {
  const label = !survival || survival.sensor === 'handed back' ? 'Survival after hand-back'
    : survival.sensor === 'never taken' ? 'Survival (Play took no proximity sensor)' : 'Survival (no hand-back was logged before the observation)';
  if (!survival) return `${label}: not measured: the check stopped before the survival wait.`;
  const wait = `${Math.round(survival.waitS / 60)}-minute wait`;
  if (survival.endedAtS !== null) return `${label}: not measured: the run ended (${survival.phase}) ${survival.endedAtS > 0 ? `about ${survival.endedAtS} s into` : 'by the end of'} the ${wait}, before the observation.`;
  const slept = survival.asleepAtS != null ? `after a ${survival.waitedS}-second wait with the app open, in which adb read the Quest asleep ${survival.asleepAtS} s in,`
    : survival.adb ? `after a timed ${wait} with the app open, in which adb never read the Quest asleep,`
      : `after a timed ${wait} with the app open (the check does not know whether the headset slept again),`;
  const parts = [`${slept} the panel's run was ${survival.phase} and its frame lease ${survival.lease ? 'was current (the page still renewed it; this is not a view of the headset)' : 'had lapsed (the page stopped renewing it)'}`];
  parts.push(survival.wearer === 'yes' ? 'the wearer saw the app drawing' : survival.wearer === 'no' ? 'the wearer saw it not drawing' : survival.wearer === 'unclear' ? 'the wearer gave no clear answer' : 'no wearer answered');
  if (laterEnded) parts.push(`the run ended later (${laterEnded}), after this observation`);
  return `${label}: ${survival.movedOn ? 'moved on by the person before the wait was over, so this is not a measured survival; ' : ''}${parts.join('; ')}.`;
}
