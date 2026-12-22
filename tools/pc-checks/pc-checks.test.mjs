// The ask behind these tests: one standard script for PC checks, where the person picks a check by an argument or a
// menu number, the script starts the app, and every log lands in the script's own folder to send back.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { eyeWidthResults, logFileFor, pacingSummary, parseCommand, recordingCue } from './pc-checks.mjs';

const folder = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(folder, 'pc-checks.mjs');

test('a check is picked by its name or by its menu number, with options after it', () => {
  assert.equal(parseCommand(['sync']).check, 'sync');
  const typed = parseCommand(['2', '--app', 'Launcher']);
  assert.equal(typed.check, 'delay');
  assert.equal(typed.app, 'Launcher');
  assert.equal(parseCommand(['1']).check, 'hands');
  assert.equal(parseCommand(['3']).check, 'sync');
  assert.equal(parseCommand(['4', '--seconds', '30']).check, 'record');
  assert.equal(parseCommand(['5']).check, 'eyewidth');
  assert.equal(parseCommand(['eyewidth', '--app', 'Launcher']).app, 'Launcher');
});

test('an unknown check or option is refused with the reason the menu shows', () => {
  assert.throws(() => parseCommand(['9']), /There is no check 9\. Choose 1 \(hands\), 2 \(delay\), 3 \(sync\), 4 \(record\), 5 \(eyewidth\)\./);
  assert.throws(() => parseCommand(['hands', '--seconds', '5']), /--seconds must be a whole number from 10 to 600\./);
  assert.throws(() => parseCommand(['delay', '--seconds', '30']), /--seconds applies to the hands and record checks only\./);
  assert.throws(() => parseCommand(['hands', '--render', '60', '--tracking', '30', '--step', '10']), /apply to the sync check only/);
});

test('a run writes its log into the folder of the script, and Git leaves that log out of the checkout', () => {
  const log = logFileFor('hands', parseCommand(['hands']).out, new Date(2026, 11, 22, 20, 11, 57));
  assert.equal(log, path.join(folder, 'pc-check-hands-2026-12-22-201157.txt'));
  const timeline = log.replace(/\.txt$/, '-hand-timeline.json');
  const recording = path.join(folder, 'pc-check-record-2026-12-22-201157-recording', 'manifest.json');
  // check-ignore exits 0 for an ignored path and 1 for a path Git would show as a change.
  const ignored = file => { try { execFileSync('git', ['check-ignore', '-q', file], { cwd: folder, stdio: 'ignore' }); return true; } catch { return false; } };
  assert.equal(ignored(log), true);
  assert.equal(ignored(timeline), true);
  assert.equal(ignored(recording), true);
  assert.equal(ignored(script), false);
  assert.equal(ignored(path.join(folder, 'pc-checks.cmd')), false);
});

// The ask for the recording: hold the hand still, then move it slowly, then fast, so the replay has rest and motion.
test('a 20-second recording prompts still, then slow, then fast moves', () => {
  assert.equal(recordingCue(0, 20), 'Hold your hand still in front of the cameras.');
  assert.equal(recordingCue(6, 20), 'Hold your hand still in front of the cameras.');
  assert.equal(recordingCue(7, 20), 'Now move your hand slowly.');
  assert.equal(recordingCue(13, 20), 'Now move your hand slowly.');
  assert.equal(recordingCue(14, 20), 'Now move your hand fast, half a metre per second or more.');
  assert.equal(recordingCue(25, 20), 'Now move your hand fast, half a metre per second or more.');
});

// The ask for comparisons: one run switches every setting variant itself and its one log holds the readings of each. For
// Eye width these are the page and hand tracking rates at Full and at Panel, and the person's verdict on what they saw.
// The readings come from a lab run on a laptop without hand cameras, its window showing 1494 of each 2988-pixel eye.
const labPhase = (name, eye, pageFps) => ({ name, samples: pageFps.map((fps, t) => ({ t, pageFps: fps, handsHz: 0, hands: 0, handState: 'off', eyeW: eye[0], eyeH: eye[1] })) });
const labFull = labPhase('Full', [2988, 1681], [0, 25.7, 60, 60, 60, 60, 49, 60, 59.9, 60.1, 60, 60, 60, 60, 60, 60, 60, 60.1, 59.9, 60.1,
  60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60.1, 60]);
const labPanel = labPhase('Panel', [1494, 1681], [60, 60, 60, 60.1, 59.9, 60.1, 60, 60, 60.1, 59.9, 60.1, 60, 60, 60.1, 60, 60, 59.9, 60.1, 60, 60.1,
  60, 60, 60, 60, 60, 60, 60.1, 60, 60, 60, 60, 60.1, 60, 60, 60, 60.1, 60, 60, 60, 60]);

test('the eyewidth results give both rates and the drawn size at Full and at Panel, the pixels Panel saves and the verdict', () => {
  assert.deepEqual(eyeWidthResults({ full: labFull, panel: labPanel, report: { page: 2988, shown: 1494 }, verdict: 'edges shimmer a little at Panel' }), [
    'Status samples after 10 s settling (median, lowest):',
    'Full      page 60.0 fps (lowest 59.9) | hands 0.0 fps (lowest 0.0) | a hand seen in 0 of 40 s | drawn 2988x1681 per eye',
    'Panel     page 60.0 fps (lowest 59.9) | hands 0.0 fps (lowest 0.0) | a hand seen in 0 of 40 s | drawn 1494x1681 per eye',
    'Panel minus Full (medians): page +0.0 fps | hands +0.0 fps',
    'The display shows 1494 of each 2988-pixel eye, so Panel draws 50% of the pixels Full draws.',
    'What you saw at Panel: edges shimmer a little at Panel',
  ]);
});

test('the eyewidth results say why Panel drew no fewer pixels than Full', () => {
  const tail = (report, panel = labPanel) => eyeWidthResults({ full: labFull, panel, report, verdict: null }).slice(4);
  assert.deepEqual(tail({ page: 1494, shown: 1494 }), [
    "This display shows each eye at the page's whole width (1494 px), so Panel draws the same as Full here.",
    'What you saw at Panel: not asked (unattended run).',
  ]);
  assert.deepEqual(tail(null), [
    'The page did not say how wide the display shows each eye, so Panel drew the whole width like Full. Update XR Build, then run this again.',
    'What you saw at Panel: not asked (unattended run).',
  ]);
  assert.deepEqual(tail({ page: 2988, shown: 1494 }, labPhase('Panel', [2988, 1681], labPanel.samples.map(s => s.pageFps))), [
    'The display shows 1494 of each 2988-pixel eye, so Panel draws 50% of the pixels Full draws.',
    'Panel did not take effect: the page kept drawing 2988x1681 per eye.',
    'What you saw at Panel: not asked (unattended run).',
  ]);
});

// The governor and Eye width lines are from the lab run above. Its app had no hand input, so its host wrote no pacing
// reports: these are a hand-tracking run's, the first two in the fps form today's host prints (native/host/src/main.cpp)
// and the last two as a host built before that change printed them.
test('the pacing summary keeps the host reports of each Sync and Eye width state apart', () => {
  const hostLines = [
    '    0.001 [host] frame governor on, lowest 30 fps, tracking target 45 fps, step 15 fps',
    '    5.301 [host] pacing (one frame per tracking pass): page 57.3 fps, tracking 45.7 fps, pass 16.0 ms',
    '   10.308 [host] pacing (one frame per tracking pass): page 46.9 fps, tracking 50.3 fps, pass 14.1 ms',
    '   43.012 [page] [render] eye width panel: drawn 1494x1681 per eye (window shows 1494 of 2988)  (https://app.local/assets/main-xNmsL7np.js:137)',
    '   45.310 [host] pacing (one frame per tracking pass): page 48.0 fps, tracking 51.2 Hz, pass 13.6 ms',
    '   50.311 [host] pacing (one frame per tracking pass): page 47.8 fps, tracking 50.2 Hz, pass 14.1 ms',
  ];
  assert.deepEqual(pacingSummary(hostLines), [
    'Host pacing reports, every 5 s (median page fps, tracking fps, tracker pass ms; pass max):',
    'Sync on (Render 30, Tracking 45, Rate step 15): page 46.9 | tracking 45.7 fps | pass 14.1 ms (max 16.0) | 2 reports',
    'Sync on (Render 30, Tracking 45, Rate step 15), Eye width Panel (drawn 1494x1681 per eye): page 47.8 | tracking 50.2 fps | pass 13.6 ms (max 14.1) | 2 reports',
  ]);
});

test('a check that cannot reach the panel still writes its log, saying why it stopped', async t => {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks' });
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
    server.on('error', reject);
  });
  const child = spawn(process.execPath, [script, 'hands', '--port', String(port), '--out', out], { env: { ...process.env, XRB_PC_CHECKS_UNATTENDED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  const code = await new Promise(resolve => child.on('exit', resolve));
  assert.equal(code, 1);
  const logs = fs.readdirSync(out);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^pc-check-hands-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/);
  const text = fs.readFileSync(path.join(out, logs[0]), 'utf8');
  assert.match(text, /Step 1 of 5: finding the XR Build control panel/);
  assert.match(text, new RegExp(`Stopped: No XR Build panel answers on port ${port}\\. Open that panel, then run this again\\.`));
  assert.match(text, /The check stopped\. Send this file to the agent; it says why:/);
  assert.match(stdout, /Stopped: No XR Build panel answers/);
});
