// Intent: each saved clip is compared with the page the host presents, whole in 2D and its left eye in 3D, never with the
// smaller size the app draws at. On a stereo display with a 1920x1080 eye, an app at Render scale 75% and Eye width Panel
// draws 720x810, and its correct 1920x1080 clips must pass. A clip holding both eyes or only the drawn size still fails.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureOf, videoCheck, videoSteps } from './video-check.mjs';

const eyeOf = page => ({ width: page.stereo ? page.width / 2 : page.width, height: page.height });

/** The panel and host of a stereo display whose eye is 1920x1080 (3840x1080 side by side in 3D), the app drawing 720x810 per eye. */
function stereoDisplay({ coded = eyeOf, formats = ['h264', 'hevc', 'av1'] } = {}) {
  let flat = false, recording = null, count = 0;
  const videos = [], clips = new WeakMap();
  const page = () => flat ? { width: 1920, height: 1080, stereo: false } : { width: 3840, height: 1080, stereo: true };
  const save = (state = 'complete', reason) => {
    videos.push({ id: recording.id, format: recording.format, platform: 'desktop', state, reason, durationMs: 6000, dropped: 0, ...coded(page()) });
    recording = null;
  };
  const api = async (_port, method, route, body) => {
    if (route === '/api/run/state') return { status: { stereo: !flat, eyeW: flat ? 721 : 720, eyeH: 810, pageFps: 60 }, page: page() };
    if (route === '/api/run/view') { if (recording) save('partial', "The app's size changed while recording."); flat = body.flat; return {}; }
    if (route === '/api/screenshots/video-formats') return { formats };
    if (route === '/api/host') return { exe: 'C:/host/host.exe' };
    if (route === '/api/screenshots/list') return { videos: [...videos], video: recording ? { id: recording.id, phase: 'recording' } : { id: null, phase: 'idle' } };
    if (route === '/api/screenshots/video-start') { recording = { id: `clip-${++count}`, format: body.format }; return { id: recording.id }; }
    if (route === '/api/screenshots/video-stop') { save(); return {}; }
    throw new Error(`${method} ${route} is not served`);
  };
  const media = async (_port, route, _signal, headers) => {
    const clip = videos.find(video => route.endsWith(`=${video.id}`)), bytes = Buffer.alloc(2048, videos.indexOf(clip) + 1);
    clips.set(bytes, clip);
    return headers?.range ? { status: 206, bytes: bytes.subarray(0, 1024) } : { status: 200, bytes };
  };
  const probe = async (_tools, bytes) => {
    const clip = clips.get(bytes);
    return { codec: clip.format, width: clip.width, height: clip.height, pictures: 180, firstMs: 0, lastMs: 5967, widestGapMs: 34, seekedMs: 3000, marker: null };
  };
  const steps = [], run = { port: 1, copy: true, start: async () => {}, stopRun: async () => { if (recording) save(); return true; } };
  return { steps, check: () => videoCheck(run, { step: name => steps.push(name), api, sleep: async () => {}, checkSignal: () => undefined, media, probe }) };
}

test('a 2D clip of the whole page and a 3D clip of its left eye pass, though the app draws only 720x810', async () => {
  const display = stereoDisplay(), { results, faults } = await display.check();
  assert.deepEqual(faults, []);
  for (const tag of ['h264 2D', 'hevc 2D', 'av1 2D', 'h264 3D', 'hevc 3D', 'av1 3D', 'resize', 'app end'])
    assert.ok(results.some(line => line.startsWith(`Video ${tag} source:`) && line.includes("coded 1920x1080, the display's own picture size")), `${tag}:\n${results.join('\n')}`);
  assert.ok(results.includes('Video h264 2D page rate: 60.0 off, 60.0 on (fps), change 0.0; picture 1920x1080, drawn 721x810 per eye.'), results.join('\n'));
  assert.ok(results.includes('Video h264 3D page rate: 60.0 off, 60.0 on (fps), change 0.0; picture 1920x1080, drawn 720x810 per eye.'), results.join('\n'));
  assert.ok(!results.some(line => /did not hold/.test(line)), 'the drawn size changing with the view is not a display change');
  assert.equal(display.steps.length, videoSteps, display.steps.join(', '));
});

test('a 3D clip holding both eyes, or any clip holding only the drawn size, fails', async () => {
  const both = await stereoDisplay({ coded: page => ({ width: page.width, height: page.height }), formats: ['h264'] }).check();
  assert.deepEqual(both.faults.filter(line => /coded/.test(line)), ["Video h264 3D: coded 3840x1080, not the display's 1920x1080.", "Video resize: coded 3840x1080, not the display's 1920x1080."]);
  const drawn = await stereoDisplay({ coded: () => ({ width: 720, height: 810 }), formats: ['h264'] }).check();
  assert.deepEqual(drawn.faults.filter(line => /coded/.test(line)).map(line => line.split(':')[0]), ['Video h264 2D', 'Video h264 3D', 'Video resize', 'Video app end']);
});

test('the picture is the whole page in 2D and its left half in 3D', () => {
  assert.deepEqual(pictureOf({ width: 1920, height: 1080, stereo: false }), { width: 1920, height: 1080 });
  assert.deepEqual(pictureOf({ width: 3841, height: 1080, stereo: true }), { width: 1920, height: 1080 });
  assert.equal(pictureOf(null), null);
});
