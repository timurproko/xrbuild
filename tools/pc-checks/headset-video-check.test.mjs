// The Headset video probe log and result rules, on probe answers made by hand. No real Quest was used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, probeLines, videoResults, videoFaults, videoGaps, videoWorstS, VIDEO_PARTS, TEST_LIMIT_S } from './headset-video-check.mjs';
import { partsFor } from './parts.mjs';

const item = (extra = {}) => ({ bytes: 2e6, durationMs: 8000, width: 1920, height: 1080, frames: 240, fps: 30, tracks: ['video avc1'], stereo: null, playable: true, playback: 'decoded', ...extra });
const file = (extra = {}) => ({ name: 'Video-1.mp4', bytes: 2e6, pulled: true, removed: true, clip: item(), ...extra });
const probe = (extra = {}) => ({ attempts: [{ id: 'foreground-1080', source: 'Meta metavr CLI', answer: 'exit 0: Starting service', started: true }], untried: ['service-1080', 'service-default'],
  used: 'foreground-1080', confirmed: 'property', startMs: 900, recordedMs: 8000, endedBy: 'stop', stopAnswer: 'exit 0: Stopping', stopMs: 2000, device: { model: 'Meta Quest 3', build: 'B1' },
  focus: { before: 'a', during: 'a', after: 'a' }, kept: [], ambiguous: [], files: [file()], ...extra });
const row = (clips, extra = {}) => ({ name: 'Cable · XR Build Dev · Dev server', part: 'cable', drawn: true, through: 'XR Build Dev', phases: [{ name: 'VR', reading: { clips, prompt: null } }], ...extra });
const one = (p, extra = {}) => ({ label: 'MR clip', probe: p, ...extra });
const worst = p => classify('MR clip', p);

test('the Headset video tests each run one step of their family', () => {
  assert.deepEqual(partsFor('hvideo').map(part => part.id), ['cable']);
  assert.deepEqual(['hvideo-wifi', 'hvideo-cap', 'hvideo-near-cap', 'hvideo-loss'].map(id => partsFor(id)[0].id), ['wifi', 'cap', 'near-cap', 'loss']);
});

test('every test\'s worst case, with its launch, recordings, overheads and cleanup, stays inside five minutes', () => {
  for (const id of VIDEO_PARTS) assert.ok(videoWorstS(id) <= TEST_LIMIT_S, `${id}: ${videoWorstS(id)} s`);
});

test('the log gives each attempt its own source and answer, and names what was not tried', () => {
  const lines = probeLines('MR clip', probe({ attempts: [{ id: 'foreground-1080', source: 'S1', answer: 'exit 0: Error: no', started: false }, { id: 'service-1080', source: 'S2', answer: 'exit 0: ok', started: true }], used: 'service-1080', untried: ['service-default'] })).join('\n');
  assert.match(lines, /Tried foreground-1080: exit 0: Error: no\n.*Source of foreground-1080: S1\n.*Tried service-1080: exit 0: ok; recording\n.*Source of service-1080: S2\n.*Not tried: service-default/s);
  assert.match(lines, /Quest: Meta Quest 3, build B1/);
});

test('the log decides neither an eye nor the room: it gives the tag, the size and where to look', () => {
  const lines = probeLines('MR clip', probe({ files: [file({ clip: item({ stereo: 'left-right' }), frame: 'f.png' })] })).join('\n');
  assert.match(lines, /Stereo tag: left-right/);
  assert.match(lines, /Eyes and room: not decided by the test; look at the kept frame/);
  assert.doesNotMatch(lines, /one view|both eyes|room: likely/i);
});

test('playback is decoded, failed or unverified, and a header alone is never called playing', () => {
  assert.match(probeLines('c', probe()).join('\n'), /Playback: decoded/);
  assert.match(probeLines('c', probe({ files: [file({ clip: item({ playback: 'failed', playbackProblem: 'Invalid data' }) })] })).join('\n'), /Playback: failed, Invalid data/);
  assert.match(probeLines('c', probe({ files: [file({ clip: item({ playback: 'unverified' }) })] })).join('\n'), /Playback: unverified \(header only; no FFmpeg/);
});

test('a cap log says whether a second clip began, counted by files, and a kept copy is named', () => {
  const lines = probeLines('Cap', probe({ endedBy: 'itself', recordedMs: 181000, rollover: true, files: [file(), file({ name: 'Video-2.mp4', removed: false })], kept: ['Video-2.mp4'] }), { cap: true }).join('\n');
  assert.match(lines, /Ended: by the service itself after 181.0 s/);
  assert.match(lines, /Clips: 2; a second clip began by itself \(rollover\)/);
  assert.match(lines, /Kept on the headset: Video-2.mp4/);
});

test('a drop that was not seen, or did not come back, is not a measurement', () => {
  const seen = probe({ endedBy: 'stop', loss: { dropped: true, down: true, back: true, backMs: 5000, recordingAfter: true } });
  assert.deepEqual(classify('Wi-Fi drop', seen, { expectLoss: true }), { faults: [], missing: [] });
  assert.deepEqual(classify('Wi-Fi drop', { ...seen, loss: { ...seen.loss, down: false } }, { expectLoss: true }).missing, ['Wi-Fi drop: link drop not seen']);
  assert.deepEqual(classify('Wi-Fi drop', { ...seen, loss: { ...seen.loss, back: false } }, { expectLoss: true }).missing, ['Wi-Fi drop: link did not come back']);
  assert.match(probeLines('d', seen).join('\n'), /Link: drop seen, back after 5.0 s, recording after: yes/);
});

test('a clip that is corrupt or a headset that keeps recording fails; a refusal, no clip, a failed copy, unverified playback or a kept copy only leave it incomplete', () => {
  assert.deepEqual(worst(probe()), { faults: [], missing: [] });
  assert.deepEqual(worst(probe({ fault: 'The headset kept recording after Stop' })).faults, ['MR clip: the headset kept recording after Stop']);
  assert.match(worst(probe({ files: [file({ clip: item({ playable: false, problem: 'no moov' }) })] })).faults[0], /clip does not play \(no moov\)/);
  assert.match(worst(probe({ files: [file({ clip: item({ playback: 'failed', playbackProblem: 'Invalid data' }) })] })).faults[0], /Invalid data/);
  assert.deepEqual(worst(probe({ fault: 'No start command made the headset record', used: null, files: [] })).missing, ['MR clip: No start command made the headset record']);
  assert.deepEqual(worst(probe({ files: [] })).missing, ['MR clip: no clip']);
  assert.deepEqual(worst(probe({ files: [file({ pulled: false, clip: undefined, removed: false })] })).missing, ['MR clip: clip not copied', 'MR clip: copy kept on the headset']);
  assert.deepEqual(worst(probe({ files: [file({ clip: item({ playback: 'unverified' }) })] })).missing, ['MR clip: playback unverified']);
  assert.deepEqual(worst(probe({ truncated: true })).missing, ['MR clip: recording cut short to fit five minutes']);
  assert.deepEqual(classify('MR clip', { error: 'The run is not on the cable link' }).missing, ['MR clip: The run is not on the cable link']);
});

test('a refusal or missing footage is reported as a gap and never as Measurements recorded, and only a fault fails the run', () => {
  const refused = row([one(probe({ fault: 'No start command made the headset record', used: null, files: [] }))]);
  const broken = row([one(probe({ fault: 'The headset kept recording after Stop' }))]);
  assert.deepEqual(videoGaps([refused]), ['Cable MR clip: No start command made the headset record.']);
  assert.deepEqual(videoFaults([refused]), []);
  assert.deepEqual(videoFaults([broken]), ['Cable MR clip: the headset kept recording after Stop']);
  assert.deepEqual(videoGaps([{ name: 'Wi-Fi · XR Build Dev', skipped: 'No Quest answered over Wi-Fi.' }]), ['Wi-Fi: skipped.']);
  assert.match(videoResults([refused]).join('\n'), /MR clip: not measured/);
});

test('the prompt is logged as the wearer\'s answer with the clips they saw, or as Unobserved, and the focus lines are not called proof', () => {
  const asked = row([one(probe())]);
  asked.phases[0].reading.prompt = { answer: 'No', clips: ['MR clip', 'MR short', 'VR clip'] };
  assert.match(videoResults([asked]).join('\n'), /Prompt on the headset: No \(wearer saw: MR clip, MR short, VR clip\).*cannot rule out a brief prompt/);
  assert.match(videoResults([row([one(probe())], { part: 'cap' })]).join('\n'), /Prompt on the headset: Unobserved/);
  assert.match(videoResults([row([one(probe())], { part: 'cap' })]).join('\n'), /Not exercised: Stop during the handoff between two clips/);
});
