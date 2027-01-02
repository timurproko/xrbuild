// The Headset video tests (Debug Tests only; docs/pc-checks.md): a probe of Meta's capture service for video over the run's own
// adb link. It tries a fixed list of start commands (headset-video-probe.ts), and the log says what the Quest answered to each,
// what file came of it and what the file shows. It changes no headset setting and deletes nothing: the clip is copied and the
// original stays on the Quest. Headset Video in the app stays unavailable until a log of these tests proves a route; nothing here is a
// product capture route.
import { existsSync } from 'node:fs';
import { MODE_LANES } from './mode-matrix.mjs';
import { underSteps } from './parts.mjs';
import { YES_NO, isYes } from './answers.mjs';

const LINK = { cable: 'Cable', wifi: 'Wi-Fi' };
const clip = (phase, label, seconds) => ({ phase, label, seconds });
const CLIPS = [clip('MR (at start)', 'MR clip', 8), clip('MR (at start)', 'MR short', 1), clip('VR', 'VR clip', 8)];
const PLANS = Object.freeze({
  cable: { connection: 'cable', targets: ['vr'], clips: CLIPS },
  wifi: { connection: 'wifi', targets: ['vr'], clips: CLIPS },
});
export const VIDEO_PARTS = Object.keys(PLANS);
/** What one clip adds to its recording: its Stop, settling and copy. The test's real limit is the Play clock, not this sum. */
const CLIP_OVERHEAD_S = 45;
/** The seconds a test's All steps take at most, for durations.mjs: launch, each clip with its overhead, and the wrap-up. */
export const videoWorstS = id => 45 + PLANS[id].clips.reduce((sum, item) => sum + item.seconds + CLIP_OVERHEAD_S, 0) + 15;
/** The recording waits a test declares, for durations.mjs. */
export const videoWaits = id => PLANS[id].clips.map(item => [`${item.label} recording`, item.seconds]);

/** A path is named in the log only while the file is on disk. */
const onDisk = file => typeof file === 'string' && existsSync(file);
const s = ms => ms === null || ms === undefined ? 'none' : `${(ms / 1000).toFixed(1)} s`;
const mb = bytes => `${(bytes / 1048576).toFixed(1)} MB`;
/** Where Meta's capture service keeps its clips, written so that the saved log's path filter keeps it. */
const HEADSET_FOLDER = 'Oculus/VideoShots';

/** The lines of one probe, each short, as name: value. Each answer is bounded and has the link's address and serial left out. */
export function probeLines(label, probe) {
  const lines = [`    ${label}:`];
  if (probe.error) return [...lines, `      Probe: ${probe.error}`];
  if (probe.device) lines.push(`      Quest: ${probe.device.model ?? 'unread'}, build ${probe.device.build ?? 'unread'}`);
  for (const attempt of probe.attempts) lines.push(`      Tried ${attempt.id}: ${attempt.answer}${attempt.started ? '; recording' : ''}`, `      Source of ${attempt.id}: ${attempt.source}`);
  if (probe.untried?.length) lines.push(`      Not tried: ${probe.untried.join(', ')}`);
  if (probe.recorder) lines.push(`      Recorder property, last read: ${probe.recorder}`);
  if (probe.fault) lines.push(`      Result: ${probe.fault}`);
  if (probe.used) lines.push(`      Start: ${probe.used}, recording seen after ${s(probe.startMs)}`);
  if (probe.endedBy) lines.push(`      Ended: ${{ stop: 'by Stop', itself: 'by the service itself', lost: 'recorder unreadable', aborted: 'test ended', unconfirmed: 'Stop sent, recorder not read as off', idle: 'recorder read as off, but the Stop reply was not an acceptance' }[probe.endedBy]} after ${s(probe.recordedMs)}`);
  if (probe.stopAnswer) lines.push(`      Stop: ${probe.stopAnswer}; waited ${s(probe.stopMs)} for the file to settle`);
  for (const file of probe.files) {
    const item = file.clip;
    lines.push(`      File: ${file.name}`, `      On the headset: internal storage, ${HEADSET_FOLDER}/${file.name}; left in place, remove it by hand if unwanted`,
      `      Size on the headset: ${mb(file.bytes)}, ${file.pulled ? 'copied' : file.problem ?? 'not copied'}`);
    if (file.pulled && onDisk(file.path) && probe.folder) lines.push(`      Copy in this result: ${probe.folder}/${file.name}`);
    if (file.pulled && file.problem) lines.push(`      Copy: ${file.problem}`);
    if (!item) continue;
    lines.push(`      Playback: ${item.playback === 'decoded' ? 'decoded (first 20 s, FFmpeg)' : item.playback === 'failed' ? `failed, ${item.problem ?? 'FFmpeg refused it'}` : `unverified, ${item.problem ?? 'the tools did not finish'}`}`);
    if (item.width) lines.push(`      Size: ${item.width}x${item.height}`, `      Frame rate: ${item.fps ?? 'unread'} fps`, `      Length: ${s(item.durationMs)}`,
      `      Tracks: ${item.tracks?.join(', ') ?? 'unread'}`, `      Stereo tag: ${item.stereo ?? 'none'}`, onDisk(file.frame) ? '      Eyes and room: not decided by the test; look at the kept frame' : '      Eyes and room: not decided by the test, and no frame was kept to look at');
    if (onDisk(file.frame)) lines.push(`      Frame in this result: ${probe.folder ? `${probe.folder}/` : ''}${file.name.replace(/\.mp4$/i, '')}.png`);
    else if (file.frameProblem) lines.push(`      Frame: ${file.frameProblem}`);
  }
  if (probe.ambiguous?.length) lines.push(`      Left alone, not proven ours: ${probe.ambiguous.join(', ')}`);
  const { before, during, after } = probe.focus ?? {};
  lines.push(`      Focus: ${before ?? 'unread'} before, ${during ?? 'unread'} during, ${after ?? 'unread'} after`);
  return lines;
}

/** A clip eligible for the prompt question: recorded, decoded and framed. It does not show that the wearer watched it. */
export const observed = probe => !probe.error && probe.files?.some(file => file.pulled && !file.problem && file.clip?.playback === 'decoded' && file.frame);

/**
 * What one clip's probe shows broken (`faults`: a headset that kept recording, a clip that does not play) and what leaves it
 * unmeasured (`missing`: nothing recorded, a refusal, no copy, unverified playback, no frame). A run is failed by a fault and
 * incomplete with a gap.
 */
export function classify(label, probe) {
  const faults = [], missing = [];
  if (probe.error) return { faults, missing: [`${label}: ${probe.error}`] };
  if (probe.fault === 'The headset kept recording after Stop') faults.push(`${label}: the headset kept recording after Stop`);
  else if (probe.fault) missing.push(`${label}: ${probe.fault}`);
  if (!probe.files.length && !probe.fault) missing.push(`${label}: no clip`);
  for (const file of probe.files) {
    const item = file.clip;
    if (!file.pulled) missing.push(`${label}: clip not copied`);
    else if (file.problem) missing.push(`${label}: ${file.problem}`);
    else if (item?.playback === 'failed') faults.push(`${label}: clip does not play (${item.problem})`);
    else if (item?.playback !== 'decoded') missing.push(`${label}: playback unverified`);
    else if (!file.frame) missing.push(`${label}: no frame saved`);
  }
  return { faults, missing };
}

/** One clip's line in the closing summary: copied and decoded only when measured, otherwise why not. */
const statusOf = (label, probe) => {
  const result = classify(label, probe), cut = text => text.replace(`${label}: `, '');
  return result.faults.length ? `broken (${cut(result.faults[0])})` : result.missing.length ? `not measured (${cut(result.missing[0])})` : `copied and decoded, started by ${probe.used}`;
};
const promptText = prompt => !prompt ? 'Not reached (the test ended before the question)'
  : prompt.answer === 'Unobserved' ? (prompt.asked ? 'Unobserved (the wearer gave no Yes or No)' : 'Not asked (no clip was copied, decoded and framed)')
    : `${prompt.answer} (answer given after clips eligible to watch: ${prompt.seen.join(', ')})${prompt.unseen.length ? `; no answer for: ${prompt.unseen.join(', ')}` : ''}`;
const clipsOf = row => (row.phases ?? []).flatMap(phase => phase.reading?.clips ?? []);
/** The clips a selected lane planned that no probe was made for, each with why: the lane skipped, no session, or its phase never ran. */
const notTaken = row => {
  const taken = clipsOf(row).map(item => item.label);
  const reason = row.skipped ? `the lane was skipped, ${row.skipped}` : !row.drawn ? 'no immersive frame was drawn' : row.phases?.length ? 'the phase ended before this clip was taken' : 'no MR/VR session ran';
  return (PLANS[row.part]?.clips ?? []).filter(item => !taken.includes(item.label)).map(item => ({ label: item.label, reason }));
};
const stepName = row => row.name.split(' · ')[0];
/**
 * The closing summary of the lanes. Each clip's own lines were written to the log when its probe ended, so a later failure loses
 * none of them. A phase reading is `{ clips: [{ label, probe }], prompt }`.
 */
export function videoResults(rows) {
  const lines = ['Headset video probe: Meta\'s capture service over the run\'s adb link. A copied clip is kept in this result and its original stays on the headset; nothing here is a product capture route.',
    'Answers are bounded and leave out the link\'s address and serial. Eye identity and the room in MR are not decided by the test: the kept frame and clip are for a person to look at.'];
  const summary = [];
  for (const row of rows) {
    if (row.skipped) {
      lines.push('', `${row.name}: skipped, ${row.skipped}`); summary.push(`${stepName(row)} skipped`);
      for (const item of notTaken(row)) lines.push(`    ${item.label}: not measured (${item.reason})`);
      continue;
    }
    if (row.movedOn) lines.push('', `${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) {
      lines.push('', `${row.name}: no immersive frame was drawn`);
      for (const item of notTaken(row)) { lines.push(`    ${item.label}: not measured (${item.reason})`); summary.push(`${stepName(row)} ${item.label}: not measured`); }
      continue;
    }
    lines.push('', `${row.name}: ${row.through}`);
    for (const item of notTaken(row)) {
      lines.push(`    ${item.label}: not measured (${item.reason})`);
      summary.push(`${stepName(row)} ${item.label}: not measured`);
    }
    for (const item of clipsOf(row)) {
      const result = classify(item.label, item.probe);
      lines.push(`    ${item.label}: ${statusOf(item.label, item.probe)}`);
      summary.push(`${stepName(row)} ${item.label}: ${result.faults.length ? 'broken' : result.missing.length ? 'not measured' : 'copied and decoded'}`);
    }
    const prompt = (row.phases ?? []).map(phase => phase.reading?.prompt).find(Boolean);
    lines.push(`    Prompt on the headset: ${promptText(prompt)}; the focus lines show only package names and cannot rule out a brief prompt`);
    lines.push('    Not exercised: a cable pulled mid-recording, a Wi-Fi drop, the recording cap and Stop during a handoff between two clips');
  }
  lines.push('', `Summary: ${summary.join('; ') || 'nothing recorded'}.`);
  return lines;
}

/** What a reading shows broken, each under its link. */
export const videoFaults = rows => rows.flatMap(row => clipsOf(row).flatMap(item => classify(item.label, item.probe).faults.map(text => `${stepName(row)} ${text}`)));
/** Every lane skipped and every clip that could not be measured. */
export const videoGaps = rows => rows.flatMap(row => row.skipped ? [`${stepName(row)}: skipped.`]
  : [...notTaken(row).map(item => `${stepName(row)} ${item.label}: ${item.reason}.`),
    ...clipsOf(row).flatMap(item => classify(item.label, item.probe).missing.map(text => `${stepName(row)} ${text}.`))]);

/** The probe that stands in for a call that failed, so the clip is named in the log as not measured. */
const failed = message => ({ error: message, attempts: [], files: [], focus: {}, ambiguous: [] });

export async function headsetVideoCheck(run, options, { step, api, ask, begin, withRelaunch }) {
  const rows = [], stamp = Date.now().toString(36);
  for (const id of VIDEO_PARTS) {
    if (!begin(options, id)) continue;
    const plan = PLANS[id], lane = MODE_LANES.find(candidate => candidate.id === `${plan.connection}-xr-dev`), lastPhase = plan.clips.at(-1).phase;
    const taken = [];
    step(`${LINK[plan.connection]}: starting ${run.label} on the Quest.`);
    let row;
    try { row = await withRelaunch(run, () => run.runHeadsetLane(lane, 1, step, { targets: plan.targets, during: async (_mode, phase) => {
      const mine = plan.clips.filter(item => item.phase === phase);
      if (!mine.length) return undefined;
      const reading = { clips: [], prompt: null };
      for (const item of mine) {
        step(`${item.label}: ${item.seconds} s`);
        const label = `${id}-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stamp}`.slice(0, 40);
        let probe;
        const blocked = taken.find(earlier => earlier.probe.unresolved);
        // The request ends with the Play clock: the panel stops its own recording when the call is given up.
        if (blocked) probe = failed(`Not started: the ${blocked.label} left the headset's recorder unresolved`);
        else try { probe = await api(run.port, 'POST', '/api/screenshots/headset-video-probe', { connection: plan.connection, afterMs: item.seconds * 1000, label }, item.seconds * 1000 + 90_000); }
        catch (error) { probe = { ...failed(error.message), unresolved: true }; }
        // Written now, so a later failure in a switch, question or teardown loses nothing already measured.
        run.log.say(probeLines(`${LINK[plan.connection]} ${item.label}`, probe).join('\n'));
        reading.clips.push({ label: item.label, probe }); taken.push({ label: item.label, probe });
      }
      if (phase === lastPhase) {
        const all = plan.clips.map(item => item.label), seen = all.filter(label => observed(taken.find(item => item.label === label)?.probe ?? failed('')));
        // The wearer is asked only when a decoded clip was recorded, and the answer names only those clips.
        const answer = seen.length ? await ask('Did the headset show a prompt during the clips?', YES_NO) : null;
        const verdict = answer === null ? 'Unobserved' : isYes(answer) ? 'Yes' : /^no\b/i.test(String(answer).trim()) ? 'No' : 'Unobserved';
        reading.prompt = { answer: verdict, asked: answer !== null, seen: verdict === 'Unobserved' ? [] : seen, unseen: all.filter(label => verdict === 'Unobserved' || !seen.includes(label)) };
      }
      return reading;
    } })); }
    catch (error) {
      // Each clip already measured stays in the log; the rest are named with why they were not measured.
      const said = label => taken.find(entry => entry.label === label);
      run.log.say([`    ${LINK[plan.connection]} closing: the test stopped (${String(error?.message ?? error).split('\n')[0].slice(0, 120)})`,
        ...plan.clips.map(item => `    ${item.label}: ${said(item.label) ? statusOf(item.label, said(item.label).probe) : 'not measured (the test stopped before this clip was taken)'}`)].join('\n'));
      throw error;
    }
    rows.push({ ...row, part: id });
    if (row.movedOn) break;
  }
  run.wear?.end();
  const link = row => row.part;
  const missing = [...underSteps(rows, link, videoGaps), ...rows.filter(row => !row.skipped && !row.phases?.length).map(row => ({ part: link(row), text: `${row.name}: no capture session.` }))];
  return { phases: [], results: videoResults(rows), faults: underSteps(rows, link, videoFaults), missing };
}
