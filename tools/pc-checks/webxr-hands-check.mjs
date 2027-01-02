// The WebXR Hands check (Debug Tests only; docs/pc-checks.md): one test, one log. A Browser run and the Quest's VR and MR over Cable
// and over Wi-Fi each compare what the Recorder offers for Hands (the source's state and, when refused, its reason) and record a short
// take read back for its frames. The Browser run is then ended in the middle of a second take. The Quest lanes are the Headset VR and
// MR lanes (mode-lane.mjs), so the app starts, switches and is restored as there. No addresses, ports or serials reach the log.
import { randomUUID } from 'node:crypto';
import { MODE_LANES } from './mode-matrix.mjs';
import { countedPause } from './waits.mjs';
import { unanswered } from './recording-reads.mjs';

const RECORDER = '/api/panel-extensions/bundled%3Ahand-recorder/';
/** Each take's length in seconds: the Browser's, the Browser's second take the run ends in, and each Quest mode's. */
export const TAKE_S = Object.freeze({ browser: 5, ending: 3, quest: 4 });
const LINKS = [['cable', 'Cable'], ['wifi', 'Wi-Fi']];
/** The take still recording: the Recorder keeps its last take after saving it, so the take alone does not say it runs. */
export const recordingTake = capture => ['arming', 'recording'].includes(capture?.phase) ? capture.take : null;
const share = frames => {
  const joints = frames.flatMap(frame => frame.hands.flatMap(hand => hand.k));
  return joints.length ? Math.round(100 * joints.filter(Boolean).length / joints.length) : null;
};

/** A take's length as its log line gives it. */
export const takeLength = value => typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)} s` : 'an unknown length';

/**
 * Records Hands alone for `seconds` and reads the take back. Resolves to its log lines; a refusal names its reason and starts
 * nothing. Each take, and each refusal, also reaches the report as a Hands recording reading.
 */
export async function handsTake(run, { step, api, sleep, move, reading = () => {} }, label, seconds, { endRun = false } = {}) {
  const state = () => api(run.port, 'GET', RECORDER + 'state'), lines = [];
  const missed = (line, value) => { reading({ label: 'Hands recording', step: label, stored: false, opened: false, ...value }); return line; };
  const target = (await state()).capture?.targets?.[0];
  if (!target) return [missed(`${label}: the Recorder lists no running app to record.`, { reason: 'The Recorder lists no running app to record.' })];
  const reason = target.groups?.hands;
  if (reason === undefined || reason !== '') {
    const why = String(reason || target.reason || 'no reason given').replace(/\.$/, '');
    return [missed(`${label}: Hands refused: ${why}. No recording was started and no device was used.`, { refused: true, reason: why })];
  }
  step(`${label}: recording Hands for ${seconds} seconds. ${move}`);
  await api(run.port, 'POST', RECORDER + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await countedPause(seconds, 'Saving the take.', sleep);
  const active = recordingTake((await state()).capture);
  if (!active) return [missed(`${label}: the recording ended before it was stopped.`, { reason: 'The recording ended before it was stopped.' })];
  await api(run.port, 'POST', RECORDER + 'capture-stop', { takeId: active.id });
  const take = await listed(state, sleep, active.id);
  if (!take) return [missed(`${label}: the recording was not listed after it stopped.`, { reason: 'The recording was not listed after it stopped.' })];
  lines.push(await described(run, api, reading, label, take, 'stopped by the person'));
  if (!endRun) return lines;
  step(`${label}: ending the run in the middle of a second recording.`);
  const again = (await state()).capture?.targets?.[0];
  if (!again || again.groups?.hands !== '') {
    const why = String(again?.groups?.hands || again?.reason || 'no target');
    return [...lines, missed(`${label}: a second recording was not offered (${why}).`, { ending: 'run ended', refused: true, reason: why })];
  }
  await api(run.port, 'POST', RECORDER + 'capture-start', { commandId: randomUUID(), headerId: again.headerId, targetEpoch: again.targetEpoch, only: 'hands' });
  await countedPause(TAKE_S.ending, 'Ending the run.', sleep);
  const second = recordingTake((await state()).capture);
  await run.stopRun(); run.started = false;
  const ended = second ? await listed(state, sleep, second.id, true) : null;
  return [...lines, ended ? await described(run, api, reading, label, ended, 'the run ended during the take')
    : missed(`${label}: ending the run during a take saved no recording.`, { ending: 'run ended', reason: 'Ending the run during a take saved no recording.' })];
}

/**
 * The steps Browser, Cable and Wi-Fi, each when chosen. `launchBrowser` opens the app in the Browser; a Quest step runs its lane
 * through `withRelaunch` and takes one take in VR and one in MR (the return to MR is not recorded).
 */
export async function webxrHandsCheck(run, options, io) {
  const { step, begin, withRelaunch, launchBrowser, seconds = TAKE_S.quest } = io;
  const results = ["WebXR Hands recording (Browser, then the Quest's VR and MR over Cable and Wi-Fi; each lane starts in MR and leaves the app's Run settings as it found them):"];
  if (begin(options, 'browser')) {
    step('Browser: opening the app in the Browser. Keep a hand in front of the cameras when it asks.');
    await launchBrowser();
    results.push(...await handsTake(run, io, 'Browser', TAKE_S.browser, { endRun: true }));
  }
  for (const [connection, link] of LINKS) {
    if (!begin(options, connection)) continue;
    const lane = MODE_LANES.find(candidate => candidate.id === `${connection}-xr-dev`);
    step(`${link}: starting ${run.label} on the Quest. Each recording says when to move a hand.`);
    const row = await withRelaunch(run, () => run.runHeadsetLane(lane, 1, step, {
      during: (mode, name) => /back/.test(name) ? undefined : handsTake(run, { ...io, move: 'Move one hand in front of you now.' }, `${link} ${mode.toUpperCase()}`, seconds),
    }));
    // A lane that did not draw leaves no takes to say so, so the report gets its own reading.
    io.reading?.({ label: 'Hands lane', step: link, drawn: !!row.drawn, ...(row.skipped ? { skipped: true, reason: row.skipped } : {}), ...(row.movedOn ? { movedOn: true } : {}) });
    if (row.skipped) { results.push(`${link}: skipped, ${row.skipped}`); continue; }
    if (!row.drawn) { results.push(`${link}: no immersive frame was drawn${row.movedOn ? ' (the person moved on)' : ''}`); if (row.movedOn) break; continue; }
    results.push(`${link}: ${row.through}${row.fellBack ? ', MR was not available and fell back to VR' : ''}${row.unavailable ? `; live switching was not available (${row.unavailable}), so only the first appearance was recorded` : ''}`);
    for (const phase of row.phases) if (phase.reading) results.push(...phase.reading.map(line => `  ${line}`));
    if (row.movedOn) { results.push(`  ${link}: moved on by the person, so this is not a measured result.`); break; }
  }
  return { phases: [], results };
}

async function listed(state, sleep, id, tolerant = false) {
  for (let i = 0; i < 20; i++) {
    const found = (await state().catch(error => { if (tolerant) return { entries: [] }; throw error; })).entries.find(entry => entry.id === id);
    if (found) return found;
    await sleep(500);
  }
  return null;
}

async function described(run, api, reading, label, take, how) {
  const skeleton = await api(run.port, 'POST', RECORDER + 'skeleton', { id: take.id }).catch(error => ({ error: error.message, unread: unanswered(error.status) }));
  const ending = how === 'stopped by the person' ? 'stopped' : 'run ended';
  if (skeleton.error) {
    reading({ label: 'Hands recording', step: label, ending, stored: true, opened: skeleton.unread ? null : false, seconds: take.duration, platform: take.platform, reason: skeleton.error });
    return `${label}: stored ${takeLength(take.duration)} (${how}), but ${skeleton.unread ? 'readback was not observed' : 'it could not be opened again'} (${skeleton.error}).`;
  }
  const valid = share(skeleton.frames);
  reading({ label: 'Hands recording', step: label, ending, stored: true, opened: true, seconds: take.duration, platform: take.platform, previewSamples: skeleton.frames.length, validJoints: valid });
  // The viewer keeps at most 48 evenly spaced samples of a take to draw its preview: that count is not the take's frame count.
  return `${label}: stored ${takeLength(take.duration)} (${how}) as ${(take.kinds ?? []).join(' and ') || 'unknown kind'}${take.platform ? ` on ${take.platform}` : ''}; ${skeleton.frames.length} preview samples read back, ${valid === null ? 'no hand seen' : `${valid}% of joints valid`}. Replay stays in the viewer.`;
}
