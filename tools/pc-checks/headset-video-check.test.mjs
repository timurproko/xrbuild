// The Headset video probe log and result rules, on probe answers made by hand. No real Quest was used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, observed, probeLines, videoResults, videoFaults, videoGaps, videoWorstS, VIDEO_PARTS } from './headset-video-check.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diagnosticText } from './diagnostics.mjs';
import { partsFor } from './parts.mjs';
import { CHECKS } from './engine.mjs';

const item = (extra = {}) => ({ durationMs: 8000, width: 1920, height: 1080, frames: 240, fps: 30, tracks: ['video h264'], stereo: null, playback: 'decoded', ...extra });
const file = (extra = {}) => ({ name: 'Video-1.mp4', bytes: 2e6, pulled: true, path: 'C:/none/Video-1.mp4', frame: 'f.png', clip: item(), ...extra });
const probe = (extra = {}) => ({ attempts: [{ id: 'foreground-1080', source: 'Meta metavr CLI', answer: 'exit 0: Starting service', started: true }], untried: ['service-1080', 'service-default'],
  used: 'foreground-1080', startMs: 900, recordedMs: 8000, endedBy: 'stop', stopAnswer: 'exit 0: Stopping', stopMs: 2000, device: { model: 'Meta Quest 3', build: 'B1' },
  focus: { before: 'a', during: 'a', after: 'a' }, recorder: '"0"', ambiguous: [], files: [file()], ...extra });
const row = (clips, extra = {}) => ({ name: 'Cable · XR Build Dev · Dev server', part: 'cable', drawn: true, through: 'XR Build Dev', phases: [{ name: 'VR', reading: { clips, prompt: null } }], ...extra });
const one = (p, extra = {}) => ({ label: 'MR clip', probe: p, ...extra });
/** The three planned clips, the first as given and the others fine. */
const three = first => [one(first), { label: 'MR short', probe: probe() }, { label: 'VR clip', probe: probe() }];
const worst = p => classify('MR clip', p);

test('only the Cable and Wi-Fi tests exist, each running one step of their family', () => {
  assert.deepEqual(VIDEO_PARTS, ['cable', 'wifi']);
  assert.deepEqual(partsFor('hvideo').map(part => part.id), ['cable']);
  assert.deepEqual(partsFor('hvideo-wifi').map(part => part.id), ['wifi']);
  assert.deepEqual(CHECKS.filter(check => check.id.startsWith('hvideo')).map(check => check.id), ['hvideo', 'hvideo-wifi']);
});

test('each test\'s nominal worst case stays inside five minutes; the Play clock is the real limit', () => {
  for (const id of VIDEO_PARTS) assert.ok(videoWorstS(id) <= 300, `${id}: ${videoWorstS(id)} s`);
});

test('the log gives each attempt its own source and answer, and names what was not tried', () => {
  const lines = probeLines('MR clip', probe({ attempts: [{ id: 'foreground-1080', source: 'S1', answer: 'exit 0: Error: no', started: false }, { id: 'service-1080', source: 'S2', answer: 'exit 0: ok', started: true }], used: 'service-1080', untried: ['service-default'] })).join('\n');
  assert.match(lines, /Tried foreground-1080: exit 0: Error: no\n.*Source of foreground-1080: S1\n.*Tried service-1080: exit 0: ok; recording\n.*Source of service-1080: S2\n.*Not tried: service-default/s);
  assert.match(lines, /Quest: Meta Quest 3, build B1/);
  assert.match(lines, /Recorder property, last read: "0"/);
});

test('the log says the original stays on the headset and decides neither an eye nor the room', () => {
  const lines = probeLines('MR clip', probe({ files: [file({ clip: item({ stereo: 'left-right' }) })] })).join('\n');
  assert.match(lines, /File: Video-1\.mp4\n.*On the headset: internal storage, Oculus\/VideoShots\/Video-1\.mp4; left in place, remove it by hand if unwanted/s);
  // The saved log's own path filter must keep every line that names a file.
  for (const line of probeLines('MR clip', { ...probe(), folder: 'media/c-1' })) assert.equal(diagnosticText(line), line);
  assert.match(lines, /Stereo tag: left-right/);
  assert.match(lines, /Eyes and room: not decided by the test/);
  assert.doesNotMatch(lines, /removed|one view|both eyes|room: likely/i);
});

test('a copy and a frame are named only while they are on disk', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'hvideo-log-'));
  try {
    writeFileSync(path.join(dir, 'Video-1.mp4'), 'x'); writeFileSync(path.join(dir, 'Video-1.png'), 'x');
    const here = probeLines('c', { ...probe({ files: [file({ path: path.join(dir, 'Video-1.mp4'), frame: path.join(dir, 'Video-1.png') })] }), folder: 'media/c-1' }).join('\n');
    assert.match(here, /Copy in this result: media\/c-1\/Video-1\.mp4/);
    assert.match(here, /Frame in this result: media\/c-1\/Video-1\.png/);
    assert.match(here, /look at the kept frame/);
    const gone = probeLines('c', { ...probe({ files: [file({ path: path.join(dir, 'missing.mp4'), frame: path.join(dir, 'missing.png') })] }), folder: 'media/c-1' }).join('\n');
    assert.doesNotMatch(gone, /Copy in this result|Frame in this result/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the ending says Stop only when the recorder was read as off', () => {
  assert.match(probeLines('c', probe()).join('\n'), /Ended: by Stop after/);
  assert.match(probeLines('c', probe({ endedBy: 'unconfirmed' })).join('\n'), /Ended: Stop sent, recorder not read as off/);
  assert.doesNotMatch(probeLines('c', probe({ endedBy: 'unconfirmed' })).join('\n'), /Ended: by Stop/);
});

test('the ending does not credit a refused Stop, and the frame hint appears only for a kept frame', () => {
  assert.match(probeLines('c', probe({ endedBy: 'idle' })).join('\n'), /Ended: recorder read as off, but the Stop reply was not an acceptance/);
  assert.doesNotMatch(probeLines('c', probe({ endedBy: 'idle' })).join('\n'), /Ended: by Stop/);
  const none = probeLines('c', probe()).join('\n');
  assert.doesNotMatch(none, /look at the kept frame/);
  assert.match(none, /no frame was kept to look at/);
});

test('playback is decoded, failed or unverified, and a header alone is never called playing', () => {
  assert.match(probeLines('c', probe()).join('\n'), /Playback: decoded/);
  assert.match(probeLines('c', probe({ files: [file({ clip: { playback: 'failed', problem: 'Invalid data' } })] })).join('\n'), /Playback: failed, Invalid data/);
  assert.match(probeLines('c', probe({ files: [file({ clip: { playback: 'unverified', problem: 'no FFmpeg or FFprobe beside the display host' } })] })).join('\n'), /Playback: unverified, no FFmpeg or FFprobe beside the display host/);
  assert.match(probeLines('c', probe({ files: [file({ frame: undefined, frameProblem: 'FFmpeg decoded the clip but saved no frame' })] })).join('\n'), /Frame: FFmpeg decoded the clip but saved no frame/);
});

test('a clip that is corrupt or a headset that keeps recording fails; a refusal, no clip, a failed copy, unverified playback or no frame only leave it incomplete', () => {
  assert.deepEqual(worst(probe()), { faults: [], missing: [] });
  assert.deepEqual(worst(probe({ fault: 'The headset kept recording after Stop' })).faults, ['MR clip: the headset kept recording after Stop']);
  assert.deepEqual(worst(probe({ files: [file({ clip: { playback: 'failed', problem: 'Invalid data' } })] })).faults, ['MR clip: clip does not play (Invalid data)']);
  assert.deepEqual(worst(probe({ fault: 'No start command made the headset record', used: null, files: [] })).missing, ['MR clip: No start command made the headset record']);
  assert.deepEqual(worst(probe({ files: [] })).missing, ['MR clip: no clip']);
  assert.deepEqual(worst(probe({ files: [file({ pulled: false, clip: undefined })] })).missing, ['MR clip: clip not copied']);
  assert.deepEqual(worst(probe({ files: [file({ clip: { playback: 'unverified' } })] })).missing, ['MR clip: playback unverified']);
  assert.deepEqual(worst(probe({ files: [file({ frame: undefined })] })).missing, ['MR clip: no frame saved']);
  assert.deepEqual(worst(probe({ files: [file({ problem: 'the copy is 5 bytes, the headset file is 9' })] })).missing, ['MR clip: the copy is 5 bytes, the headset file is 9']);
  assert.deepEqual(classify('MR clip', { error: 'The run is not on the cable link' }).missing, ['MR clip: The run is not on the cable link']);
});

test('a refusal or missing footage is reported as a gap and never as recorded, and only a fault fails the run', () => {
  const refused = row(three(probe({ fault: 'No start command made the headset record', used: null, files: [] })));
  const broken = row(three(probe({ fault: 'The headset kept recording after Stop' })));
  assert.deepEqual(videoGaps([refused]), ['Cable MR clip: No start command made the headset record.']);
  assert.deepEqual(videoFaults([refused]), []);
  assert.deepEqual(videoFaults([broken]), ['Cable MR clip: the headset kept recording after Stop']);
  assert.deepEqual(videoGaps([{ name: 'Wi-Fi · XR Build Dev', skipped: 'No Quest answered over Wi-Fi.' }]), ['Wi-Fi: skipped.']);
  // a selected lane whose phase never ran still names each expected clip with its reason
  assert.deepEqual(videoGaps([row([], { phases: [] })]), ['Cable MR clip: no MR/VR session ran.', 'Cable MR short: no MR/VR session ran.', 'Cable VR clip: no MR/VR session ran.']);
  assert.match(videoResults([row([], { phases: [], drawn: false })]).join('\n'), /MR clip: not measured \(no immersive frame was drawn\)/);
  assert.match(videoResults([refused]).join('\n'), /MR clip: not measured/);
  assert.doesNotMatch(videoResults([refused]).join('\n'), /MR clip: recorded/);
});

test('a skipped lane still names its three planned clips, and only a measured clip is called copied and decoded', () => {
  const skipped = videoResults([{ name: 'Wi-Fi � XR Build Dev', part: 'wifi', skipped: 'No Quest answered over Wi-Fi.' }]).join('\n');
  for (const label of ['MR clip', 'MR short', 'VR clip']) assert.match(skipped, new RegExp(`${label}: not measured \\(the lane was skipped`));
  const text = videoResults([row(three(probe({ files: [file({ clip: { playback: 'unverified', problem: 'FFmpeg did not finish (cancelled, timed out or could not start)' } })] })))]).join('\n');
  assert.match(text, /MR clip: not measured \(playback unverified\)/);
  assert.match(text, /MR short: copied and decoded, started by foreground-1080/);
  assert.doesNotMatch(text, /Each clip is copied/);
});

test('only a clip that was recorded and decoded with a frame counts as observed, and the prompt names just those clips', () => {
  assert.equal(observed(probe()), true);
  for (const bad of [probe({ files: [file({ problem: 'the copy is 5 bytes, the headset file is 9' })] }), probe({ files: [file({ pulled: false })] }), probe({ files: [] }), probe({ files: [file({ frame: undefined })] }), probe({ files: [file({ clip: { playback: 'unverified' } })] }), { error: 'x', files: [] }]) assert.equal(!!observed(bad), false);
  const asked = row(three(probe()));
  asked.phases[0].reading.prompt = { answer: 'No', seen: ['MR clip', 'VR clip'], unseen: ['MR short'] };
  assert.match(videoResults([asked]).join('\n'), /Prompt on the headset: No \(answer given after clips eligible to watch: MR clip, VR clip\); no answer for: MR short; the focus lines show only package names and cannot rule out a brief prompt/);
  const none = row(three(probe({ files: [] })));
  none.phases[0].reading.prompt = { answer: 'Unobserved', asked: false, seen: [], unseen: ['MR clip', 'MR short', 'VR clip'] };
  assert.match(videoResults([none]).join('\n'), /Prompt on the headset: Not asked \(no clip was copied, decoded and framed\)/);
  assert.match(videoResults([row(three(probe()))]).join('\n'), /Prompt on the headset: Not reached \(the test ended before the question\)/);
  assert.match(videoResults([asked]).join('\n'), /Not exercised: a cable pulled mid-recording, a Wi-Fi drop, the recording cap/);
});
