// The Headset video tests (Debug Tests only; docs/pc-checks.md): a probe of Meta's capture service for video over the run's own
// adb link. It tries a fixed list of start commands (headset-video-probe.ts), and the log says what the Quest answered to each,
// what file came of it and what the file shows. It changes no headset setting and removes only the clips it made, after a
// verified copy. Headset Video in the app stays unavailable until a log of these tests proves a route; nothing here is a
// product capture route.
import { MODE_LANES } from './mode-matrix.mjs';
import { underSteps } from './parts.mjs';
import { YES_NO, isYes } from './answers.mjs';

/** What each test's steps cost in seconds, in one place, so the runner's deadline and durations.mjs read the same numbers. */
export const PHASE_S = Object.freeze({ launch: 45, settle: 20, copy: 20, stop: 5, decode: 10, cleanup: 15 });
export const TEST_LIMIT_S = 300;
/** What one probe call may add to its recording: Stop, settling, copying and decoding. */
export const CLIP_OVERHEAD_S = PHASE_S.settle + PHASE_S.copy + PHASE_S.stop + PHASE_S.decode;
const LINK = { cable: 'Cable', wifi: 'Wi-Fi' };
const clip = (phase, label, end, seconds, loss = false) => ({ phase, label, end, seconds, loss });
const PLANS = Object.freeze({
  cable: { connection: 'cable', targets: ['vr'], prompt: true, clips: [clip('MR (at start)', 'MR clip', 'stop', 8), clip('MR (at start)', 'MR short', 'stop', 1), clip('VR', 'VR clip', 'stop', 8)] },
  wifi: { connection: 'wifi', targets: ['vr'], prompt: true, clips: [clip('MR (at start)', 'MR clip', 'stop', 8), clip('MR (at start)', 'MR short', 'stop', 1), clip('VR', 'VR clip', 'stop', 8)] },
  // The documented cap is 180 s; a wait of 182 s sees a clip end at it and stays inside five minutes with the launch and the copy.
  cap: { connection: 'cable', targets: [], clips: [clip('MR (at start)', 'Cap', 'cap', 182)] },
  'near-cap': { connection: 'cable', targets: [], clips: [clip('MR (at start)', 'Stop near the cap', 'stop', 177)] },
  loss: { connection: 'wifi', targets: [], clips: [clip('MR (at start)', 'Wi-Fi drop', 'stop', 12, true)] },
});
export const VIDEO_PARTS = Object.keys(PLANS);
/** The seconds a test's All steps may take at most from Play to its result: launch, each clip with its overhead, and the cleanup. */
export const videoWorstS = id => PHASE_S.launch + PLANS[id].clips.reduce((sum, item) => sum + item.seconds + CLIP_OVERHEAD_S + (item.loss ? 30 : 0), 0) + PHASE_S.cleanup;
/** The recording waits a test declares, for durations.mjs. */
export const videoWaits = id => PLANS[id].clips.map(item => [`${item.label} recording`, item.seconds]);

const s = ms => ms === null || ms === undefined ? 'none' : `${(ms / 1000).toFixed(1)} s`;
const mb = bytes => `${(bytes / 1048576).toFixed(1)} MB`;
const short = name => name.length > 28 ? `${name.slice(0, 25)}...` : name;

/** The lines of one probe, each short, as name: value. Each answer is bounded and has the link's address and serial left out. */
export function probeLines(label, probe, { cap = false } = {}) {
  const lines = [`    ${label}:`];
  if (probe.error) return [...lines, `      Probe: ${probe.error}`];
  if (probe.device) lines.push(`      Quest: ${probe.device.model ?? 'unread'}, build ${probe.device.build ?? 'unread'}`);
  const sources = new Set();
  for (const attempt of probe.attempts) {
    lines.push(`      Tried ${attempt.id}: ${attempt.answer}${attempt.started ? '; recording' : ''}`);
    if (!sources.has(attempt.id)) { sources.add(attempt.id); lines.push(`      Source of ${attempt.id}: ${attempt.source}`); }
  }
  if (probe.untried?.length) lines.push(`      Not tried: ${probe.untried.join(', ')}`);
  if (probe.fault) lines.push(`      Result: ${probe.fault}`);
  if (probe.used) lines.push(`      Start: ${probe.used}, confirmed by ${probe.confirmed} in ${s(probe.startMs)}`);
  if (probe.endedBy) lines.push(`      Ended: ${probe.endedBy === 'stop' ? 'by Stop' : probe.endedBy === 'itself' ? 'by the service itself' : 'link lost'} after ${s(probe.recordedMs)}${probe.truncated ? ' (shortened to fit the five minutes)' : ''}`);
  if (probe.stopAnswer) lines.push(`      Stop: ${probe.stopAnswer}; finished after ${s(probe.stopMs)}`);
  if (probe.files.length) lines.push(`      Clips: ${probe.files.length}${cap ? `; ${probe.rollover ? 'a second clip began by itself (rollover)' : 'no second clip'}` : ''}`);
  if (probe.loss) lines.push(`      Link: drop ${probe.loss.down ? 'seen' : 'not seen'}, ${probe.loss.back ? `back after ${s(probe.loss.backMs)}, recording after: ${probe.loss.recordingAfter === null ? 'unread' : probe.loss.recordingAfter ? 'yes' : 'no'}` : 'did not come back'}`);
  for (const file of probe.files) {
    const item = file.clip;
    lines.push(`      File ${short(file.name)}: ${mb(file.bytes)}, ${file.pulled ? 'copied' : file.problem ?? 'not copied'}; headset copy ${file.removed ? 'removed' : 'kept'}`);
    if (file.pulled && file.problem) lines.push(`      Copy: ${file.problem}`);
    if (!item) continue;
    lines.push(`      Playback: ${item.playback === 'decoded' ? 'decoded (first 20 s, FFmpeg)' : item.playback === 'failed' ? `failed, ${item.playbackProblem ?? 'FFmpeg refused it'}` : `unverified (${item.playable ? 'header only' : item.problem}; no FFmpeg beside the display host)`}`);
    if (item.playable) lines.push(`      Size: ${item.width}x${item.height}`, `      Frame rate: ${item.fps ?? 'unread'} fps`, `      Length: ${s(item.durationMs)}`,
      `      Tracks: ${item.tracks.join(', ')}`, `      Stereo tag: ${item.stereo ?? 'none'}`, '      Eyes and room: not decided by the test; look at the kept frame');
    if (file.frame) lines.push('      Frame: kept in the result');
  }
  if (probe.kept.length) lines.push(`      Kept on the headset: ${probe.kept.map(short).join(', ')}`);
  if (probe.ambiguous.length) lines.push(`      Left alone, not proven ours: ${probe.ambiguous.map(short).join(', ')}`);
  const { before, during, after } = probe.focus;
  lines.push(`      Focus: ${before ?? 'unread'} before, ${during ?? 'unread'} during, ${after ?? 'unread'} after`);
  return lines;
}

/**
 * What one clip's probe shows broken (`faults`: a headset that kept recording, a clip that does not play) and what leaves it
 * unmeasured (`missing`: nothing recorded, a refusal, no copy, unverified playback, a copy kept on the headset, a link that did
 * not drop or come back). A run is failed by a fault and incomplete with a gap.
 */
export function classify(label, probe, { expectLoss = false } = {}) {
  const faults = [], missing = [];
  if (probe.error) return { faults, missing: [`${label}: ${probe.error}`] };
  if (probe.fault === 'The headset kept recording after Stop') faults.push(`${label}: the headset kept recording after Stop`);
  else if (probe.fault) missing.push(`${label}: ${probe.fault}`);
  if (!probe.files.length && !probe.fault) missing.push(`${label}: no clip`);
  if (probe.truncated) missing.push(`${label}: recording cut short to fit five minutes`);
  for (const file of probe.files) {
    const item = file.clip;
    if (!file.pulled) missing.push(`${label}: clip not copied`);
    else if (!item || /could not be read/.test(item.problem ?? '')) missing.push(`${label}: clip not readable`);
    else if (item.playback === 'failed' || !item.playable && item.playback !== 'unverified') faults.push(`${label}: clip does not play (${item.playbackProblem ?? item.problem})`);
    else if (item.playback === 'unverified') missing.push(`${label}: playback unverified`);
    if (!file.removed) missing.push(`${label}: copy kept on the headset`);
  }
  if (expectLoss && (!probe.loss?.down || !probe.loss.back)) missing.push(`${label}: ${probe.loss?.down ? 'link did not come back' : 'link drop not seen'}`);
  return { faults, missing };
}

const clipsOf = row => (row.phases ?? []).flatMap(phase => phase.reading?.clips ?? []);
const stepName = row => row.name.split(' · ')[0];
/** The log of every lane. Each phase reading is `{ clips: [{ label, probe, cap, loss }], prompt }`. */
export function videoResults(rows) {
  const lines = ['Headset video probe: Meta\'s capture service over the run\'s adb link. Each clip is kept in this result; nothing here is a product capture route.',
    'Answers are bounded and leave out the link\'s address and serial. Eye identity and the room in MR are not decided by the test: the kept frame and clip are for a person to look at.'];
  const summary = [];
  for (const row of rows) {
    if (row.skipped) { lines.push('', `${row.name}: skipped, ${row.skipped}`); summary.push(`${stepName(row)} skipped`); continue; }
    if (row.movedOn) lines.push('', `${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) { lines.push('', `${row.name}: no immersive frame was drawn`); continue; }
    lines.push('', `${row.name}: ${row.through}`);
    for (const phase of row.phases ?? []) for (const item of phase.reading?.clips ?? []) {
      lines.push(...probeLines(item.label, item.probe, { cap: item.cap }));
      const result = classify(item.label, item.probe, { expectLoss: item.loss });
      summary.push(`${stepName(row)} ${item.label}: ${result.faults.length ? 'broken' : result.missing.length ? 'not measured' : `recorded, ${item.probe.used}`}`);
    }
    const prompt = (row.phases ?? []).map(phase => phase.reading?.prompt).find(Boolean);
    lines.push(`    Prompt on the headset: ${prompt ? `${prompt.answer} (wearer saw: ${prompt.clips.join(', ')})` : 'Unobserved (no wearer question in this test)'}; the focus lines above show only package names and cannot rule out a brief prompt`);
    if (row.part === 'cap' || row.part === 'near-cap') lines.push('    Not exercised: Stop during the handoff between two clips');
    if (row.part === 'cable' || row.part === 'cap' || row.part === 'near-cap') lines.push('    Not exercised: a cable pulled mid-recording (only a loss that happens by itself is seen)');
  }
  lines.push('', `Summary: ${summary.join('; ') || 'nothing recorded'}.`);
  return lines;
}

/** What a reading shows broken, each under its link. */
export const videoFaults = rows => rows.flatMap(row => clipsOf(row).flatMap(item => classify(item.label, item.probe, { expectLoss: item.loss }).faults.map(text => `${stepName(row)} ${text}`)));
/** Every lane skipped and every clip that could not be measured. */
export const videoGaps = rows => rows.flatMap(row => row.skipped ? [`${stepName(row)}: skipped.`]
  : clipsOf(row).flatMap(item => classify(item.label, item.probe, { expectLoss: item.loss }).missing.map(text => `${stepName(row)} ${text}.`)));

export async function headsetVideoCheck(run, options, { step, api, ask, begin, withRelaunch }) {
  const rows = [], started = Date.now(), stamp = started.toString(36);
  const remainingMs = () => (TEST_LIMIT_S - PHASE_S.cleanup) * 1000 - (Date.now() - started);
  for (const id of VIDEO_PARTS) {
    if (!begin(options, id)) continue;
    const plan = PLANS[id], lane = MODE_LANES.find(candidate => candidate.id === `${plan.connection}-xr-dev`), lastPhase = plan.clips.at(-1).phase;
    step(`${LINK[plan.connection]}: starting ${run.label} on the Quest.`);
    const row = await withRelaunch(run, () => run.runHeadsetLane(lane, 1, step, { targets: plan.targets, during: async (_mode, phase) => {
      const mine = plan.clips.filter(item => item.phase === phase);
      if (!mine.length) return undefined;
      const reading = { clips: [], prompt: null };
      for (const item of mine) {
        step(`${item.label}: ${item.seconds} s`);
        const budgetMs = Math.min(TEST_LIMIT_S * 1000, remainingMs());
        let probe;
        if (budgetMs < 10_000) probe = { error: 'no time was left in the five minutes', attempts: [], files: [], focus: {}, kept: [], ambiguous: [] };
        else {
          const label = `${id}-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stamp}`.slice(0, 40);
          try { probe = await api(run.port, 'POST', '/api/screenshots/headset-video-probe', { connection: plan.connection, end: item.end, afterMs: item.seconds * 1000, label, budgetMs, ...(item.loss ? { loss: true } : {}) }, budgetMs + 15_000); }
          catch (error) { probe = { error: error.message, attempts: [], files: [], focus: {}, kept: [], ambiguous: [] }; }
        }
        reading.clips.push({ label: item.label, probe, cap: item.end === 'cap', loss: item.loss });
      }
      if (plan.prompt && phase === lastPhase) {
        const answer = await ask('Did the headset show a prompt during the clips?', YES_NO);
        reading.prompt = { answer: isYes(answer) ? 'Yes' : 'No', clips: plan.clips.map(item => item.label) };
      }
      return reading;
    } }));
    rows.push({ ...row, part: id });
    if (row.movedOn) break;
  }
  run.wear?.end();
  const link = row => row.part;
  const missing = [...underSteps(rows, link, videoGaps), ...rows.filter(row => !row.skipped && !row.phases?.length).map(row => ({ part: link(row), text: `${row.name}: no capture session.` }))];
  return { phases: [], results: videoResults(rows), faults: underSteps(rows, link, videoFaults), missing };
}
