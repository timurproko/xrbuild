// The check engine's tests: tools/pc-checks/engine.mjs and the modules it runs. Checks start in-process through
// fixtures/check-options.mjs, as Debug Tests starts them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { optionsFor, runCheck, withPrepared } from './fixtures/check-options.mjs';
import { executeCheck, WAKE_WAIT_S, INPUT_VARIANTS, inputsResults, RENDER_VARIANTS, renderResults, queuedAhead, analyseTimeline, handLosses, SHAKE_VARIANTS, shakeResults, wristResiduals, AppRun, asOwnedCheck, busiestGpuEngine, cameraRates, cameraViewGaps, cameraViewResults, eyeWidthResults, handReadiness, HANDS_LATE_S, logFileFor, readHostLog, pacingSummary, shownPath, presentResults, recordingCue, refreshRepeats, RunLog, sampleTable, sceneLevels, sceneResults, settledTimeline, timelineReport, trimTimeline, turnResults, turnVerdicts, wristSteps } from './engine.mjs';
import { replayFaults, sweepRows, tensorrtGaps, tensorrtState, tuneVerdicts } from './tune.mjs';
import { recordingsCheck, WAIT_S } from './recordings-check.mjs';
import { renderFaults, renderGaps } from './render-results.mjs';
import { eyeWidthFaults, eyeWidthGaps, inputsFaults, inputsGaps, presentGaps, shakeSyncGap } from './summaries.mjs';
import { askWhileReading } from './observations.mjs';
import { timelineReading } from './timeline.mjs';
import { headsetWaitText, StartTimer } from './immersive.mjs';
import { movable } from './next.mjs';
import { partsFor } from './parts.mjs';
import { watchSubsteps } from './fixtures/substeps-watch.mjs';
import { APPEARANCE } from './observations.mjs';

const folder = path.dirname(fileURLToPath(import.meta.url));

test('a run writes its log into the check folder, and Git leaves that log out of the checkout', () => {
  const log = logFileFor('hands', optionsFor(['hands']).out, new Date(2026, 11, 22, 20, 11, 57));
  assert.equal(log, path.join(folder, 'pc-check-hands-2026-12-22-201157.txt'));
  const timeline = log.replace(/\.txt$/, '-hand-timeline.json');
  const recording = path.join(folder, 'pc-check-record-2026-12-22-201157-recording', 'manifest.json');
  // check-ignore exits 0 for an ignored path and 1 for a path Git would show as a change.
  const ignored = file => { try { execFileSync('git', ['check-ignore', '-q', file], { cwd: folder, stdio: 'ignore' }); return true; } catch { return false; } };
  assert.equal(ignored(log), true);
  assert.equal(ignored(timeline), true);
  assert.equal(ignored(recording), true);
  assert.equal(ignored(path.join(folder, 'engine.mjs')), false);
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
    'What you saw at Full and Panel: edges shimmer a little at Panel',
  ]);
});

// XR2-1204: a Panel that did not take effect is the Eye width test's own result broken, so the run fails; a display that
// shows the whole eye, or a page that did not say, is not.
test('the eyewidth results say why Panel drew no fewer pixels than Full', () => {
  const tail = (report, panel = labPanel) => eyeWidthResults({ full: labFull, panel, report, verdict: null }).slice(4);
  const ignored = labPhase('Panel', [2988, 1681], labPanel.samples.map(s => s.pageFps));
  assert.deepEqual([eyeWidthFaults({ panel: ignored, report: { page: 2988, shown: 1494 } }), eyeWidthFaults({ panel: labPanel, report: { page: 2988, shown: 1494 } }),
    eyeWidthFaults({ panel: ignored, report: { page: 1494, shown: 1494 } }), eyeWidthFaults({ panel: ignored, report: null })], [['Panel did not take effect.'], [], [], []]);
  assert.deepEqual(tail({ page: 1494, shown: 1494 }), [
    "This display shows each eye at the page's whole width (1494 px), so Panel draws the same as Full here.",
    'What you saw at Full and Panel: not asked (unattended run).',
  ]);
  assert.deepEqual(tail(null), [
    'The page did not say how wide the display shows each eye, so Panel drew the whole width like Full. Update XR Build, then run this again.',
    'What you saw at Full and Panel: not asked (unattended run).',
  ]);
  assert.deepEqual(tail({ page: 2988, shown: 1494 }, labPhase('Panel', [2988, 1681], labPanel.samples.map(s => s.pageFps))), [
    'The display shows 1494 of each 2988-pixel eye, so Panel draws 50% of the pixels Full draws.',
    'Panel did not take effect: the page kept drawing 2988x1681 per eye.',
    'What you saw at Full and Panel: not asked (unattended run).',
  ]);
});

// XR2-1238: without the page's eye width Panel draws the whole width like Full, so a run that read Panel took no valid reading
// of it and reads incomplete; with it, the run is a reading whatever Panel drew. The reports are the lab run's above.
test('the eyewidth check names a Panel read without the page\'s eye width as missing', () => {
  assert.deepEqual([eyeWidthGaps(null), eyeWidthGaps({ page: 2988, shown: 1494 }), eyeWidthGaps({ page: 1494, shown: 1494 })], [['The page did not report its eye width.'], [], []]);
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
  await assert.rejects(runCheck(optionsFor(['hands', '--port', String(port), '--out', out])), error => error.logged === true);
  const logs = fs.readdirSync(out);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^pc-check-hands-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/);
  const text = fs.readFileSync(path.join(out, logs[0]), 'utf8');
  assert.match(text, /Step 1 of 5: finding the XR Build control panel/);
  assert.match(text, /Result: FAILED\.\nStopped: /);
  assert.match(text, new RegExp(`Stopped: No XR Build panel answers on port ${port}\\. Open that panel, then run this again\\.`));
  assert.match(text, new RegExp(`The check stopped: No XR Build panel answers on port ${port}\\. Open that panel, then run this again\\.\\nLocal file saved up to the stop:\\n`));
});

// The ask for the turn check: record the cameras while the person moves a hand, then let bench:hands turn replay that
// recording on TensorRT and CUDA with the tracker's turn wait off and on, and leave one log with the table, each run's
// turn wait figures and the verdict. The table and result shapes are those bench:hands turn writes (tools/bench-hands in
// the XR Build workspace); the readings are typed by hand.
const TURN_TABLE = [
  '| Engine | Tracking fps, wait off | Tracking fps, wait on | Page fps, wait off | Page fps, wait on | Passes that waited (timed out) | Host following share, wait on | Wait helps |',
  '|---|---|---|---|---|---|---|---|',
  '| tensorrt | 41.0 | 47.5 | 45.2 | 45.0 | 2802 (31) | 92% | yes |',
  '| cuda | 38.0 | 38.6 | 45.1 | 44.9 | 0 | n/a | not judged: the wait never ran (no pass waited, or the host never followed) |',
];
const turnRun = (inference, turnWait, tracking, page, turnWaitTotals, followingShare, notes = []) => ({
  inference, turnWait, label: `turn-${inference}-wait-${turnWait ? 'on' : 'off'}`, resultFile: `2026-12-23-turn-${inference}-wait-${turnWait ? 'on' : 'off'}.json`,
  result: { settings: { syncRender: true, turnWait }, metrics: { trackingHz: { p50: tracking }, pageFps: { p50: page }, turnWait: turnWaitTotals, followingShare }, notes },
});

test('the turn results give the table, each run with its turn wait totals, and the verdict per engine', () => {
  const fallback = 'TensorRT was requested but the hand models ran on CUDA; these figures are not TensorRT figures';
  const runs = [
    turnRun('tensorrt', false, 41, 45.2, null, 0.9, ['hand models ran on TensorRT']),
    turnRun('tensorrt', true, 47.5, 45, { passesWaited: 2802, timedOut: 31, meanMs: 4.2 }, 0.92),
    turnRun('cuda', false, 38, 45.1, null, null, [fallback]),
    { ...turnRun('cuda', true, 38.6, 44.9, null, 0), result: null },
  ];
  const lines = turnResults({ recording: { folder: 'D:\\pc-checks\\pc-check-turn-x-recording', files: 3, bytes: 2.1e9 }, table: TURN_TABLE, runs, saved: 'D:\\bench\\results\\turn-2026-12-23-pc-check-x.json' });
  assert.deepEqual(lines, [
    'Recording: D:\\pc-checks\\pc-check-turn-x-recording (3 files, 2.10 GB). It holds camera images and stays on this PC: keep the raw files local.',
    "bench:hands turn replayed it with Sync render with tracking on, once per engine with the tracker's turn wait off and once on:",
    ...TURN_TABLE,
    '',
    "Each run (median tracking and page fps; turn wait totals from the tracker's turn wait lines; following from the host's pacing lines):",
    'TensorRT, turn wait off: tracking 41.0 fps, page 45.2 fps, Sync render on | turn wait: no pass waited | host followed tracking in 90% of its pacing reports',
    'TensorRT, turn wait on: tracking 47.5 fps, page 45.0 fps, Sync render on | turn wait: 2802 passes waited, 31 timed out, mean 4.2 ms | host followed tracking in 92% of its pacing reports',
    `CUDA, turn wait off: tracking 38.0 fps, page 45.1 fps, Sync render on | turn wait: no pass waited | no host pacing reports | ${fallback}`,
    'CUDA, turn wait on: its result file 2026-12-23-turn-cuda-wait-on.json was not readable.',
    '',
    'Verdict, does the turn wait help:',
    'TensorRT: yes',
    'CUDA: not judged: the wait never ran (no pass waited, or the host never followed)',
    'Comparison file: D:\\bench\\results\\turn-2026-12-23-pc-check-x.json',
  ]);
  // XR2-1204: a result file bench:hands listed that does not open again was made and lost, so the run fails with it.
  assert.deepEqual(replayFaults(runs), ['Result 2026-12-23-turn-cuda-wait-on.json did not open again.']);
});

test('the turn verdict is read by column heading, and a table without a Wait helps column gives none', () => {
  const moved = TURN_TABLE.map(line => { const cells = line.split('|').slice(1, -1); return `|${[cells.at(-1), ...cells.slice(0, -1)].join('|')}|`; });
  assert.deepEqual(turnVerdicts(moved), [{ engine: 'TensorRT', verdict: 'yes' }, { engine: 'CUDA', verdict: 'not judged: the wait never ran (no pass waited, or the host never followed)' }]);
  assert.equal(turnVerdicts(['| Engine | Tracking fps |', '|---|---|', '| cuda | 38.0 |']), null);
  assert.equal(turnVerdicts([]), null);
});

const rootPackageManager = JSON.parse(fs.readFileSync(path.join(folder, '..', '..', 'package.json'), 'utf8')).packageManager;
const currentTracker = { exists: true, outdated: false, plugins: [{ dir: 'input-tracker', built: true, outdated: false, newestSource: null }, { dir: 'input-tracker/ort-wrapper', built: true, outdated: false, newestSource: null }] };

const benchExeIn = workspace => path.join(workspace, 'plugins', 'input-tracker', 'bin', 'input-tracker-bench.exe');

/**
 * A workspace whose bench:hands is the stand-in in fixtures/, with a built Ascendis and, unless `withoutBenchExe`, the
 * tracker's bench exe in its plugin bin folder.
 */
async function standInWorkspace(t, { without = [], flags = [], withoutBenchExe = false } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'pc-checks-workspace' });
  const bench = path.join(folder, 'fixtures', 'bench-hands-stand-in.mjs');
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'stand-in-workspace', private: true, packageManager: rootPackageManager, scripts: { 'bench:hands': `node "${bench}"${[...without.map(name => `--without-${name}`), ...flags].map(flag => ` ${flag}`).join('')}` } }));
  const app = path.join(root, 'projects', 'apps', 'ascendis', 'dist');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'index.html'), '<!doctype html>');
  if (!withoutBenchExe) {
    fs.mkdirSync(path.dirname(benchExeIn(root)), { recursive: true });
    fs.writeFileSync(benchExeIn(root), '');
  }
  return root;
}

/** A panel answering the routes the turn check reads: ping, the run state (no app running) and the host it runs. */
async function standInPanel(t, { workspace, host }) {
  const server = http.createServer((req, res) => {
    const body = { '/api/ping': { app: 'ds-control-panel', workspace }, '/api/run/state': { phase: 'idle' }, '/api/host': host }[req.url];
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body ?? { error: 'not found' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return server.address().port;
}

/**
 * Runs a check in-process with the options of its command words, as an agent tries it unattended. Resolves to whether it
 * stopped (code 1), its output folder, the files it wrote, its log and the outcome it gave Debug Tests (null when it stopped).
 * `benchExe` sets XRB_TRACKER_BENCH_EXE; the caller's
 * own is left out, so a developer's setting cannot supply the exe. `localAppData` stands in for the folder whose
 * XRBuild\logs\host.log the check reads, so a test never reads the developer's own host.log.
 */
async function runUnattended(t, args, { benchExe, localAppData } = {}) {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-out' });
  const values = { XRB_TRACKER_BENCH_EXE: benchExe };
  if (localAppData) values.LOCALAPPDATA = localAppData;
  setEnv(t, values);
  let code = 0, error = null, outcome = null;
  try { await runCheck(optionsFor([...args, '--out', out]), { measurements: value => { outcome = value; } }); } catch (failure) { code = 1; error = failure; }
  const names = fs.readdirSync(out).sort();
  const log = names.find(name => name.endsWith('.txt'));
  return { code, out, names, log: log ? fs.readFileSync(path.join(out, log), 'utf8') : '', error, outcome };
}

/** Sets environment variables for one test; a value of undefined removes the variable. Restored when the test ends. */
function setEnv(t, values) {
  const saved = Object.fromEntries(Object.keys(values).map(name => [name, process.env[name]]));
  for (const [name, value] of Object.entries(values)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  t.after(() => { for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } });
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// bench:hands runs through cmd.exe and corepack, as on the PC with the cameras.
const windowsOnly = { skip: process.platform !== 'win32' && 'bench:hands runs through cmd.exe' };

test('the turn check records, replays with bench:hands turn and writes the table, runs and verdict into one log', windowsOnly, async t => {
  const workspace = await standInWorkspace(t);
  const exe = path.join(workspace, 'host', 'app-host.exe');
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe } });
  const { code, out, names, log } = await runUnattended(t, ['turn', '--port', String(port), '--seconds', '10']);
  assert.equal(code, 0, log);
  const stamp = /^pc-check-turn-(\d{4}-\d{2}-\d{2}-\d{6})\.txt$/.exec(names.find(name => name.endsWith('.txt')))[1];
  const recording = path.join(out, `pc-check-turn-${stamp}-recording`);
  assert.deepEqual(names, [`pc-check-turn-${stamp}-recording`, `pc-check-turn-${stamp}.txt`]);
  assert.equal(fs.existsSync(path.join(recording, 'manifest.json')), true);
  for (let n = 1; n <= 7; n++) assert.match(log, new RegExp(`Step ${n} of 7: `));
  assert.match(log, new RegExp(`Host: ${escape(exe)}, with a current hand tracker build\\.`));
  assert.match(log, new RegExp(`Camera recorder: ${escape(benchExeIn(workspace))}`));
  assert.match(log, /The workspace's bench:hands has the turn, fresh, sweep commands\./);
  assert.match(log, new RegExp(escape(`corepack pnpm bench:hands record --seconds 10 --out "${recording}"`)));
  const app = path.join(workspace, 'projects', 'apps', 'ascendis', 'dist');
  assert.match(log, new RegExp(escape(`corepack pnpm bench:hands turn --recording "${recording}" --engines tensorrt,cuda --tag pc-check-${stamp} --app-dir "${app}" --host "${exe}"`)));
  assert.match(log, /Run 1 of 4: TensorRT, turn wait off\.[\s\S]*Run 2 of 4: TensorRT, turn wait on\.[\s\S]*Run 3 of 4: CUDA, turn wait off\.[\s\S]*Run 4 of 4: CUDA, turn wait on\./);
  const results = log.slice(log.indexOf('Step 7 of 7: results'));
  assert.match(results, new RegExp(escape(`Recording: ${recording} (2 files, 0.00 GB).`)));
  assert.match(results, /\| tensorrt \| 41\.0 \| 47\.5 \| 45\.2 \| 45\.0 \| 2802 \(31\) \| 92% \| yes \|/);
  assert.match(results, /CUDA, turn wait on: tracking 38\.6 fps, page 44\.9 fps, Sync render on \| turn wait: 2290 passes waited, 64 timed out, mean 5\.8 ms \| host followed tracking in 88% of its pacing reports/);
  assert.match(results, /Verdict, does the turn wait help:\r?\nTensorRT: yes\r?\nCUDA: no: tracking does not rise beyond 5% \(0\.6 fps\), page fps -0\.2\r?\n/);
  assert.match(results, new RegExp(`bench:hands report of turn-cuda-wait-on-pc-check-${stamp}:\\r?\\n# Hand-load benchmark: turn-cuda-wait-on-pc-check-${stamp}`));
  assert.match(results, /Finished\. Saved locally:/);
});

// Debug Test must attribute each replay of the same recording, whether it runs all steps or just one later part.
for (const [check, part, expected] of [
  ['turn','all',['capture','trt','cuda']], ['turn','cuda',['cuda']],
  ['tune','all',['capture','0-tensorrt','0-cuda','1-tensorrt','1-cuda','2-tensorrt','2-cuda']], ['tune','2-cuda',['2-cuda']],
]) test(`Debug Test begins and measures ${check} / ${part} in order`, windowsOnly, async t => {
  const workspace = await standInWorkspace(t), out = await temporaryDirectory(t,{prefix:'pc-checks-selection'});
  const port = await standInPanel(t,{workspace,host:{...currentTracker,exe:path.join(workspace,'host','app-host.exe')}});
  const starts=[], completed=[], measured=new Set();
  await executeCheck(optionsFor([check,'--part',part,'--port',String(port),'--out',out,'--seconds','10']), {
    part:id=>starts.push(id), completed:id=>completed.push(id),
    reading:(row,id)=>{ if (row.label==='Benchmark replay' && Number.isFinite(row.trackingRate)) measured.add(id); },
  });
  assert.deepEqual(starts,expected); assert.deepEqual(completed,expected);
  assert.deepEqual([...measured],expected.filter(id=>id!=='capture'));
});

test('the turn check stops before recording when the host or the hand tracker needs Rebuild', windowsOnly, async t => {
  const workspace = await standInWorkspace(t);
  const exe = path.join(workspace, 'host', 'app-host.exe');
  const changed = 'plugins/input-tracker/src/hand_tracker.cpp';
  const cases = [
    [{ exe, exists: false, outdated: true, hostProblem: null, plugins: [] }, "Stopped: XR Build's host is not built. Press Rebuild in the panel, then run this again."],
    [{ exe, exists: true, outdated: true, newestSource: changed, plugins: [{ dir: 'input-tracker', built: true, outdated: true, newestSource: changed }] },
      `Stopped: The hand tracker plugin needs Rebuild (${changed} changed since it was built). Press Rebuild in the panel, then run this again.`],
  ];
  for (const [host, stopped] of cases) {
    const port = await standInPanel(t, { workspace, host });
    const { code, names, log } = await runUnattended(t, ['turn', '--port', String(port)]);
    assert.equal(code, 1);
    assert.deepEqual(names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
    assert.match(log, /Step 2 of 7: checking that this PC has what the comparison needs/);
    assert.doesNotMatch(log, /recording the cameras/);
    assert.match(log, new RegExp(escape(stopped)));
  }
});

test('the turn check stops before recording when the workspace has no turn command or no Ascendis build', windowsOnly, async t => {
  const old = await standInWorkspace(t, { without: ['turn'] });
  const oldPanel = await standInPanel(t, { workspace: old, host: { ...currentTracker, exe: path.join(old, 'host', 'app-host.exe') } });
  const first = await runUnattended(t, ['turn', '--port', String(oldPanel)]);
  assert.equal(first.code, 1);
  assert.deepEqual(first.names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.match(first.log, /Stopped: This workspace's bench:hands has no turn command\. Use Update in the panel menu, then run this again\./);

  const unbuilt = await standInWorkspace(t);
  fs.rmSync(path.join(unbuilt, 'projects', 'apps', 'ascendis', 'dist'), { recursive: true });
  const unbuiltPanel = await standInPanel(t, { workspace: unbuilt, host: { ...currentTracker, exe: path.join(unbuilt, 'host', 'app-host.exe') } });
  const second = await runUnattended(t, ['turn', '--port', String(unbuiltPanel)]);
  assert.equal(second.code, 1);
  assert.deepEqual(second.names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.match(second.log, /Stopped: Ascendis has no build in .*, and the replays show Ascendis\. Run Ascendis once in XR Build so it builds, then run this again\./);
});

// The ask for the tune check: one recording, then turn wait, fresh frames and the second-hand search, depth sample and
// smoothing variants (each on TensorRT and CUDA where the command takes an engine) in one unattended run that ends with
// a keep or change line per setting, hand drops included, and says whether the hand models ran on TensorRT.
test('the tune check records once, runs every comparison and ends its log with one verdict line per setting', windowsOnly, async t => {
  const workspace = await standInWorkspace(t);
  const exe = path.join(workspace, 'host', 'app-host.exe');
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe } });
  const { code, out, names, log } = await runUnattended(t, ['tune', '--port', String(port), '--seconds', '10']);
  assert.equal(code, 0, log);
  const stamp = /^pc-check-tune-(\d{4}-\d{2}-\d{2}-\d{6})\.txt$/.exec(names.find(name => name.endsWith('.txt')))[1];
  const recording = path.join(out, `pc-check-tune-${stamp}-recording`);
  assert.deepEqual(names, [`pc-check-tune-${stamp}-recording`, `pc-check-tune-${stamp}.txt`]);
  assert.equal(log.split('bench:hands record --seconds 10').length - 1, 1, 'one recording');
  const app = path.join(workspace, 'projects', 'apps', 'ascendis', 'dist');
  const tail = `--tag pc-check-${stamp} --app-dir "${app}" --host "${exe}"`;
  for (const command of [
    `turn --recording "${recording}" --engines tensorrt,cuda ${tail}`, `fresh --recording "${recording}" --engines tensorrt,cuda ${tail}`,
    `sweep --recording "${recording}" --inference tensorrt --latency-variants ${tail}`, `sweep --recording "${recording}" --inference cuda --latency-variants ${tail}`,
  ]) assert.match(log, new RegExp(escape(`corepack pnpm bench:hands ${command}`)));
  assert.match(log, /Run 4 of 4: CUDA, turn wait on\./);
  assert.match(log, /Run 2 of 4: TensorRT, fresh frames on\.[\s\S]*Run 4 of 4: CUDA, fresh frames on\./);
  assert.match(log, /Run 14 of 14: TensorRT, 50fps-combined\./);
  assert.match(log, /Run 14 of 14: CUDA, 50fps-combined\./);

  const lines = log.trimEnd().split(/\r?\n/);
  const final = lines.slice(lines.lastIndexOf('Verdicts, one per setting:'));
  assert.equal(final.length, 7, final.join('\n'));
  const shipped = 'in the sweep the shipped settings drop the hand 14 (12) times at 28 fps, 14 (12) times at 50 fps (in brackets: drops after a pass of 50 ms or more).';
  assert.match(final[1], new RegExp(`^turnWait: change \\(turn it on\\)\\. Decided on TensorRT\\. TensorRT \\(yes\\): Tracking fps, wait off 41\\.0; Tracking fps, wait on 47\\.5; .* ${escape(shipped)}`));
  assert.match(final[1], /CUDA \(no: tracking does not rise beyond 5% \(0\.6 fps\), page fps -0\.2\): Tracking fps, wait off 38\.0/);
  assert.match(final[2], /^freshFrames: change \(turn it on\)\. Decided on TensorRT\. TensorRT \(yes\): Pose age p50 \/ p95 ms, off 31\.2 \/ 58\.0; Pose age p50 \/ p95 ms, on 24\.6 \/ 49\.1;/);
  assert.match(final[3], /^second-hand search interval: change \(look for a second hand every 10th pass instead of every 3rd; search-every-10 ships\)\. Decided on TensorRT\. TensorRT: 28 fps: shipped drops 14 \(12\), gap 202 \/ 640 ms, lag 41 \(41\) ms, jitter 1\.20 \(1\.20\) mm; search-every-10 drops 5 \(3\), gap 180 \/ 330 ms, lag 40 \(40\) ms, jitter 1\.21 \(1\.21\) mm, ship yes: drops fall from 14 to 5/);
  assert.match(final[3], /\| CUDA: 28 fps: shipped drops 44 \(42\)/);
  assert.match(final[4], /^depth sample: keep \(depth box scale 0\.25\)\. Decided on TensorRT\./);
  assert.match(final[5], /^smoothing: change \(lighter One Euro filter instead of 1\.0 \/ 5\.0 \/ 1\.0; filter-1\.5-40-3 ships\)\. Decided on TensorRT\./);
  assert.equal(final[6], 'Hand models ran on TensorRT: yes, in all 18 TensorRT runs');
  const results = log.slice(log.indexOf('Step 7 of 7: results'), log.indexOf('Panel lines of this run'));
  assert.match(results, /Verdicts, one per setting, keep or change with the numbers behind it:\r?\nturnWait: change/);
  assert.match(results, /28 fps: the shipped settings reproduce the drops: 14 drops, 12 after a pass of 50 ms or more\./);
  assert.match(results, /TensorRT, fresh frames on: tracking 47\.5 fps, pose age at publish 24\.6 \/ 49\.1 ms \(median \/ 95th percentile\) \| 1800 passes waited for a fresher frame/);
});

test('the tune check reports a bench command the workspace lacks in plain words and still runs the other comparisons', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { without: ['fresh', 'latency'] });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const { code, log } = await runUnattended(t, ['tune', '--port', String(port), '--seconds', '10']);
  assert.equal(code, 0, log);
  assert.match(log, /Not compared, fresh frames: bench:hands has no fresh command\. Use Update in the panel menu, then run this again to include it\./);
  assert.match(log, /Not compared, the sweep variants on TensorRT: bench:hands sweep has no --latency-variants option\./);
  const final = log.trimEnd().split(/\r?\n/).slice(-7);
  assert.match(final[1], /^turnWait: change \(turn it on\)\. Decided on TensorRT\./);
  assert.match(final[1], /Hand drops are not counted in this replay, and no sweep finished to count them\./);
  assert.equal(final[2], 'freshFrames: not compared: bench:hands has no fresh command; use Update in the panel menu');
  assert.equal(final[3], 'second-hand search interval: not compared: bench:hands sweep has no --latency-variants option; use Update in the panel menu');
  assert.match(final[5], /^smoothing: not compared: /);
});

// XR2-1238: a comparison that stops fails the whole run, as it fails the part run alone, while the others still finish.
test('the tune check goes on after one comparison stops, names why and fails the run with it', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { flags: ['--fail-fresh'] });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const { code, log, outcome } = await runUnattended(t, ['tune', '--port', String(port), '--seconds', '10']);
  assert.equal(code, 0, log);
  assert.match(log, /Not compared, fresh frames: bench:hands fresh stopped with code 1: /);
  const final = log.trimEnd().split(/\r?\n/).slice(-7);
  assert.match(final[2], /^freshFrames: not compared: bench:hands fresh stopped with code 1/);
  assert.match(final[3], /^second-hand search interval: change /);
  assert.deepEqual([outcome.faults, outcome.missing], [['Fresh frames: bench:hands fresh stopped with code 1.'], []]);
});

// XR2-1238: a sweep whose result file cannot be read gave no runs; it stops its comparison and fails the run, instead of
// leaving it out without a word.
test('the tune check names a sweep whose result file it cannot read and fails the run with it', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { flags: ['--unreadable-sweep'] });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const { code, log, outcome } = await runUnattended(t, ['tune', '--port', String(port), '--seconds', '10']);
  assert.equal(code, 0, log);
  assert.match(log, /Not compared, the sweep variants on TensorRT: bench:hands sweep finished without a readable result file \(.+sweep-.+\.json\)\./);
  assert.match(log.trimEnd().split(/\r?\n/).slice(-7)[3], /^second-hand search interval: not compared: bench:hands sweep finished without a readable result file/);
  assert.deepEqual(outcome.faults, ['The sweep variants on TensorRT: bench:hands sweep finished without a readable result file.', 'The sweep variants on CUDA: bench:hands sweep finished without a readable result file.']);
});

test('the tune check stops before recording when the workspace has none of the replay commands', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { without: ['turn', 'fresh', 'sweep'] });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const { code, names, log } = await runUnattended(t, ['tune', '--port', String(port)]);
  assert.equal(code, 1);
  assert.deepEqual(names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.match(log, /Stopped: This workspace's bench:hands has none of the turn, fresh, sweep commands\. Use Update in the panel menu, then run this again\./);
});

// The verdict reading, on tables typed in the shapes bench:hands prints.
const sweepTable = (baseline, search) => [
  '| Tracking fps (set) | Configuration | Tracking fps (measured) | Pass ms p50 / p95 | Finder passes | Hand drops (after a pass of 50 ms or more) | Gap a drop leaves ms, median / longest | Gap between poses ms, mean / p95 | Lost per 100 fast sets | Lag ms, page filter (raw) | Jitter at rest mm, page filter (raw) | Ship |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  `| 28 | baseline | 28.0 | 20.0 / 62.0 | 22% | ${baseline} | 202 / 640 | 36 / 120 | 1.5 (3 of 200) | 41 (41) | 1.20 (1.20) | shipped |`,
  `| 28 | search-every-10 | 28.0 | 19.0 / 40.0 | 9% | ${search[0]} | 180 / 330 | 33 / 90 | 1.0 (2 of 200) | 40 (40) | 1.21 (1.21) | ${search[1]} |`,
];

test('a TensorRT run that fell back to CUDA makes CUDA decide and the TensorRT line say no', () => {
  const fallback = 'TensorRT was requested but the hand models ran on CUDA; these figures are not TensorRT figures';
  assert.deepEqual(tensorrtState([{ engine: 'tensorrt', notes: [fallback] }, { engine: 'cuda', notes: ['hand models ran on CUDA'] }]), { ran: false, text: `no: ${fallback}` });
  const sweeps = { TensorRT: { rows: sweepRows(sweepTable('14 (12)', ['5 (3)', 'yes: drops fall from 14 to 5'])) }, CUDA: { rows: sweepRows(sweepTable('44 (42)', ['40 (38)', 'no: drops 40 of 44, lag 47 ms'])) } };
  const lines = tuneVerdicts({ turn: { table: TURN_TABLE }, fresh: { unavailable: 'x' }, sweeps, runs: [{ engine: 'tensorrt', notes: [fallback] }] });
  assert.match(lines[0], /^turnWait: keep \(leave it off\)\. Decided on CUDA\. CUDA \(not judged/);
  assert.match(lines[2], /^second-hand search interval: keep \(every 3rd pass\)\. Decided on CUDA\. CUDA: 28 fps: shipped drops 44 \(42\)/);
  assert.equal(lines.at(-1), `Hand models ran on TensorRT: no: ${fallback}`);
});

// XR2-1238: a TensorRT run that fell back to CUDA measured CUDA, so the replay took no reading of TensorRT and the run reads
// incomplete; a replay whose TensorRT runs ran on TensorRT, or that ran CUDA alone, is a reading. The notes are the ones
// bench:hands writes in a result file.
test('a replay whose TensorRT run fell back to CUDA is missing its TensorRT reading', () => {
  const fallback = 'TensorRT was requested but the hand models ran on CUDA; these figures are not TensorRT figures';
  const run = (engine, note) => ({ engine, result: { notes: ['eye size 960x1080 (the 3D display should be at its 4K mode)', note] } });
  assert.deepEqual(tensorrtGaps([run('tensorrt', fallback), run('cuda', 'hand models ran on CUDA')]), ['TensorRT fell back to CUDA.']);
  assert.deepEqual(tensorrtGaps([run('tensorrt', 'hand models ran on TensorRT'), run('cuda', 'hand models ran on CUDA')]), []);
  assert.deepEqual(tensorrtGaps([run('cuda', 'hand models ran on CUDA')]), []);
});

// The present check (XR2-415 part present-next-refresh). Its fixture is seconds 10 to 13 of the PC hand timeline of Dec 22 (Ascendis,
// Sync off, host built before the option): the frames that option off shows.
const sliceFile = path.join(folder, 'fixtures', 'pc-hand-timeline-sync-off-seconds-10-13.json');
const loadSlice = () => JSON.parse(fs.readFileSync(sliceFile, 'utf8'));

// XR2-1204: a hand timeline the panel made ready that then did not download is stored but not opened, which fails the run;
// one the panel never made ready is missing. The error is what the panel's route answers once it no longer holds the export.
test('the Hand timeline reading tells a ready export that did not download from one that was never made', () => {
  const id = '9f2c4b7e1a0d3c5f8e6b2a4d1c7e9f03', error = `GET /api/projects/launcher/hand-timeline/${id} answered 404: No completed hand timeline for this run`;
  assert.deepEqual(timelineReading({ id, phase: 'ready', error }, null), { label: 'Hand timeline', stored: true, opened: false, reason: error });
  assert.deepEqual(timelineReading({ id, phase: 'unavailable' }, null), { label: 'Hand timeline', stored: false, opened: false, reason: 'No hand timeline export (unavailable).' });
  assert.deepEqual(timelineReading({ id, phase: 'ready' }, loadSlice()), { label: 'Hand timeline', stored: true, opened: true });
});
// What the panel's status said during that capture: page 60 fps, tracking 23 fps.
const statusSamples = (pageFps, handsHz) => Array.from({ length: 13 }, (_, t) => ({ t, pageFps, handsHz, hands: 1 }));

test('the present check counts the display refreshes that showed a picture an earlier refresh already showed', () => {
  const trace = loadSlice();
  const syncs = trace.events.filter(e => e[0] === 5), presents = new Map(trace.events.filter(e => e[0] === 4).map(e => [e[1], e]));
  // Worked out from the fixture: 180 syncs one refresh apart (16.7 ms) over 3 s, 149 distinct page copies among them.
  assert.deepEqual(refreshRepeats(syncs, presents), { total: 180, repeated: 31, pictures: 149 });
  // A display that skipped two refreshes between two syncs repeated the earlier picture twice.
  const first40 = syncs.slice(0, 40), gapped = first40.map((e, i) => i < 20 ? e : { ...e, 5: e[5] + 2 * 16.667 });
  assert.equal(refreshRepeats(first40, presents).total, 40);
  assert.equal(refreshRepeats(gapped, presents).total, 42);
  assert.equal(refreshRepeats(gapped, presents).repeated, refreshRepeats(first40, presents).repeated + 2);
});

test('the present check reads the settled part of a hand timeline: present call, present to sync, draw to paint, sample to sync', () => {
  const a = analyseTimeline(settledTimeline(loadSlice()));
  assert.equal(a.refreshes.total, 180);
  // Option off blocks inside Present until the display takes the frame: a call of about a refresh (the Dec 22 reading was 15.9 ms).
  const sorted = [...a.presentCall].sort((x, y) => x - y);
  assert.ok(sorted[sorted.length >> 1] > 12 && sorted[sorted.length >> 1] < 20, `present call median ${sorted[sorted.length >> 1]}`);
});

test('the present check says better, worse, no gain or not tested from the two variants', () => {
  const base = analyseTimeline(settledTimeline(loadSlice()));
  const off = { analysis: base, phase: { name: 'off', samples: statusSamples(60, 23) }, optionSeen: false };
  // The option's run is not recorded yet: its chain is the option-off chain taken one refresh sooner, as the plan expects.
  const faster = { ...base, presentToSync: base.presentToSync.map(x => x - 16), presentCall: base.presentCall.map(x => x - 15), sampleToSyncFast: base.sampleToSyncFast.map(x => x - 16), sampleToSyncSlow: base.sampleToSyncSlow.map(x => x - 16) };
  const verdictOf = variants => presentResults(variants).find(line => line.startsWith('Verdict: '));
  assert.match(verdictOf({ off, on: { analysis: faster, phase: off.phase, optionSeen: true } }), /^Verdict: Better: sample to sync fell 16\.\d ms/);
  // Sample to sync falls enough but the picture still waits a refresh after the call: half the plan's bar, so no gain.
  assert.match(verdictOf({ off, on: { analysis: { ...faster, presentToSync: base.presentToSync }, phase: off.phase, optionSeen: true } }), /^Verdict: No gain: sample to sync changed by -16\.\d ms and present to sync is 3\d\.\d ms/);
  assert.match(verdictOf({ off, on: { analysis: base, phase: off.phase, optionSeen: true } }), /^Verdict: No gain: sample to sync changed by \+0\.0 ms and present to sync is 3\d\.\d ms with the option on; Better needs a fall of 15 ms or more and present to sync of 17 ms or less\./);
  assert.match(verdictOf({ off, on: { analysis: faster, phase: { name: 'on', samples: statusSamples(60, 17) }, optionSeen: true } }), /^Verdict: Worse: .*tracking fps fell 6\.0\./);
  assert.match(verdictOf({ off, on: { analysis: faster, phase: off.phase, optionSeen: false } }), /^Verdict: Not tested: the host did not present at the next refresh with the option on/);
  const table = presentResults({ off, on: { analysis: faster, phase: off.phase, optionSeen: true } }).join('\n');
  for (const label of ['present call (ms)', 'present to sync (ms)', 'draw to paint (ms)', 'sample to sync (ms)', 'presents with a picture queued ahead', 'page (fps)', 'tracking (fps)', 'refreshes that repeated a picture']) assert.ok(table.includes(label), label);
  assert.match(table, /refreshes that repeated a picture\s+31 of 180\s+31 of 180/);
  assert.doesNotMatch(table, /\bHz\b/);
});

// XR2-1238: a present run whose verdict is Not tested took no valid reading of the option, so the run reads incomplete with what
// made it so; a Better, Worse or No gain verdict is a reading. The variants are the verdict test's above.
test('the present check names each variant that is no reading of its option, and none for a comparison with a verdict', () => {
  const base = analyseTimeline(settledTimeline(loadSlice()));
  const phase = { name: 'off', samples: statusSamples(60, 23) };
  const off = { name: 'off', analysis: base, phase, optionSeen: false, sync: false }, on = { name: 'on', analysis: base, phase, optionSeen: true, sync: false };
  assert.deepEqual([presentGaps([off, on]), presentGaps([off]), presentGaps([on])], [[], [], []]);
  assert.deepEqual(presentGaps([off, { ...on, optionSeen: false }]), ['Option on: not presented at the next refresh.']);
  assert.deepEqual(presentGaps([{ ...off, optionSeen: true, sync: true }, on]), ['Option off: Sync render with tracking on.', 'Option off: presented at the next refresh.']);
  assert.deepEqual(presentGaps([off, { ...on, analysis: { ...base, sampleToSyncFast: [] } }]), ['No complete chain from sample to display.']);
});

// Intent (XR2-593): the present check reports the share of presents made while an earlier picture was still unshown.
// Presents start at 0, 8, 16, 24 ms. Present 2 starts while present 1 (shown at 16) is queued. Present 2 is replaced (no sync).
// Present 3 starts at 16, the moment present 1 shows, so nothing is queued. Present 4 starts while present 3 (shown at 33) waits.
test('queued ahead counts presents made before an earlier present was shown', () => {
  const p = (id, start) => [4, id, id, 1, 0, start, start + 0.2];
  const sync = (id, at) => [id, [5, id, 0, 0, 0, at, 0]];
  const presents = [p(1, 0), p(2, 8), p(3, 16), p(4, 24)];
  assert.deepEqual(queuedAhead(presents, new Map([sync(1, 16), sync(3, 33), sync(4, 50)])), { presents: 4, queued: 2, share: 50 });
  assert.deepEqual(queuedAhead([], new Map()), { presents: 0, queued: 0, share: null });
});

// Intent: the check runs by itself against a local panel. The stand-in panel answers the calls the check makes with the
// fixture timeline and writes the host's present line to the host.log the check reads, as the real host does for each option.
test('the present check starts the app with the option off, then on, and prints both with a verdict, unattended', async t => {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-present' });
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-local' });
  fs.mkdirSync(path.join(local, 'XRBuild', 'logs'), { recursive: true });
  const trace = loadSlice();
  const runs = [];
  let phase = 'idle', startedMs = null;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const url = new URL(req.url, 'http://127.0.0.1');
      const status = { stereo: true, eyeW: 2880, eyeH: 1620, pageFpsCap: 60, frameGovernor: false, pageFps: 60, handsHz: 23, hands: 1, handState: 'running' };
      if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
      if (url.pathname === '/api/run/state') return send(phase === 'idle' ? { phase, last: { projectId: 'launcher' } } : { phase, projectId: 'launcher', startedMs, capture: { epoch: 'e' }, status, handTimeline: { id: 'timeline', projectId: 'launcher', phase: 'ready' } });
      if (url.pathname === '/api/projects/launcher/portable-run') return send({ platform: 'desktop', receipt: 'receipt' });
      if (url.pathname === '/api/projects/launcher/run' && req.method === 'POST') {
        const request = JSON.parse(body);
        runs.push(request);
        phase = 'running';
        // The first start reports its hand tracking as running late, so the check restarts that run once with the same launch options.
        startedMs = Date.now() - (runs.length === 1 ? (HANDS_LATE_S + 5) * 1000 : 0);
        const line = request.presentNextRefresh ? '[host] present at the next display refresh: waitable swap chain' : '[host] present as before, --present-next-refresh=off: Present blocks until the display takes the frame';
        fs.writeFileSync(path.join(local, 'XRBuild', 'logs', 'host.log'), `    0.001 ${line}\n`);
        return send({});
      }
      if (url.pathname === '/api/run/stop') { phase = 'idle'; return send({}); }
      if (url.pathname === '/api/run') return send({ log: ['[panel] app-host.exe --frame-governor=off'] });
      if (url.pathname === '/api/projects/launcher/hand-timeline/timeline') return send(trace);
      send({ error: `no ${url.pathname}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const saved = { local: process.env.LOCALAPPDATA };
  process.env.LOCALAPPDATA = local;
  t.after(() => { if (saved.local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = saved.local; });
  const files = await runCheck({ ...optionsFor(['present', '--port', String(server.address().port), '--out', out]), holdSeconds: 2 });
  assert.deepEqual(runs.map(({ receipt, ...launch }) => launch), [
    { handTimeline: true, syncRender: false, presentNextRefresh: false },
    { handTimeline: true, syncRender: false, presentNextRefresh: false },
    { handTimeline: true, syncRender: false, presentNextRefresh: true },
  ]);
  assert.equal(files.length, 3);
  assert.deepEqual(files.slice(1).map(file => path.basename(file).replace(/^pc-check-present-\d{4}-\d{2}-\d{2}-\d{6}-/, '')), ['off-hand-timeline.json', 'on-hand-timeline.json']);
  const text = fs.readFileSync(files[0], 'utf8');
  assert.match(text, /Step 7 of 7: results/);
  assert.match(text, /present call \(ms\)\s+\d+\.\d\s+\d+\.\d/);
  assert.match(text, /refreshes that repeated a picture\s+31 of 180\s+31 of 180/);
  // Both runs show the same recording here, so the option gains nothing: the check must say so rather than claim a gain.
  assert.match(text, /Verdict: No gain: /);
  assert.match(text, /option off, present lines: .*\[host\] present as before/);
  assert.match(text, /option on, present lines: .*\[host\] present at the next display refresh/);
  assert.doesNotMatch(text, /\bHz\b/);
});

// Intent (XR2-968): a Debug Tests check takes a photo and, where the running app offers it, a Hands recording, and says what was stored and whether each opens again.
// Intent: each result also reaches report.json as a reading saying whether it was stored and opened again, so a take that
// does not open again reads as failed there (debug-test-outcome.test.ts); the log rounds the take's length and calls the
// read-back samples preview samples.
// The Recorder stand-in answers as the Recorder does: it keeps the take once saved, and only its phase says it records. The
// take's length is a Hands take's real one, 5.0633 s, and a take the Recorder cannot open answers as its closed Recorder does.
for (const hands of ['opened', 'unopened', 'not offered']) test(`the recordings check stores a photo and ${hands === 'not offered' ? 'says the app offers no Hands recording' : `a Hands recording that ${hands === 'opened' ? 'opens' : 'does not open'} again`}, and reports each`, async t => {
  const offered = hands !== 'not offered';
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-recordings' });
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-local' });
  fs.mkdirSync(path.join(local, 'XRBuild', 'logs'), { recursive: true });
  const calls = [];
  let phase = 'idle', recording = null;
  const photo = { id: 'photo-1', width: 1920, height: 1080, layout: 'single', platform: 'desktop' };
  const take = { id: 'take-1', duration: 5.0633, platform: 'desktop' };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const url = new URL(req.url, 'http://127.0.0.1');
      calls.push(`${req.method} ${url.pathname}`);
      const status = { stereo: false, eyeW: 1920, eyeH: 1080, pageFpsCap: 60, frameGovernor: false, pageFps: 60, handsHz: 23, hands: 1, handState: 'running' };
      if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
      if (url.pathname === '/api/run/state') return send(phase === 'idle' ? { phase, last: { projectId: 'launcher' } } : { phase, projectId: 'launcher', startedMs: Date.now(), capture: { epoch: 'e' }, status });
      if (url.pathname === '/api/projects/launcher/portable-run') return send({ platform: 'desktop', receipt: 'receipt' });
      if (url.pathname === '/api/projects/launcher/run' && req.method === 'POST') { phase = 'running'; return send({}); }
      if (url.pathname === '/api/run/stop') { phase = 'idle'; return send({}); }
      if (url.pathname === '/api/run') return send({ log: [] });
      if (url.pathname === '/api/screenshots/capture') return send(photo);
      if (url.pathname === '/api/screenshots/list') return send({ screenshots: [photo], capture: { available: true, platform: 'desktop', busy: false } });
      if (url.pathname === '/api/screenshots/image') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(Buffer.alloc(2048, 1)); }
      if (url.pathname.endsWith('hand-recorder/state')) return send({ entries: recording ? [take] : [], capture: { busy: !!recording?.active, phase: recording ? (recording.active ? 'recording' : 'saved') : 'idle', take: recording ? { id: take.id } : null, targets: [{ headerId: 'h', targetEpoch: 1, eligible: offered, reason: 'This app does not read hands' }] } });
      if (url.pathname.endsWith('/capture-start')) { recording = { active: true }; return send({}); }
      if (url.pathname.endsWith('/capture-stop')) { recording = { active: false }; return send({}); }
      if (url.pathname.endsWith('/skeleton')) return hands === 'opened' ? send({ id: take.id, durationMs: 5063, bones: [], frames: Array(48).fill({ t: 0, hands: [] }), poster: 0 }) : send({ error: 'Recorder is closed' }, 409);
      send({ error: `no ${url.pathname}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const saved = { local: process.env.LOCALAPPDATA };
  process.env.LOCALAPPDATA = local;
  t.after(() => { if (saved.local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = saved.local; });
  // The options Debug Tests passes: the console does not offer this test.
  const readings = [];
  const files = await executeCheck({ check: 'recordings', id: 'capture', part: 'capture', platform: 'desktop', app: 'launcher', port: server.address().port, out, render: null, tracking: null, step: null, seconds: null }, { ownedOnly: false, reading: value => readings.push(value) });
  const text = fs.readFileSync(files[0], 'utf8');
  assert.match(text.split('\n')[0], /^XR Build PC check: Recorder photo, Hands and video \(recordings\): takes a photo/);
  assert.match(text, /Photo: 1920x1080 single desktop; opened again, 2048 bytes\./);
  assert.deepEqual(readings[0], { label: 'Photo', stored: true, opened: true, bytes: 2048, width: 1920, height: 1080, layout: 'single', platform: 'desktop' });
  if (hands === 'opened') {
    assert.match(text, /Hands: stored 5\.1 s on desktop; opened again with 48 preview samples over 5\.1 s\./);
    assert.ok(calls.includes('POST /api/panel-extensions/bundled%3Ahand-recorder/capture-stop'));
    assert.deepEqual(readings[1], { label: 'Hands recording', stored: true, opened: true, seconds: 5.0633, platform: 'desktop', previewSamples: 48 });
  } else if (hands === 'unopened') {
    assert.match(text, /Hands: stored 5\.1 s, but it could not be opened again \(.*Recorder is closed\)\./);
    assert.deepEqual(readings[1], { label: 'Hands recording', stored: true, opened: false, seconds: 5.0633, platform: 'desktop', reason: 'POST /api/panel-extensions/bundled%3Ahand-recorder/skeleton answered 409: Recorder is closed' });
  } else {
    assert.match(text, /Hands: not offered by this app \(This app does not read hands\)\./);
    assert.ok(!calls.some(call => call.endsWith('/capture-start')));
    assert.deepEqual(readings[1], { label: 'Hands recording', stored: false, opened: false, skipped: true, reason: 'This app does not read hands' });
  }
  assert.equal(readings.length, 2);
});

// The ask: every file of a run lives in its one folder under the person's .xrbuild/diagnostics, and the paths the log prints
// say so. A Debug Tests log is shared as it is, so it names that folder from %USERPROFILE%, never by the user name, and a
// file outside the person's folder by its name alone.
test('a Debug Tests log names its files from the person\'s folder, never by the user name', () => {
  const home = path.join(path.parse(process.cwd()).root, 'Users', 'Field Tester'), name = 'pc-check-recordings-2026-12-31-191916.txt';
  const file = path.join(home, '.xrbuild', 'diagnostics', 'recordings', 'adbbee4a-e32c-4cdb-88ca-49cb6802cfbb', name);
  assert.equal(shownPath(file, true, home), path.join('%USERPROFILE%', '.xrbuild', 'diagnostics', 'recordings', 'adbbee4a-e32c-4cdb-88ca-49cb6802cfbb', name));
  assert.equal(shownPath(path.join(path.parse(home).root, 'Temp', name), true, home), name);
  assert.equal(shownPath(file, false, home), file);
});

// XR2-979 pc-capture (comparison design, captain's run XR2-983): the Video part records through the Recordings library, in every format the
// GPU offers, in 2D and then in 3D of one Station display, reads each clip back by byte range, and a 3D display's clip is its left eye alone; a display that cannot
// switch says so for that view instead of failing the check.
const VIDEO_TITLES = {
  refused: 'says why this PC records no format, and leaves the run incomplete',
  preunread: 'leaves a library that could not be read before the recording incomplete, and starts no recording',
  reads: 'records every offered format in 2D then 3D, reads each clip back at one eye size, and leaves a run that could not decode incomplete',
  unlisted: 'fails when a stopped clip is missing from a readable library',
  unread: 'leaves a library that went unread after a saving reply incomplete, not failed as a live recorder',
  phaseless: 'leaves a 200 reply with no recorder phase incomplete, never idle',
  broken: 'fails the saved report with its reason when a stored clip cannot be read back',
  lingering: 'names a recorder the library still reports recording at teardown as a fault',
  settling: 'does not fail a clip that is still saving at teardown once it settles',
  slow: 'ends its teardown read within the settlement budget and does not call an unread library a live recorder',
  unswitchable: 'leaves a display that cannot switch views incomplete',
  valid: 'keeps the eye unproven without a known reference, while its resize and app-end clips are complete and decoded',
  busy: 'leaves a library that answers 429 for every clip read incomplete, never failed',
  unreadbase: 'starts no resize or app-end recording when the library cannot be read before it',
  stoponly: 'fails a resize whose clip ended only when the cleanup Stop ended it',
  stoperror: 'fails a resize whose clip ended only by a Stop that then answered an error',
  earlyend: 'fails a resize whose clip had already ended before the display changed view',
  second429: 'leaves a second whole read that is busy incomplete, not failed',
  second404: 'fails a clip that is gone when it is read a second time',
  endearly: 'fails an app-end clip that had already finished before the app closed',
  racing: 'gives an app-end clip no save-on-close credit when one list shows it both recording and already saved',
  noclose: 'leaves the app-end save unobserved when the stop that should close the app fails after the clip was seen recording',
  drift: 'still checks the codec when the display changed its size, and leaves only the size comparisons incomplete',
};
const EYE_UNPROVEN = 'Video mpeg4 3D: no independently known left and right picture was recorded, so which eye the clip holds is not read.';
for (const mode of Object.keys(VIDEO_TITLES)) test(`the recordings Video part ${VIDEO_TITLES[mode]}`, async t => {
  const switchable = mode !== 'unswitchable';
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-video' });
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-local' });
  fs.mkdirSync(path.join(local, 'XRBuild', 'logs'), { recursive: true });
  const calls = [];
  let phase = 'idle', flat = false;
  const views = [], asked = [];
  // The real modes serve a clip made by the shipped FFmpeg.
  const real = ['valid', 'busy', 'unreadbase', 'stoponly', 'stoperror', 'earlyend', 'second429', 'second404', 'drift', 'endearly', 'racing', 'noclose'].includes(mode), W = real ? 320 : 1920, H = real ? 120 : 1080, ms = real ? 6000 : 6100;
  const bin = path.join(fileURLToPath(new URL('../../.cache/native-deps/ffmpeg/bin', import.meta.url)));
  if (real && !fs.existsSync(path.join(bin, 'ffmpeg.exe'))) return t.skip('the shipped FFmpeg is not in the cache');
  const scene = ['-f', 'lavfi', '-i', `color=c=0xff0000:s=${W}x${H}:r=30:d=6`];
  const mp4 = real ? (execFileSync(path.join(bin, 'ffmpeg.exe'), ['-v', 'error', ...scene, '-c:v', 'mpeg4', '-g', '30', '-pix_fmt', 'yuv420p', '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov', 'pipe:1'], { maxBuffer: 1 << 26 })) : null;
  const clips = { flat: { id: '20261231-100000-station-ab12', width: W, height: H, platform: 'station', durationMs: ms, state: 'complete' }, deep: { id: '20261231-100100-station-cd34', width: W, height: H, platform: 'station', durationMs: ms, state: 'complete' } };
  const clip = () => flat ? clips.flat : clips.deep, taken = [];
  // Each start is a clip of its own, as the panel's are; one still recording is listed only once it has ended.
  const wholeReads = {};
  let refusedStop = 0, recording = false, pending = null, starts = 0, saving = 0, hung = 0, appEnded = false, shownAfterEnd = false, afterEnd = 0;
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]);
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const url = new URL(req.url, 'http://127.0.0.1');
      calls.push(`${req.method} ${url.pathname}${url.search}`);
      const status = { stereo: !flat, eyeW: mode === 'drift' && recording ? W + 2 : W, eyeH: H, pageFpsCap: 60, frameGovernor: false, pageFps: recording ? 57 : 60, handsHz: 23, hands: 1, handState: 'running' };
      if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
      if (url.pathname === '/api/run/state') return send(phase === 'idle' ? { phase, last: { projectId: 'launcher' } } : { phase, projectId: 'launcher', startedMs: Date.now(), capture: { epoch: 'e' }, status });
      if (url.pathname === '/api/projects/launcher/portable-run') return send({ platform: 'desktop', receipt: 'receipt' });
      if (url.pathname === '/api/projects/launcher/run' && req.method === 'POST') { phase = 'running'; return send({}); }
      if (url.pathname === '/api/run/stop' && mode === 'noclose' && starts === 4 && !refusedStop++) return send({ error: 'stop refused' }, 500);
      if (url.pathname === '/api/run/stop') { phase = 'idle'; if (mode === 'settling') saving = 2; if (pending) { appEnded = true; taken.push(pending); pending = null; recording = false; } return send({}); }
      if (url.pathname === '/api/run') return send({ log: [] });
      if (url.pathname === '/api/run/view' && req.method === 'POST') { if (!switchable) return send({ error: 'its display has no switchable session' }, 409); flat = JSON.parse(body).flat === true; views.push(flat ? '2D' : '3D'); if (pending && !(starts === 3 && ['stoponly', 'stoperror'].includes(mode))) { if (mode !== 'unlisted') taken.push({ ...pending, state: 'partial', reason: "The app's size changed while recording." }); pending = null; recording = false; } return send({}); }
      if (url.pathname === '/api/screenshots/video-formats') return send(mode === 'refused' ? { formats: [], reason: 'Intel Quick Sync recording is not available in this release.' } : { formats: mode === 'drift' ? ['h264'] : real ? ['mpeg4'] : ['h264', 'hevc'] });
      if (url.pathname === '/api/host' && real) return send({ exe: path.join(bin, 'app-host.exe') });
      if (url.pathname === '/api/screenshots/list' && mode === 'preunread' && !starts) return send({ error: 'unreadable' }, 500);
      if (url.pathname === '/api/screenshots/list' && mode === 'unreadbase' && starts >= 2 && !pending && !calls.at(-2).includes('video-stop')) return send({ error: 'unreadable' }, 500);
      if (url.pathname === '/api/screenshots/video-start') { asked.push(JSON.parse(body || '{}').format); recording = true; pending = { ...clip(), id: `${clip().id.slice(0, -4)}${String(++starts).padStart(4, '0')}` }; return send({ id: pending.id }); }
      if (url.pathname === '/api/screenshots/video-stop') { recording = false; const stopped = pending; if (mode !== 'unlisted') taken.push(pending); pending = null; return mode === 'stoperror' && starts === 3 ? send({ error: 'closing the clip failed' }, 500) : send(stopped); }
      if (url.pathname === '/api/screenshots/list' && mode === 'slow' && appEnded) { if (shownAfterEnd) { hung ||= Date.now(); return; } shownAfterEnd = true; }
      if (url.pathname === '/api/screenshots/list' && mode === 'phaseless' && appEnded) return send({ screenshots: [], videos: taken, capture: { available: true, platform: 'desktop', busy: false } });
      if (url.pathname === '/api/screenshots/list' && mode === 'unread' && appEnded && ++afterEnd > 1) return afterEnd === 2 ? send({ screenshots: [], videos: taken, video: { phase: 'saving' }, capture: { available: true, platform: 'desktop', busy: false } }) : send({ error: 'unreadable' }, 500);
      if (url.pathname === '/api/screenshots/list' && mode === 'racing' && starts === 4 && pending && !appEnded) return send({ screenshots: [], videos: [...taken, { ...pending, state: 'complete' }], video: { id: pending.id, phase: 'recording' }, capture: { available: true, platform: 'desktop', busy: false } });
      if (url.pathname === '/api/screenshots/list' && (mode === 'earlyend' ? starts === 3 : mode === 'endearly' && starts === 4) && pending) { taken.push({ ...pending, state: 'complete' }); pending = null; recording = false; }
      if (url.pathname === '/api/screenshots/list') return send({ screenshots: [], videos: taken, video: { id: pending?.id ?? null, phase: pending || mode === 'lingering' ? 'recording' : saving-- > 0 ? 'saving' : 'idle' }, capture: { available: true, platform: 'desktop', busy: false } });
      if (url.pathname === '/api/screenshots/video' && mode === 'broken') return send({ error: 'gone' }, 404);
      if (url.pathname === '/api/screenshots/video' && mode === 'busy') return send({ error: 'busy' }, 429);
      if (url.pathname === '/api/screenshots/video' && !req.headers.range && ['second429', 'second404'].includes(mode) && (wholeReads[url.searchParams.get('id')] = (wholeReads[url.searchParams.get('id')] ?? 0) + 1) === 2) return send({ error: 'second read' }, mode === 'second429' ? 429 : 404);
      if (url.pathname === '/api/screenshots/video' && real) { const ranged = /^bytes=0-1023$/.test(req.headers.range ?? ''); res.writeHead(ranged ? 206 : 200, { 'content-type': 'video/mp4' }); return res.end(ranged ? mp4.subarray(0, 1024) : mp4); }
      if (url.pathname === '/api/screenshots/video') { res.writeHead(206, { 'content-type': 'video/mp4' }); return res.end(ftyp); }
      send({ error: `no ${url.pathname}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const saved = { local: process.env.LOCALAPPDATA, unattended: process.env.XRB_PC_CHECKS_UNATTENDED };
  process.env.LOCALAPPDATA = local;
  process.env.XRB_PC_CHECKS_UNATTENDED = '1';
  t.after(() => { for (const [name, value] of [['LOCALAPPDATA', saved.local], ['XRB_PC_CHECKS_UNATTENDED', saved.unattended]]) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } });
  let faults = null, missing = null;
  const files = await executeCheck({ check: 'recordings', id: 'video', part: 'video', platform: 'desktop', app: 'launcher', port: server.address().port, out, render: null, tracking: null, step: null, seconds: null }, { ownedOnly: false, measurements: outcome => { const all = [...outcome.faults, ...outcome.missing]; assert.ok(all.every(finding => finding.part === 'video'), 'a Video finding names its step, so All steps keeps Photo and Hands outcomes'); faults = outcome.faults.map(finding => finding.text); missing = outcome.missing.map(finding => finding.text); } });
  const text = fs.readFileSync(files[0], 'utf8');
  if (mode === 'broken') {
    assert.deepEqual(faults.slice(0, 2), ['Video H.264 2D: the stored clip could not be fetched.', 'Video H.264 3D: the stored clip could not be fetched.']);
    return;
  }
  if (mode === 'refused') { assert.deepEqual(faults, []); assert.deepEqual(missing, ['Video: this PC records no video format (Intel Quick Sync recording is not available in this release.).']); assert.ok(!calls.some(call => call.includes('video-start'))); return assert.match(text, /Video: not tested, this PC records no video format \(Intel Quick Sync/); }
  if (mode === 'preunread') { assert.deepEqual(faults, []); assert.ok(!calls.some(call => call.includes('video-start') || call.includes('video-stop')), 'an unread baseline starts and stops no recording'); assert.equal(missing.filter(line => /^Video (?:H\.264|HEVC) [23]D: .*could not be read before/.test(line)).length, 4, missing.join(' | ')); return assert.match(text, /Video H\.264 2D: not recorded, the library could not be read before it started/); }
  if (mode === 'valid') { assert.deepEqual(faults, []); assert.deepEqual(missing, [EYE_UNPROVEN], 'no known left and right picture leaves only the eye unproven; the resize and app-end clips are complete'); assert.match(text, /mpeg4 3D eye pixels: NOT PROVEN, no independently known left and right picture/); assert.match(text, /Video mpeg4 3D mode: listed as 320x120 \(a 3D run records one eye\)/); assert.doesNotMatch(text, /one picture at the display's size/); assert.match(text, /Video resize: the clip is partial.*size changed.*the recorder is idle/); assert.match(text, /Video resize decoded: \d+ pictures/); assert.match(text, /Video app end: the clip was saved as complete/); assert.doesNotMatch(text, /ended only when stopped/); return; }
  if (mode === 'stoponly' || mode === 'stoperror') { assert.deepEqual(faults, ['Video resize: the clip was still recording when the wait ended, so the display changing size did not end it.'], 'the cleanup Stop never decides the outcome'); assert.deepEqual(missing, [EYE_UNPROVEN]); if (mode === 'stoperror') assert.match(text, /stopping answered/); return; }
  if (mode === 'endearly' || mode === 'racing') { assert.deepEqual(faults, ['Video app end: the clip was already complete before the app closed, so closing did not save it.']); return assert.deepEqual(missing, [EYE_UNPROVEN]); }
  if (mode === 'earlyend') { assert.deepEqual(faults, ['Video resize: the clip was already complete before the display changed view, so the change did not end it.']); return assert.deepEqual(missing, [EYE_UNPROVEN]); }
  if (mode === 'second429') { assert.deepEqual(faults, []); return assert.deepEqual(missing, ['Video mpeg4 2D: the stored bytes could not be read again to compare.', EYE_UNPROVEN, 'Video mpeg4 3D: the stored bytes could not be read again to compare.']); }
  if (mode === 'second404') { assert.deepEqual(faults, ['Video mpeg4 2D: the stored clip disappeared while it was read back.', 'Video mpeg4 3D: the stored clip disappeared while it was read back.']); return assert.deepEqual(missing, [EYE_UNPROVEN]); }
  if (mode === 'drift') { assert.deepEqual(faults, ['Video H.264 2D: stored as mpeg4, not the h264 that was asked for.', 'Video H.264 3D: stored as mpeg4, not the h264 that was asked for.'], 'a wrong codec is still seen when the size was not held'); assert.match(text, /not compared with the display/); assert.match(text, /mode: listed as 320x120/); assert.ok(missing.some(line => /changed its mode or size/.test(line)), missing.join(' | ')); return; }
  if (mode === 'noclose') { assert.deepEqual(faults, ['Video teardown: the recorder is still recording.'], 'the clip the app never closed over is still recording, which is its own fault'); assert.ok(missing.includes('Video app end: the check did not close the app itself, so a save on close was not observed.'), missing.join(' | ')); return assert.match(text, /Video app end: not tested, the check did not close the app/); }
  if (mode === 'busy') { assert.deepEqual(faults, [], 'a busy library is no observed wrong clip'); assert.ok(missing.includes('Video mpeg4 2D: the stored clip could not be fetched.') && missing.includes('Video resize: the stored clip could not be fetched.') && missing.includes('Video app end: the stored clip could not be fetched.'), missing.join(' | ')); return; }
  if (mode === 'unreadbase') { assert.deepEqual(faults, []); assert.equal(asked.length, 2, 'no recording starts on an unread baseline'); assert.ok(missing.includes('Video resize: the library could not be read before the recording.') && missing.includes('Video app end: the library could not be read before the recording.'), missing.join(' | ')); return; }
  if (mode === 'unlisted') return assert.deepEqual(faults.slice(0, 2), ['Video H.264 2D: not listed in Recordings after it stopped.', 'Video H.264 3D: not listed in Recordings after it stopped.']);
  if (mode === 'lingering') return assert.deepEqual(faults, ['Video teardown: the recorder is still recording.']);
  if (mode === 'unread') { assert.deepEqual(faults, [], 'an unread final poll after a saving reply is no live recorder'); assert.equal(missing.at(-1), 'Video teardown: the library could not be read.'); return assert.match(text, /Video teardown: not checked, the library could not be read\./); }
  if (mode === 'phaseless') { assert.deepEqual(faults, [], 'a reply with no phase is no live recorder'); assert.match(text, /Video app end: the clip was saved as complete/, 'a finished row is read without a phase'); assert.equal(missing.at(-1), 'Video teardown: the library could not be read.'); return assert.match(text, /Video teardown: not checked, the library could not be read\./); }
  if (mode === 'slow') { assert.ok(hung, 'the teardown read reached the stand-in'); assert.ok(Date.now() - hung < 7000, `the teardown read outlasted its budget by ${Date.now() - hung} ms`); assert.deepEqual(faults, []); assert.equal(missing.at(-1), 'Video teardown: the library could not be read.'); return assert.match(text, /Video teardown: not checked, the library could not be read\./); }
  if (mode === 'settling') { assert.deepEqual(faults, []); return assert.match(text, /Video teardown: no recording is left running\./); }
  assert.deepEqual(faults, [], 'a clip whose decoding was not observed is not a failure');
  assert.ok(!calls.some(call => call.includes('hand-recorder')), 'the Video part leaves photos and Hands alone');
  if (!switchable) {
    assert.deepEqual(missing, ['Video 2D: the display cannot switch to 2D.', 'Video 3D: the display cannot switch to 3D.'], 'a view that cannot be reached leaves the run incomplete');
    assert.match(text, /Video 2D: not tested, this display cannot switch to 2D \(POST \/api\/run\/view answered 409: its display has no switchable session\)\./);
    assert.match(text, /Video 3D: not tested, this display cannot switch to 3D/);
    assert.ok(!calls.some(call => call.includes('video-start')), 'nothing is recorded in a view that was not reached');
    return;
  }
  assert.equal(missing.length, 6, 'no decoder was named: each of four clips, the resized clip and the app-end clip leaves the run incomplete');
  assert.ok(missing.every(line => /did not name the host program to decode with\.$/.test(line)));
  assert.deepEqual(views, ['2D', '3D', '2D', '3D', '2D'], 'each format is recorded in both views, and the last view change is the resize while recording');
  assert.deepEqual(asked.slice(0, 4), ['h264', 'h264', 'hevc', 'hevc'], 'each clip is started in the format being compared');
  assert.match(text, /Video formats: this PC records H\.264, HEVC\./);
  for (const format of ['H\\.264', 'HEVC']) {
    assert.match(text, new RegExp(`Video ${format} 2D: complete 6\\.1 s at 1920x1080 station\\.`));
    assert.match(text, new RegExp(`Video ${format} 3D: complete 6\\.1 s at 1920x1080 station\\.`));
    assert.match(text, new RegExp(`Video ${format} 3D mode: listed as 1920x1080 \\(a 3D run records one eye\\),`));
  }
  for (const view of ['H\\.264 2D', 'H\\.264 3D', 'HEVC 2D', 'HEVC 3D']) assert.match(text, new RegExp(`Video ${view} range: the first 1 KiB by byte range is the stored bytes\\.`));
  for (const view of ['H\\.264 2D', 'H\\.264 3D', 'HEVC 2D', 'HEVC 3D']) assert.match(text, new RegExp(`Video ${view} stored bytes: unchanged by reading\\.`));
  assert.ok(!calls.some(call => call.includes('video-eye')), 'a clip has no per-eye export to read');
  for (const view of ['H\\.264 2D', 'HEVC 3D']) assert.match(text, new RegExp(`Video ${view} page rate: 60\\.0 fps with recording off, 57\\.0 fps with it on \\(-3\\.0 fps\\)`));
  assert.match(text, /Video teardown: no recording is left running\./);
  assert.match(text, /Video resize: the clip is partial, 6\.1 s.*size changed.*the recorder is idle/);
  assert.match(text, /Video app end: the clip was saved as complete, 6\.1 s; no duplicate clip; the recorder is idle\./);
  assert.match(text, /Video H\.264 3D decoded: not read \(the panel did not name the host program\)\./, 'a header-only file is never read as decoded');
  assert.match(text, /Video H\.264 3D source: the app kept its mode and size while it was recorded\./);
});

// A display too slow to reach its views cannot stretch the test past its limit: once the limit has run out no clip is started and the Video part is reported as not run.
test('the recordings Video part starts no clip once its time limit has run out', async () => {
  const started = [];
  const api = async (port, method, url) => url.endsWith('/video-formats') ? { formats: ['h264', 'hevc'] } : url.endsWith('/video-start') ? (started.push(url), { id: 'late' }) : url.endsWith('/api/screenshots/list') ? { screenshots: [], videos: [], video: { id: null, phase: 'idle' } } : {};
  const outcome = await recordingsCheck({ label: 'App', port: 1, start: async () => {} }, { step: () => {}, api, sleep: async () => {}, move: '', wants: part => part === 'video', limitS: 0 });
  assert.deepEqual(started, []);
  assert.deepEqual(outcome.missing.map(finding => finding.text), ['Video: the 0 s limit from Play ran out before it ran.']);
});

// Work under way when the limit runs out is cut with it: every request ends by the limit and the teardown still reads the recorder, so a display that answers nothing cannot stretch the check.
test('the recordings Video part ends every request by the limit from Play when nothing answers', async () => {
  const playedAt = Date.now(), ends = [];
  const api = async (port, method, url, body, ms) => {
    ends.push(Date.now() + ms);
    if (url.endsWith('/video-formats')) return { formats: ['h264'] };
    await new Promise(resolve => setTimeout(resolve, ms));
    throw new Error('The operation was aborted due to timeout');
  };
  const outcome = await recordingsCheck({ label: 'App', port: 1, start: async () => {} }, { step: () => {}, api, sleep: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 20))), move: '', wants: part => part === 'video', limitS: 2, playedAt, waits: { ...WAIT_S, need: 0, teardown: 1 } });
  assert.ok(Math.max(...ends) <= playedAt + 2100 && Date.now() <= playedAt + 2600, 'no request outlasts the limit');
  assert.ok(outcome.missing.some(finding => /Video teardown: the library could not be read/.test(finding.text)), 'the teardown still reads the recorder');
});

// A Start that got no answer can still open its clip in the panel, which reads idle until it does. Only a clip of its own that ended, or an idle recorder through the whole window, settles it; an older clip is not its own, and one that cannot be stopped ends the owned app and the cases after it.
for (const [name, mode] of [['a stopped late Start leaves no live clip and no fault', 'stops'], ['a late Start that cannot be stopped is a fault and ends the app', 'stuck'], ['a Start that opens after idle reads is found by its own ended clip', 'late'], ['a Start that never opens beside an older clip is no clip of its own', 'never']]) test(`the recordings Video part: ${name}`, async () => {
  let phase = 'idle', reads = 0, started = 0, stopped = 0, appStops = 0;
  const api = async (port, method, url) => {
    if (url.endsWith('/video-formats')) return { formats: ['h264'] };
    if (url.endsWith('/video-start')) { started++; if (mode === 'stops' || mode === 'stuck') phase = 'recording'; throw new Error('The operation was aborted due to timeout'); }
    if (url.endsWith('/video-stop')) { stopped++; if (mode === 'stops') phase = 'idle'; return {}; }
    if (url.endsWith('/api/run/state')) return { status: { stereo: false, eyeW: 320, eyeH: 120 } };
    if (url.endsWith('/api/screenshots/list')) return { screenshots: [], videos: mode === 'never' ? [{ id: 'old' }] : mode === 'late' && started && reads++ > 3 ? [{ id: 'late' }] : [], video: { id: phase === 'idle' ? null : 'late', phase } };
    return {};
  };
  const outcome = await recordingsCheck({ label: 'App', port: 1, start: async () => {}, stopRun: async () => { appStops++; } }, { step: () => {}, api, sleep: async () => {}, move: '', wants: part => part === 'video', waits: { ...WAIT_S, lost: 1 } });
  const text = outcome.results.join('\n'), said = list => list.map(finding => finding.text).join('\n');
  assert.match(said(outcome.missing), /H\.264 2D: the recording did not start/, 'the Start stays unobserved');
  if (mode === 'stuck') {
    assert.ok(stopped > 0 && appStops > 0 && started === 1, 'the app is closed and no later case starts');
    assert.match(said(outcome.faults), /still recording after a Start that got no answer/);
    return assert.match(said(outcome.missing), /remaining Video cases were not run/);
  }
  assert.deepEqual(outcome.faults, []);
  assert.equal(appStops, 0);
  assert.match(text, mode === 'late' ? /its clip ended/ : /no clip was opened/);
  assert.equal(stopped > 0, mode === 'stops');
});

// A photo or Hands request that got no answer leaves that reading unobserved (incomplete); one the recorder refused is a failure. Video still runs after either.
for (const [name, status] of [['expired', undefined], ['refused', 500]]) test(`the recordings check: a Photo request that ${name} does not stop the Video part`, async () => {
  const asked = [];
  const api = async (port, method, url) => {
    asked.push(url);
    if (url.endsWith('/video-formats')) return { formats: [] };
    throw Object.assign(new Error('POST /api/screenshots/capture failed'), { status });
  };
  const outcome = await recordingsCheck({ label: 'App', port: 1, start: async () => {} }, { step: () => {}, api, sleep: async () => {}, move: '', wants: () => true });
  const said = list => list.filter(finding => finding.part === 'capture').map(finding => finding.text).join('\n');
  assert.ok(asked.some(url => url.endsWith('/video-formats')), 'Video still ran');
  assert.match(status ? said(outcome.faults) : said(outcome.missing), status ? /^Photo: /m : /^Photo: not observed/m);
  assert.equal(said(status ? outcome.missing : outcome.faults), '');
});

// The app run's requests end with the Play budget and none starts after it; only its owned close still runs, and a second Stop is never sent while one is under way.
test('an app run ends its requests with the Play budget and sends one Stop', async t => {
  const posts = [];
  const server = http.createServer((req, res) => { if (req.method === 'POST') posts.push(req.url); res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(req.url === '/api/run/state' ? { phase: 'idle' } : {})); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const run = new AppRun({ port: server.address().port, project: { id: 'launcher' }, label: 'App', workspace: null }, { say() {}, progress() {}, clearProgress() {} });
  run.by = Date.now() - 20_000;
  await assert.rejects(run.start({}), /limit from Play ran out/);
  assert.deepEqual(posts, [], 'no launch is sent after the budget');
  run.started = run.cleaning = true;
  await Promise.all([run.stopRun(), run.stopRun()]);
  assert.deepEqual(posts, ['/api/run/stop'], 'one Stop, not two');
  await run.close();
});

// The app exits and keeps its clip between the library read that saw it recording and the Stop the check sends: the run's own ownership recheck finds it idle, so no Stop is sent.
test('the recordings Video part credits no save on close when the app exited before its own Stop', async t => {
  let pending = null, seen = false, flat = false, id = 0;
  const taken = [], stops = [], clip = extra => ({ state: 'complete', durationMs: 6000, width: 320, height: 120, platform: 'station', ...extra });
  const api = async (port, method, url, body) => {
    if (url.endsWith('/video-formats')) return { formats: ['h264'] };
    if (url.endsWith('/api/run/view')) { flat = body.flat; if (pending && id === 3) { taken.push(clip({ id: pending.id, state: 'partial', reason: "The app's size changed." })); pending = null; } return {}; }
    if (url.endsWith('/api/run/state')) return { status: { stereo: !flat, eyeW: 320, eyeH: 120, pageFps: 60 } };
    if (url.endsWith('/video-start')) { pending = { id: `clip${++id}` }; return { id: pending.id }; }
    if (url.endsWith('/video-stop')) { taken.push(clip({ id: pending.id })); pending = null; return {}; }
    if (url.endsWith('/api/screenshots/list')) {
      seen ||= !!pending && id === 4;
      return { screenshots: [], videos: taken, video: { id: pending?.id ?? null, phase: pending ? 'recording' : 'idle' } };
    }
    return {};
  };
  // The real AppRun.stopRun, on a panel whose run state is already idle at the recheck: it answers false and POSTs nothing.
  // The app saves its clip and exits between the library read that saw it recording and this recheck, so the finished row exists when the check skips Stop.
  const posts = [], rechecks = [];
  const server = http.createServer((req, res) => {
    if (req.method === 'POST') posts.push(req.url);
    if (req.url === '/api/run/state' && pending && id === 4 && seen) { taken.push(clip({ id: pending.id })); pending = null; }
    if (req.url === '/api/run/state') rechecks.push('idle');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(req.url === '/api/run/state' ? { phase: 'idle' } : {}));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const real = new AppRun({ port: server.address().port, project: { id: 'launcher' }, label: 'App' }, { say() {}, record() {} });
  real.started = true; real.startedMs = 1;
  const run = { label: 'App', port: 1, start: async () => {}, stopRun: () => { stops.push('stop'); return asOwnedCheck(() => real.stopRun()); } };
  const outcome = await recordingsCheck(run, { step: () => {}, api, sleep: async () => {}, move: '', wants: part => part === 'video' });
  assert.equal(stops.length, 1, 'the check asked its own run to stop once');
  assert.deepEqual(posts, [], 'an app that had already exited is sent no owned Stop');
  assert.ok(rechecks.length >= 1, 'the real recheck read the run state, which was idle');
  assert.ok(outcome.results.some(line => /Video app end: not tested.*there was no run of its own to stop/.test(line) && !/stopping it failed/.test(line)), `the result says there was no owned run, not that stopping failed: ${outcome.results.join(' | ')}`);
  assert.ok(outcome.missing.some(finding => finding.text === 'Video app end: the check did not close the app itself, so a save on close was not observed.'), JSON.stringify(outcome.missing));
  assert.ok(!outcome.faults.some(finding => finding.text.includes('app end')) && !outcome.results.some(line => /app end: the clip was saved/.test(line)), 'a clip the app saved by itself is no save on close');
});

// The shake check (XR2-660 part pc-check-hand-shake). Its fixture is the PC's two Dec 25 check 10 hand timelines, trimmed to
// the tracker wrist of the hand seen most and each draw's sample and display time (packages/sdk/test/data/trim-timelines.mjs).
// XR2-660's lab scripts (bins.ts, ahead.ts) read the same timelines: the hand tracker's wrist jitter rose from 0.5 mm still to 3.7 mm
// above 0.8 m/s, and the pose a draw used was 22.9 ms old at its sample and 82.5 ms at its display target (15.1 and 65.2 ms
// with the next-refresh present). The expected numbers below were worked out by a separate script, not by the check engine.
const handTimelines = JSON.parse(fs.readFileSync(path.join(folder, '..', '..', 'packages', 'sdk', 'test', 'data', 'hand-timelines-2026-12-25.json'), 'utf8'));
const medianOf = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length / 2) - 1];
/** One trimmed run as a hand timeline: tracker wrists (18) with their admits (11), and each draw's sample (13) and drawn wrist (17), which sits on the tracker's own path at the display target. */
function shakeTimeline(run) {
  const { hand, poses, draws } = handTimelines[run];
  const events = [];
  for (const [seq, capture, admit, x, y, z] of poses) events.push([18, 1, seq, hand, 0, capture, 0, x, y, z], [11, 1, seq, 0, 0, admit, 0]);
  for (const [id, sample, display] of draws) {
    const i = Math.max(1, poses.findIndex(p => p[1] >= display)), [, t0, , ...a] = poses[i - 1], [, t1, , ...b] = poses[i], k = Math.min(1, Math.max(0, (display - t0) / (t1 - t0)));
    events.push([13, 1, id, 0, 0, sample, display], [17, 1, id, hand, 0, sample, display, ...a.map((v, j) => v + (b[j] - v) * k)]);
  }
  return { startQpcMs: -10000, endQpcMs: 50000, drops: Array(18).fill(0), pageTailUnknown: false, events };
}

test('the hand timeline summary gives the hand tracker\'s wrist jitter by speed, as the lab measured it on the PC\'s timelines', () => {
  const bins = run => analyseTimeline(shakeTimeline(run)).poseJitter.bins.map(b => [b.name, Number(b.rms.toFixed(2)), b.n]);
  assert.deepEqual(bins('off'), [['0-0.05', 0.51, 61], ['0.05-0.15', 0.85, 283], ['0.15-0.3', 1.56, 594], ['0.3-0.5', 2.44, 830], ['0.5-0.8', 3.29, 681], ['over 0.8', 3.64, 83]]);
  assert.deepEqual(bins('on'), [['0-0.05', 0.67, 25], ['0.05-0.15', 1.51, 167], ['0.15-0.3', 1.94, 595], ['0.3-0.5', 2.95, 1132], ['0.5-0.8', 3.43, 877], ['over 0.8', 3.85, 174]]);
  const line = timelineReport(analyseTimeline(shakeTimeline('off')), 'Ascendis').split('\n').at(-2);
  assert.equal(line, `${'wrist jitter by speed'.padEnd(26)} 0-0.05 m/s 0.51 (61) | 0.05-0.15 m/s 0.85 (283) | 0.15-0.3 m/s 1.56 (594) | 0.3-0.5 m/s 2.44 (830) | 0.5-0.8 m/s 3.29 (681) | over 0.8 m/s 3.64 (83) mm`);
});

test('a wrist\'s jitter is its distance from the quadratic through the 7 around it, with the speed of that quadratic', () => {
  // Seven poses 16 ms apart, a still hand, the middle one 7 mm off: a quadratic through 7 points follows a centre spike to 1/3, leaving 2/3 of 7 mm.
  const still = Array.from({ length: 7 }, (_, i) => ({ t: 16 * i, p: [0.1, 0.2, i === 3 ? 0.307 : 0.3] }));
  const [only] = wristResiduals(still);
  assert.ok(Math.abs(only.r - 0.007 * 2 / 3) < 1e-9, String(only.r));
  assert.ok(Math.abs(only.speed) < 1e-9, String(only.speed));
  // A hand sweeping at 0.4 m/s is on a straight line: no residual, and 0.4 m/s at the middle.
  const sweep = Array.from({ length: 7 }, (_, i) => ({ t: 16 * i, p: [0.4 * 0.016 * i, 0, 0] }));
  const [line] = wristResiduals(sweep);
  assert.ok(line.r < 1e-9 && Math.abs(line.speed - 0.4) < 1e-9, JSON.stringify(line));
  assert.deepEqual(wristResiduals(sweep.map((q, i) => i > 3 ? { ...q, t: q.t + 100 } : q)), [], 'a window spanning over 140 ms gives none');
});

test('the pose a draw used is the newest the page admitted before it sampled, and its age counts from its capture', () => {
  const ages = run => { const a = analyseTimeline(shakeTimeline(run)).poseAge; return { sample: medianOf(a.atSample), target: medianOf(a.atTarget), n: a.atSample.length }; };
  const off = ages('off'), on = ages('on');
  assert.ok(Math.abs(off.sample - 22.9) < 0.3 && Math.abs(off.target - 82.5) < 0.3, JSON.stringify(off));
  assert.ok(Math.abs(on.sample - 15.0) < 0.3 && Math.abs(on.target - 65.3) < 0.3, JSON.stringify(on));
  assert.equal(off.n, 2773);
});

// Intent: hands lost are counted as the page's Hand drops reading counts them: missing from results that kept coming and back within 400 ms is a drop.
test('a hand missing from tracker results for under 400 ms is a drop and one back only after that is a lost hand', () => {
  const { hand, poses } = handTimelines.off;
  const rows = poses.map(([seq, capture, , x, y, z]) => [18, 1, seq, hand, 0, capture, 0, x, y, z]);
  const results = poses.map(p => p[1]);
  assert.deepEqual(handLosses(rows, results), { results: poses.length, drops: 0, lost: 0 });
  const without = (list, from, to) => list.filter(r => r[5] < from || r[5] >= to);
  const dropped = without(rows, 10000, 10150);
  assert.deepEqual(handLosses(dropped, results), { results: poses.length, drops: 1, lost: 0 });
  assert.deepEqual(handLosses(without(dropped, 20000, 20700), results), { results: poses.length, drops: 1, lost: 1 });
  assert.equal(handLosses(dropped, []).drops, 0, 'with no tracker results nothing is known to be missing');
});

// XR2-1238: a shake variant whose run did not have the Sync render with tracking it names is no reading of it, so the run reads
// incomplete with what the host reported. The statuses carry the host's frameGovernor fields, as its status does.
test('the shake check names each variant whose run did not have its Sync render with tracking', () => {
  const [noLayer, syncOn] = SHAKE_VARIANTS;
  const planned = { frameGovernor: true, frameGovernorMinFps: 45, frameGovernorTargetHz: 60, frameGovernorStepFps: 10 };
  assert.deepEqual([shakeSyncGap(syncOn, planned), shakeSyncGap(noLayer, { frameGovernor: false })], [null, null]);
  assert.equal(shakeSyncGap(syncOn, { ...planned, frameGovernor: false }), 'Sync on: Sync render with tracking Off.');
  assert.equal(shakeSyncGap(syncOn, { ...planned, frameGovernorMinFps: 30 }), 'Sync on: Render 30, Tracking 60, Rate step 10.');
  assert.equal(shakeSyncGap(noLayer, { frameGovernor: true }), 'No layer: Sync render with tracking On.');
  assert.equal(shakeSyncGap(noLayer, {}), 'No layer: Sync render with tracking not reported.');
});

test('the shake results put every variant in a column with the jitter by speed, drawn jitter, lag, pose age, repeats, rates and lost hands', () => {
  const analysis = run => analyseTimeline(settledTimeline(shakeTimeline(run)));
  const phase = statusSamples(60, 23);
  const variants = SHAKE_VARIANTS.map((v, i) => ({ ...v, analysis: analysis(i === 1 ? 'on' : 'off'), phase: { name: v.column, samples: phase } }));
  const text = shakeResults(variants).join('\n');
  assert.match(text, /\n\s+no layer\s+Sync on\s+Smooth 0%\s+Smooth 50%\s+Smooth 100%\n/);
  assert.match(text, /\n  0-0\.05\s+0\.51 \(61\)\s+0\.67 \(25\)\s+0\.51 \(61\)\s+0\.51 \(61\)\s+0\.51 \(61\)\n/);
  assert.match(text, /\n  over 0\.8\s+3\.64 \(83\)\s+3\.85 \(174\)/);
  assert.match(text, /\nPose age at display target p50 \/ p95 \(ms\)\s+82\.\d \/ 10\d\.\d\s+65\.\d \/ 7\d\.\d\s+82\.\d/);
  assert.match(text, /\nDrawn wrist jitter moving, over 0\.3 m\/s\s+\d\.\d\d \(\d+\)\s/);
  assert.match(text, /\nHands lost: drops \/ lost\s+0 \/ 0\s+0 \/ 0/);
  assert.match(text, /\nPage \(fps\)\s+60\.0\s+60\.0/);
  assert.match(text, /\n {2}Smooth 0%: drawn jitter moving \+0\.00 mm, lag \+0\.0 mm, page \+0\.0 fps, tracking \+0\.0 fps/);
  assert.doesNotMatch(text, /\bHz\b/);
});

test('the shake check starts the app five times, sets Sync render and the layers for each run only, and prints every variant in one log, unattended', async t => {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-shake' });
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-local' });
  fs.mkdirSync(path.join(local, 'XRBuild', 'logs'), { recursive: true });
  const trace = shakeTimeline('off'), writes = [];
  // The saved layers: Constraints on. A run starts from them; the run-bound settings change only the run's own copy.
  const saved = [{ key: { owner: 'core', id: 'constraints' }, enabled: true, settings: null }];
  let phase = 'idle', layers = saved, governor = false, revision = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method !== 'GET') writes.push({ route: `${req.method} ${url.pathname}`, body: body ? JSON.parse(body) : null });
      const status = { stereo: true, eyeW: 2880, eyeH: 1620, pageFpsCap: 60, frameGovernor: governor, frameGovernorMinFps: governor ? 45 : 30, frameGovernorTargetHz: governor ? 60 : 30, frameGovernorStepFps: 10, pageFps: 60, handsHz: 23, hands: 1, handState: 'running' };
      if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
      if (url.pathname === '/api/run/state') return send(phase === 'idle' ? { phase, last: { projectId: 'launcher' } } : { phase, projectId: 'launcher', startedMs: Date.now(), capture: { epoch: 'e' }, status, handTimeline: { id: 'timeline', projectId: 'launcher', phase: 'ready' } });
      if (url.pathname === '/api/projects/launcher/portable-run') return send({ platform: 'desktop', receipt: 'receipt' });
      if (url.pathname === '/api/projects/launcher/run' && req.method === 'POST') { phase = 'running'; layers = saved; governor = JSON.parse(body).syncRender; return send({}); }
      if (url.pathname === '/api/run/stop') { phase = 'idle'; return send({}); }
      if (url.pathname === '/api/run/frame-governor') return send({});
      if (url.pathname === '/api/run') return send({ log: [] });
      if (url.pathname === '/api/hands/runtime') return send({ presetId: 'run:1' });
      if (url.pathname === '/api/hands/correction') {
        const plugins = [{ owner: 'core', id: 'experimental-refiner', available: true }, { owner: 'core', id: 'constraints', available: true }];
        if (req.method === 'PUT') {
          const asked = JSON.parse(body);
          if (asked.revision !== `r${revision}`) return send({ error: 'Running Hands changed; reload before applying' }, 409);
          layers = [...layers.filter(l => l.key.id !== asked.selected.id), { key: asked.selected, enabled: asked.enabled, settings: { version: 3, values: asked.values } }];
          revision++;
        }
        return send({ presetId: 'run:1', revision: `r${revision}`, registryRevision: 'g', plugins, choice: { version: 2, layers }, delivery: { phase: 'Ready', layers: layers.filter(l => l.enabled).map(l => l.key) } });
      }
      if (url.pathname === '/api/projects/launcher/hand-timeline/timeline') return send(trace);
      send({ error: `no ${url.pathname}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  setEnv(t, { LOCALAPPDATA: local });
  const files = await runCheck({ ...optionsFor(['shake', '--port', String(server.address().port), '--out', out]), holdSeconds: 2 });
  const asks = writes.filter(w => w.route === 'POST /api/projects/launcher/run').map(w => [w.body.handTimeline, w.body.syncRender]);
  assert.deepEqual(asks, [[true, false], [true, true], [true, false], [true, false], [true, false]]);
  assert.deepEqual(writes.filter(w => w.route === 'POST /api/run/frame-governor').map(w => w.body.tuning), [{ frameGovernorMinFps: 45, frameGovernorTargetHz: 60, frameGovernorStepFps: 10 }]);
  // Every layer write names the run's own settings; the saved ones are never written, and nothing else is.
  const layerWrites = writes.filter(w => w.route === 'PUT /api/hands/correction');
  assert.ok(layerWrites.every(w => w.body.presetId === 'run:1'));
  assert.deepEqual(layerWrites.map(w => [w.body.selected.id, w.body.enabled, w.body.values]), [
    ['constraints', false, {}], ['constraints', false, {}],
    ['constraints', false, {}], ['experimental-refiner', true, { prediction: 0 }],
    ['constraints', false, {}], ['experimental-refiner', true, { prediction: 50 }],
    ['constraints', false, {}], ['experimental-refiner', true, { prediction: 100 }],
  ]);
  assert.deepEqual([...new Set(writes.map(w => w.route))].sort(), ['POST /api/projects/launcher/run', 'POST /api/run/frame-governor', 'POST /api/run/stop', 'PUT /api/hands/correction']);
  assert.equal(files.length, 6);
  assert.deepEqual(files.slice(1).map(file => path.basename(file).replace(/^pc-check-shake-\d{4}-\d{2}-\d{2}-\d{6}-/, '')), SHAKE_VARIANTS.map(v => `${v.file}-hand-timeline.json`));
  const text = fs.readFileSync(files[0], 'utf8');
  assert.match(text, /Step 13 of 13: results/);
  assert.match(text, /no layer\s+Sync on\s+Smooth 0%\s+Smooth 50%\s+Smooth 100%/);
  assert.match(text, /Hand layers for this run: Smoothing alone, Prediction 50%/);
  assert.match(text, /Hand timeline \| Launcher, Smoothing, Prediction 100%, Sync render off, after 10 s/);
  assert.match(text, /wrist jitter by speed\s+0-0\.05 m\/s 0\.51 \(61\)/);
  assert.doesNotMatch(text, /\bHz\b/);
});

/**
 * A panel whose Ascendis has the Run platform `platform`. Like the real panel, it saves a platform only over the slot
 * revision it last gave and runs only a Desktop receipt. `onRunning(poll)` may change the slot at each state read
 * while the app runs, as the person choosing a platform in the panel would; `savesSlot` false answers 404 to a platform
 * save, as a panel without that route does. Returns the requests it took and its slot.
 */
async function standInPlatformPanel(t, { platform, handState = 'running', onRunning = () => {}, savesSlot = true }) {
  const requests = [], panel = { slot: { platform, revision: 'slot-1' } };
  let saves = 1, phase = 'idle', polls = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      if (req.method !== 'GET') requests.push({ route: `${req.method} ${req.url}`, body: body ? JSON.parse(body) : null });
      const status = { stereo: true, eyeW: 2880, eyeH: 1620, pageFpsCap: 60, frameGovernor: false, pageFps: 60, handsHz: 23, hands: 1, handState, handText: handState === 'failed' ? 'hand models could not be loaded' : TRACKING };
      if (req.url === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (req.url === '/api/projects') return send({ projects: [{ id: 'apps/ascendis', manifest: { name: 'Ascendis' } }] });
      if (req.url === '/api/run/state') {
        if (phase === 'running') onRunning(polls++);
        return send(phase === 'idle' ? { phase, last: { projectId: 'apps/ascendis' } } : { phase, projectId: 'apps/ascendis', startedMs: Date.now(), capture: { epoch: 'e' }, status });
      }
      if (req.url === '/api/projects/apps/ascendis/portable-run') return send({ platform: panel.slot.platform, slotRevision: panel.slot.revision, receipt: { platform: panel.slot.platform, revision: 'r'.repeat(64) } });
      if (req.url === '/api/projects/apps/ascendis/active-run-slot' && savesSlot) {
        if (req.method === 'GET') return send(panel.slot);
        const asked = JSON.parse(body);
        if (asked.revision !== panel.slot.revision) return send({ error: 'The app\'s Run platform changed; reload before saving' }, 409);
        panel.slot = { platform: asked.platform, revision: `slot-${++saves}` };
        return send(panel.slot);
      }
      if (req.url === '/api/projects/apps/ascendis/run' && req.method === 'POST') {
        if (JSON.parse(body).receipt?.platform !== 'desktop') return send({ error: 'Running on a headset is not supported yet. Build a package instead.' }, 409);
        phase = 'running';
        return send({});
      }
      if (req.url === '/api/run/stop') { phase = 'idle'; return send({}); }
      if (req.url === '/api/run') return send({ log: [] });
      send({ error: `no ${req.url}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-local' }), saved = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = local;
  t.after(() => { if (saved === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = saved; });
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-platform' });
  const check = () => runCheck({ ...optionsFor(['hands', '--app', 'Ascendis', '--port', String(server.address().port), '--out', out]), seconds: 2 });
  const log = () => fs.readFileSync(path.join(out, fs.readdirSync(out)[0]), 'utf8');
  return { panel, requests, check, log };
}
const writes = requests => requests.map(({ route, body }) => body?.platform ? `${route} ${body.platform} over ${body.revision}` : body?.receipt ? `${route} on ${body.receipt.platform}` : route);

// The ask: a check runs every setting it needs by itself and never asks the person to switch one. Check 10 stopped at once
// on an Ascendis whose Run platform was Headset, telling the person to set Desktop in the panel; it now runs it on Desktop
// and puts Headset back when it ends, whether it finished or stopped.
test('an app whose Run platform is Headset runs on Desktop, and the check puts Headset back when it finishes or stops', async t => {
  const finished = await standInPlatformPanel(t, { platform: 'headset' });
  await finished.check();
  assert.deepEqual(writes(finished.requests), [
    'PUT /api/projects/apps/ascendis/active-run-slot desktop over slot-1',
    'POST /api/projects/apps/ascendis/run on desktop',
    'POST /api/run/stop',
    'PUT /api/projects/apps/ascendis/active-run-slot headset over slot-2',
  ]);
  assert.equal(finished.panel.slot.platform, 'headset');
  assert.match(finished.log(), /Ascendis's Run platform is Headset\. The check runs it on Desktop and puts Headset back when it ends\./);
  assert.match(finished.log(), /Put Ascendis's Run platform back to Headset\./);

  const stopped = await standInPlatformPanel(t, { platform: 'headset', handState: 'failed' });
  await assert.rejects(stopped.check(), /^Error: Hand tracking failed: hand models could not be loaded\./);
  assert.equal(stopped.panel.slot.platform, 'headset');
  assert.match(stopped.log(), /Put Ascendis's Run platform back to Headset\./);
});

test('a Run platform chosen in the panel during the check stays as it was chosen', async t => {
  const { panel, requests, check, log } = await standInPlatformPanel(t, { platform: 'headset', onRunning: poll => { if (poll === 0) panel.slot = { platform: 'browser', revision: 'slot-person' }; } });
  await check();
  assert.equal(panel.slot.platform, 'browser');
  assert.deepEqual(writes(requests).filter(line => line.includes('active-run-slot')), [
    'PUT /api/projects/apps/ascendis/active-run-slot desktop over slot-1',
    'PUT /api/projects/apps/ascendis/active-run-slot headset over slot-2',
  ]);
  assert.match(log(), /Ascendis's Run platform was changed in the panel during the check, so the check left it at Browser\./);
});

test('a panel that does not switch the Run platform stops the check with its answer before anything runs', async t => {
  const { requests, check, log } = await standInPlatformPanel(t, { platform: 'headset', savesSlot: false });
  await assert.rejects(check(), /^Error: Ascendis's Run platform is Headset, and XR Build did not let the check switch it to Desktop \(PUT \/api\/projects\/apps\/ascendis\/active-run-slot answered 404: no \/api\/projects\/apps\/ascendis\/active-run-slot\)\. Set it to Desktop in the panel, then run this again\.$/);
  assert.equal(requests.some(({ route }) => route.endsWith('/run')), false);
  // The window ends with the reason, so it is the last thing the person reads before Enter opens Explorer.
  assert.match(log(), /The check stopped: Ascendis's Run platform is Headset, and XR Build did not let the check switch it to Desktop .*\nLocal file saved up to the stop:\n {2}.+pc-check-hands-\d{4}-\d{2}-\d{2}-\d{6}\.txt\n$/);
});

// The ask: bench:hands record needs the tracker's input-tracker-bench.exe, so a check that records stops before asking
// the person to record when the exe is missing, and says to rebuild the tracker.
test('the turn, tune and record checks stop before recording when the hand tracker has no bench exe', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { withoutBenchExe: true });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const stopped = `Stopped: The hand tracker has no input-tracker-bench.exe in ${path.dirname(benchExeIn(workspace))}, and bench:hands records the cameras with it. Use Update in the panel menu, then press Rebuild in the panel to rebuild the hand tracker, then run this again.`;
  const turn = await runUnattended(t, ['turn', '--port', String(port)]);
  assert.equal(turn.code, 1);
  assert.deepEqual(turn.names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.match(turn.log, /Step 2 of 7: checking that this PC has what the comparison needs/);
  assert.doesNotMatch(turn.log, /Step 3 of 7: closing any app|recording the cameras/);
  assert.match(turn.log, new RegExp(escape(stopped)));

  const tune = await runUnattended(t, ['tune', '--port', String(port)]);
  assert.equal(tune.code, 1);
  assert.deepEqual(tune.names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.match(tune.log, /Step 2 of 7: checking that this PC has what the comparisons need/);
  assert.doesNotMatch(tune.log, /Step 3 of 7: closing any app|recording the cameras/);
  assert.match(tune.log, new RegExp(escape(stopped)));

  const record = await runUnattended(t, ['record', '--port', String(port)]);
  assert.equal(record.code, 1);
  assert.deepEqual(record.names.filter(name => !name.endsWith('.txt')), [], 'no recording folder');
  assert.doesNotMatch(record.log, /recording the cameras|pnpm bench:hands record/);
  assert.match(record.log, new RegExp(escape(stopped)));
});

test('the turn check records with the bench exe that XRB_TRACKER_BENCH_EXE names', windowsOnly, async t => {
  const workspace = await standInWorkspace(t, { withoutBenchExe: true });
  const benchExe = path.join(await temporaryDirectory(t, { prefix: 'pc-checks-bench' }), 'input-tracker-bench.exe');
  fs.writeFileSync(benchExe, '');
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const { code, names, log } = await runUnattended(t, ['turn', '--port', String(port), '--seconds', '10'], { benchExe });
  assert.equal(code, 0, log);
  assert.match(log, new RegExp(`Camera recorder: ${escape(benchExe)}`));
  assert.equal(names.filter(name => name.endsWith('-recording')).length, 1);
  assert.match(log, /Finished\. Saved locally:/);
});

// The ask for the scene check: run the app at Scene detail High, Medium and Low for 40 s each while a hand moves, and
// write one log with the page and hand rates, hand delay and GPU load of each level and how much each level sped up
// hands. The readings are typed by hand; the typeperf header and rows are the shape Windows prints on the PC.
const scenePhase = (name, pageFps, handsHz, frameMs) => ({
  name,
  samples: Array.from({ length: 40 }, (_, t) => ({ t, pageFps: t < 10 ? 20 : pageFps, frameMs: t < 10 ? 50 : frameMs, handsHz: t < 10 ? 10 : handsHz, hands: 1, handState: 'tracking', eyeW: 1494, eyeH: 1681 })),
});
const sceneDelay = (fast, slow) => ({ captureToSyncFast: fast, captureToSyncSlow: slow });

test('the scene results give each level its rates, hand delay and GPU load, and how much Medium and Low sped hands up against High', () => {
  assert.deepEqual(sceneResults([
    { name: 'High', phase: scenePhase('High', 45, 40, 22.2), gpu: [90, 95, 100], gpuAvailable: true, delay: sceneDelay([100, 110, 120], [120, 130, 140]) },
    { name: 'Medium', phase: scenePhase('Medium', 50, 46, 20), gpu: [70, 72, 74], gpuAvailable: true, delay: sceneDelay([90, 95, 100], [110, 115, 120]) },
    { name: 'Low', phase: scenePhase('Low', 60, 52, 16.7), gpu: [], gpuAvailable: false, delay: null },
  ]), [
    "Status samples after 10 s settling (median, lowest); hand delay from the last 30 s of each level's hand timeline:",
    'High      page 45.0 fps (lowest 45.0) | hands 40.0 fps (lowest 40.0) | a hand seen in 40 of 40 s | hand delay camera to display p50 110.0 ms fast, 130.0 ms slow (p95 120.0 and 140.0) | GPU load 95.0% median, 100.0% highest | page frame time 22.2 ms',
    'Medium    page 50.0 fps (lowest 50.0) | hands 46.0 fps (lowest 46.0) | a hand seen in 40 of 40 s | hand delay camera to display p50 95.0 ms fast, 115.0 ms slow (p95 100.0 and 120.0) | GPU load 72.0% median, 74.0% highest | page frame time 20.0 ms',
    'Low       page 60.0 fps (lowest 60.0) | hands 52.0 fps (lowest 52.0) | a hand seen in 40 of 40 s | hand delay camera to display: no hand timeline | GPU load: not available on this PC | page frame time 16.7 ms',
    "Page frame time is the page's median time per frame; the page does not report its GPU time per frame separately.",
    '',
    'Verdict, how much each level sped up hands against High (medians):',
    'Medium: hands sped up, +6.0 fps (+15%, 40.0 to 46.0 fps); page +5.0 fps, hand delay -15.0 ms.',
    'Low: hands sped up, +12.0 fps (+30%, 40.0 to 52.0 fps); page +15.0 fps.',
  ]);
});

test('the scene verdict says when a level did not speed hands up, and gives none when no hand was tracked at High', () => {
  const level = (name, hands) => ({ name, phase: scenePhase(name, 60, hands, 16.7), gpu: [], gpuAvailable: false, delay: null });
  const verdict = levels => sceneResults(levels).slice(-2);
  assert.deepEqual(verdict([level('High', 40), level('Medium', 40.2), level('Low', 36)]), [
    'Medium: hands did not speed up, +0.2 fps (+1%, 40.0 to 40.2 fps); page +0.0 fps.',
    'Low: hands slowed down, -4.0 fps (-10%, 40.0 to 36.0 fps); page +0.0 fps.',
  ]);
  assert.deepEqual(verdict([level('High', 0), level('Medium', 40), level('Low', 40)]), [
    'Verdict, how much each level sped up hands against High (medians):',
    'No verdict: the hand tracker reported no rate at High. Keep a hand moving in front of the cameras and run this again.',
  ]);
});

const sceneProject = choices => ({ id: 'apps/ascendis', manifest: { name: 'Ascendis', appSettings: [{ id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'wide', label: 'Wide' }], default: 'wide' }, ...(choices ? [{ id: 'sceneDetail', label: 'Scene detail', type: 'enum', choices, default: 'high' }] : [])] } });

test('the scene check names the app setting it needs when the app has none, or lacks a level', () => {
  assert.deepEqual(sceneLevels(sceneProject([{ id: 'high', label: 'High' }, { id: 'medium', label: 'Medium' }, { id: 'low', label: 'Low' }]), 'Ascendis'),
    [{ name: 'High', id: 'high' }, { name: 'Medium', id: 'medium' }, { name: 'Low', id: 'low' }]);
  assert.throws(() => sceneLevels(sceneProject(null), 'Launcher'),
    /^Error: Launcher has no Scene detail App setting \(sceneDetail\), so there is nothing to compare\. Run this check with an app that has one, such as Ascendis: add --app Ascendis\.$/);
  assert.throws(() => sceneLevels(sceneProject([{ id: 'high', label: 'High' }, { id: 'low', label: 'Low' }]), 'Ascendis'),
    /Ascendis's Scene detail setting has no Medium choice \(it has High, Low\)/);
});

test('the hand delay of a level reads only the last seconds of its hand timeline', () => {
  const event = at => [4, 0, 0, 0, 0, at, at + 1];
  const trace = { startQpcMs: 1000, endQpcMs: 61000, events: [event(2000), event(30999), event(31000), event(60000)] };
  const trimmed = trimTimeline(trace, 30);
  assert.equal(trimmed.startQpcMs, 31000);
  assert.deepEqual(trimmed.events.map(e => e[5]), [31000, 60000]);
  assert.equal(trimTimeline({ ...trace, endQpcMs: 11000 }, 30).events.length, 4);
});

test('the busiest GPU engine sums each engine over processes and takes the highest', () => {
  const luid = '0x00000000_0x00017C06';
  const names = [`pid_11628_luid_${luid}_phys_0_eng_0_engtype_3D`, `pid_4412_luid_${luid}_phys_0_eng_0_engtype_3D`, `pid_4412_luid_${luid}_phys_0_eng_3_engtype_Copy`, 'pid_900_luid_0x00000000_0x0001A2B3_phys_0_eng_0_engtype_3D'];
  const header = ['(PDH-CSV 4.0)', ...names.map(name => `\\\\KV-LP-049\\GPU Engine(${name})\\Utilization Percentage`)].map(cell => `"${cell}"`).join(',');
  const row = values => ['12/23/2026 12:04:58.995', ...values].map(cell => `"${cell}"`).join(',');
  assert.equal(busiestGpuEngine(header, row(['30.000000', '25.500000', '40.000000', '12.000000'])), 55.5);
  assert.equal(busiestGpuEngine(header, row(['0.000000', '0.000000', '0.000000', '0.000000'])), 0);
  assert.equal(busiestGpuEngine('"(PDH-CSV 4.0)","\\\\KV-LP-049\\Processor(_Total)\\% Processor Time"', row(['3.0'])), null);
});

// A panel that lists one app without Scene detail: the check must end before it starts or switches anything.
test('the scene check ends with a clear message, and starts nothing, for an app without a Scene detail App setting', async t => {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const body = {
      '/api/ping': { app: 'ds-control-panel', workspace: 'C:/xrb' },
      '/api/projects': { projects: [{ id: 'apps/launcher', manifest: { name: 'Launcher', appSettings: [] } }] },
      '/api/run/state': { phase: 'idle' },
    }[req.url];
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body ?? { error: 'not found' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const run = await runUnattended(t, ['scene', '--app', 'Launcher', '--port', String(server.address().port)]);
  assert.equal(run.code, 1);
  assert.match(run.log, /Stopped: Launcher has no Scene detail App setting \(sceneDetail\), so there is nothing to compare\. Run this check with an app that has one, such as Ascendis: add --app Ascendis\./);
  assert.deepEqual(requests.filter(line => !/^GET \/api\/(ping|projects|run\/state)$/.test(line)), []);
});

// The ask: hands did not track when the delay check started an app, yet did when the same app ran from the panel. A
// check must record only once the app's hand tracking runs, wait while the tracker prepares, and stop with the tracker's
// own words when it cannot track. Statuses are the panel's run status as a PC reported it (the calibration path is
// neutral), and the preparing line is the hand tracker's own wording.
const PREPARING = 'Preparing hand tracking (first start on this graphics card takes 1.5 to 4 minutes, 65 s so far; stopping restarts the build) - pipeline config';
const TRACKING = 'tracking with 2 camera(s), calibration C:\\ProgramData\\tracker\\calib_param_v1.json';
const runStatus = (handState, handText, handsHz = 0) => ({ uptimeS: 1, session: true, stereo: true, pageFps: null, frameMs: null, latencyMs: null, eyeW: null, eyeH: null, pageAgeMs: null, handsHz, handState, hands: 0, clients: 2, frameGovernor: false, pageFpsCap: 60, frameGovernorMinFps: 45, frameGovernorTargetHz: 60, frameGovernorStepFps: 10, debugShortcut: 'Ctrl+KeyD', ...(handText ? { handText } : {}) });

test('a check records once hand tracking runs, waits while it starts or a camera is missing, and stops when it cannot track', () => {
  assert.deepEqual(handReadiness(runStatus('running', TRACKING, 58)), { kind: 'ready', text: TRACKING });
  assert.deepEqual(handReadiness(runStatus('starting', PREPARING)), { kind: 'wait', text: PREPARING });
  assert.equal(handReadiness(runStatus('device-missing', 'calibrated camera(s) missing: 123456789012 - 1 of 2 calibrated camera(s) present, 2 needed (minCameras). Waiting for it.')).kind, 'wait');
  assert.equal(handReadiness(runStatus('off')).kind, 'ready');
  // A panel from before the tracker's status text, and one from before hand states.
  assert.deepEqual(handReadiness(runStatus('starting')), { kind: 'wait', text: 'starting' });
  assert.equal(handReadiness({ pageFps: 60, handsHz: 0 }).kind, 'ready');
  const failed = handReadiness(runStatus('failed', 'hand models could not be loaded'));
  assert.equal(failed.kind, 'stop');
  assert.match(failed.text, /^Hand tracking failed: hand models could not be loaded\. /);
  assert.match(handReadiness(runStatus('needs-setup', 'no calibration found')).text, /^Hand tracking needs setup: no calibration found\. /);
});

/**
 * A panel running one app: Run starts it at once, Stop ends it. `statuses(run, poll)` gives the status of the run-th
 * start at its poll-th state read after starting, and `lateS` how many seconds before that start the panel says it began.
 */
async function standInRun(t, { statuses, lateS = () => 0 }) {
  const requests = [];
  let runs = 0, polls = 0, phase = 'idle', startedMs = null;
  const server = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    let body;
    if (req.url === '/api/run/state') body = phase === 'idle' ? { phase } : { phase, projectId: 'apps/ascendis', startedMs, capture: { epoch: `run-${runs}` }, status: statuses(runs, polls++) };
    else if (req.url === '/api/run/stop') { phase = 'idle'; body = {}; }
    else if (req.url === '/api/projects/apps/ascendis/portable-run') body = { platform: 'desktop', receipt: { revision: 'r1' } };
    else if (req.url === '/api/projects/apps/ascendis/run') { runs++; polls = 0; phase = 'running'; startedMs = Date.now() - lateS(runs) * 1000; body = {}; }
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body ?? { error: 'not found' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const file = path.join(await temporaryDirectory(t, { prefix: 'pc-checks-run' }), 'pc-check-delay.txt');
  const run = new AppRun({ port: server.address().port, project: { id: 'apps/ascendis' }, label: 'Ascendis', workspace: 'C:/xrb' }, new RunLog(file));
  return { run, requests, log: () => fs.readFileSync(file, 'utf8') };
}

// Intent (saved plan, part 1): the panel keeps each app's host log in its workspace, so the check reads the log of the
// app it ran there, never another app's.
test('the check reads the host log of the app it ran from the panel\'s workspace', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'pc-checks-workspace-logs' });
  const logs = id => path.join(workspace, 'logs', 'apps', id);
  fs.mkdirSync(logs('apps-ascendis'), { recursive: true });
  fs.mkdirSync(logs('launcher'), { recursive: true });
  fs.writeFileSync(path.join(logs('apps-ascendis'), 'host.log'), '    0.001 [host] ascendis line\n');
  fs.writeFileSync(path.join(logs('launcher'), 'host.log'), '    0.001 [host] launcher line\n');
  assert.deepEqual(await readHostLog(workspace, 'apps/ascendis'), ['    0.001 [host] ascendis line']);
  assert.deepEqual(await readHostLog(workspace, 'launcher'), ['    0.001 [host] launcher line']);
});

test('a started app is held only once its hand tracking runs, and the log says what the tracker said meanwhile', async t => {
  const preparing = poll => PREPARING.replace('65 s', `${65 + poll} s`);
  const { run, log } = await standInRun(t, { statuses: (_, poll) => poll < 4 ? runStatus('starting', preparing(poll)) : runStatus('running', TRACKING, 45) });
  await run.start({ handTimeline: true });
  assert.equal(log().split('\n').filter(line => line.includes('Waiting for hand tracking: Preparing hand tracking')).length, 1);
  assert.match(log(), new RegExp(`Hand tracking runs after \\d+ s: ${escape(TRACKING)}\\n`));
});

test('a check stops with the tracker\'s words when hand tracking fails while the app starts', async t => {
  const { run } = await standInRun(t, { statuses: (_, poll) => poll < 2 ? runStatus('starting', PREPARING) : runStatus('failed', 'hand models could not be loaded') });
  await assert.rejects(run.start({ handTimeline: true }), /^Error: Hand tracking failed: hand models could not be loaded\. The check needs a tracked hand/);
});

test('a hand timeline run whose tracking ran late restarts once, and a run without the timeline does not', { timeout: 20000 }, async t => {
  const late = await standInRun(t, { statuses: () => runStatus('running', TRACKING, 60), lateS: () => HANDS_LATE_S + 5 });
  await late.run.start({ handTimeline: true });
  assert.deepEqual(late.requests.filter(line => line.startsWith('POST')), ['POST /api/projects/apps/ascendis/run', 'POST /api/run/stop', 'POST /api/projects/apps/ascendis/run']);
  assert.match(late.log(), new RegExp(`Restarting Ascendis once: its hand tracking ran ${HANDS_LATE_S + 5} s after it started`));
  const plain = await standInRun(t, { statuses: () => runStatus('running', TRACKING, 60), lateS: () => HANDS_LATE_S + 5 });
  await plain.run.start({ handTimeline: false });
  assert.deepEqual(plain.requests.filter(line => line.startsWith('POST')), ['POST /api/projects/apps/ascendis/run']);
});

test('the per-second table names the tracker\'s status while hand tracking does not run', async t => {
  const MISSING = 'calibrated camera(s) missing: 123456789012 - 1 of 2 calibrated camera(s) present, 2 needed (minCameras). Waiting for it.';
  const { run } = await standInRun(t, { statuses: (_, poll) => poll < 3 ? runStatus('running', TRACKING, 60) : runStatus('device-missing', MISSING) });
  await run.start({ handTimeline: false });
  const rows = sampleTable(await run.hold('Hands', 2)).slice(1);
  assert.match(rows[0], /\| running$/);
  assert.match(rows.at(-1), new RegExp(`\\| device-missing: ${escape(MISSING)}$`));
});

// The PC checks measure how evenly the drawn wrist steps on the PC, as the replay in packages/sdk/test/hand-steps.test.ts
// does offline. A hand sweeps right at 0.75 m/s, 5 cm above and 30 cm in front of the panel centre: the tracker sees it
// every 16 ms, 12 mm further each time, and the page draws it every 16 ms aimed halfway between two poses.
const POSE = (i, um = 12000) => [18, 1, 100 + i, 3, 0, 1000 + 16 * i, 0, um * i, 50000, 300000];
const DRAWN = (j, x, coasting = 0) => [17, 1, 200 + j, 3, coasting, 1000 + 16 * j, 1072 + 16 * j, x, 50000, 300000];
/** Where the hand truly is at draw j's target, 4.5 poses in. */
const TRUE_X = j => 54000 + 12000 * j;
const POSES = Array.from({ length: 30 }, (_, i) => POSE(i));
/** Draw 10 repeats draw 9 and draw 11 catches up: one stall and one double step among 20 steps. */
const STALLED = Array.from({ length: 21 }, (_, j) => DRAWN(j, j === 10 ? TRUE_X(9) : TRUE_X(j)));
const timeline = (events, drops = 18) => ({ startQpcMs: 1000, endQpcMs: 1500, drops: Array(drops).fill(0), pageTailUnknown: false, events });

test('a stalled draw and its catch-up are the drawn wrist\'s only uneven steps', () => {
  const steps = wristSteps(STALLED, POSES);
  assert.equal(steps.draws, 20);
  assert.equal(steps.uneven, 2 / 20);
  // The stall and the catch-up each miss the hand's own 12 mm step by 12 mm; only the stalled draw trails, by 12 mm.
  assert.ok(Math.abs(steps.errorMm - Math.sqrt((12 ** 2 + 12 ** 2) / 20)) < 1e-6, String(steps.errorMm));
  assert.ok(Math.abs(steps.lagMm - 12 / 20) < 1e-6, String(steps.lagMm));
  const even = wristSteps(STALLED.map((d, j) => DRAWN(j, TRUE_X(j))), POSES);
  assert.deepEqual([even.draws, even.uneven], [20, 0]);
});

test('a coasting draw, a slow hand and another hand\'s poses give no step', () => {
  const coasting = wristSteps(STALLED.map((d, j) => j === 15 ? DRAWN(j, TRUE_X(j), 1) : d), POSES);
  assert.equal(coasting.draws, 18, 'the steps into and out of the coasting draw are not counted');
  // 3 mm a pose is 0.19 m/s.
  const slow = wristSteps(Array.from({ length: 21 }, (_, j) => DRAWN(j, 13500 + 3000 * j)), Array.from({ length: 30 }, (_, i) => POSE(i, 3000)));
  assert.equal(slow.draws, 0);
  assert.equal(wristSteps(STALLED, POSES.map(p => [...p.slice(0, 3), 4, ...p.slice(4)])).draws, 0, 'hand 4\'s poses are not hand 3\'s path');
});

test('the hand timeline summary gives the wrist steps, or why it has none', () => {
  const report = events => timelineReport(analyseTimeline(timeline(events)), 'Ascendis').split('\n');
  assert.equal(report([...POSES, ...STALLED]).at(-1), `${'wrist steps'.padEnd(26)} uneven 10%  step error 3.79 mm  lag 0.6 mm  n 20`);
  assert.match(report([...POSES, ...STALLED])[2], /drawnWrists 21 poseWrists 30/);
  assert.equal(report([]).at(-1), `${'wrist steps'.padEnd(26)} no drawn wrist: no hand was drawn, or the app was built before wrist records.`);
  assert.equal(timelineReport(analyseTimeline(timeline([], 16)), 'Ascendis').split('\n').at(-1),
    `${'wrist steps'.padEnd(26)} not recorded: this host records no wrist. Use Update, then Rebuild in the panel, and run the check again.`);
  const slow = [...Array.from({ length: 30 }, (_, i) => POSE(i, 3000)), ...Array.from({ length: 21 }, (_, j) => DRAWN(j, 13500 + 3000 * j))];
  assert.equal(report(slow).at(-1), `${'wrist steps'.padEnd(26)} none with the hand moving faster than 0.3 m/s, of 21 drawn wrists`);
});

// The ask for the cameraview check: run the hands check with the camera view off, then on, in one log, with tracking fps
// and each camera's frames a second, so the log says whether tracking fps with the view on stays within 5% of off and
// each camera gives about 60 frames a second in both. Status readings are typed by hand; host.log lines are in the form
// the host writes them (native/host/src/main.cpp).
const viewPhase = (name, handsHz) => ({
  name,
  samples: Array.from({ length: 60 }, (_, t) => ({ t, pageFps: t < 10 ? 30 : 60, handsHz: t < 10 ? handsHz / 2 : handsHz, hands: handsHz > 0 ? 1 : 0, handState: 'running' })),
});
const viewCameras = (...fps) => fps.map((rate, camera) => ({ input: 0, camera, fps: rate }));
const VIEW_HEADER = "Status samples after 10 s settling (median, lowest); camera frames a second from the last 30 s of each run's hand timeline:";
const VIEW_VERDICT = 'Verdict, does tracking fps hold with the camera view on, and do the cameras give about 60 frames a second:';

test('the cameraview results give both runs their tracking fps and camera frames a second, and say when tracking holds', () => {
  assert.deepEqual(cameraViewResults([
    { name: 'View off', on: false, phase: viewPhase('View off', 58), cameras: viewCameras(59.9, 60.1), cameraDrops: 0, hostLines: [] },
    { name: 'View on', on: true, phase: viewPhase('View on', 57.5), cameras: viewCameras(59.8, 60), cameraDrops: 0, hostLines: ['   14.207 [host] camera images on'] },
  ]), [
    VIEW_HEADER,
    'View off  page 60.0 fps (lowest 60.0) | hands 58.0 fps (lowest 58.0) | a hand seen in 60 of 60 s | camera frames a second: camera 1 59.9, camera 2 60.1',
    'View on   page 60.0 fps (lowest 60.0) | hands 57.5 fps (lowest 57.5) | a hand seen in 60 of 60 s | camera frames a second: camera 1 59.8, camera 2 60.0',
    'View off: the host streamed no camera images.',
    'View on: the host streamed the camera images from 14.2 s after it started.',
    '',
    VIEW_VERDICT,
    'Tracking fps with the camera view on: 57.5 against 58.0 with it off, -0.9%: within 5% of off, so it holds.',
    'Camera frames a second: about 60 per camera in both, 59.8 to 60.1.',
  ]);
});

// The off run's 70.9 and 86.7 are the rig's readings from a tracker that counted each delivery of its cameras as a frame
// (the fixture of the camera frames test below).
test('the cameraview results say when tracking drops with the view on, which camera is not near 60, and when images streamed with the view off', () => {
  assert.deepEqual(cameraViewResults([
    { name: 'View off', on: false, phase: viewPhase('View off', 58), cameras: viewCameras(70.9, 86.7), cameraDrops: 3, hostLines: ['   31.522 [host] camera images on'] },
    { name: 'View on', on: true, phase: viewPhase('View on', 50), cameras: viewCameras(59.9, 52.4), cameraDrops: 0, hostLines: ['    8.962 [host] camera images on'] },
  ]), [
    VIEW_HEADER,
    'View off  page 60.0 fps (lowest 60.0) | hands 58.0 fps (lowest 58.0) | a hand seen in 60 of 60 s | camera frames a second: camera 1 70.9, camera 2 86.7 (the timeline dropped 3 camera records)',
    'View on   page 60.0 fps (lowest 60.0) | hands 50.0 fps (lowest 50.0) | a hand seen in 60 of 60 s | camera frames a second: camera 1 59.9, camera 2 52.4',
    'View off: the host streamed the camera images from 31.5 s: a Cameras card in Debug or in the app showed them, so this run is not a reading with the camera view off. Close that card, then run this again.',
    'View on: the host streamed the camera images from 9.0 s after it started.',
    '',
    VIEW_VERDICT,
    'Tracking fps with the camera view on: 50.0 against 58.0 with it off, -13.8%: more than 5% below off, so it does not hold.',
    'Camera frames a second: not about 60 (57.0 to 63.0): with the camera view off, camera 1 gave 70.9; with the camera view off, camera 2 gave 86.7; with the camera view on, camera 2 gave 52.4. Above 63.0, the hand tracker counted deliveries that carried no new camera frame; below 57.0, the camera gave fewer frames.',
  ]);
});

test('the cameraview results give no verdict without a tracking rate or camera frames, and say why', () => {
  assert.deepEqual(cameraViewResults([
    { name: 'View off', on: false, phase: viewPhase('View off', 0), cameras: [], cameraDrops: 0, hostLines: [] },
    { name: 'View on', on: true, phase: viewPhase('View on', 57), cameras: null, cameraDrops: 0, hostLines: null },
  ]), [
    VIEW_HEADER,
    'View off  page 60.0 fps (lowest 60.0) | hands 0.0 fps (lowest 0.0) | a hand seen in 0 of 60 s | camera frames: none in the hand timeline',
    'View on   page 60.0 fps (lowest 60.0) | hands 57.0 fps (lowest 57.0) | a hand seen in 60 of 60 s | camera frames: no hand timeline',
    'View off: the host streamed no camera images.',
    'View on: host.log was not readable, so it does not say whether the host streamed the camera images.',
    '',
    VIEW_VERDICT,
    'Tracking fps: no verdict, the hand tracker reported no rate with the camera view off. Keep a hand moving in front of the cameras and run this again.',
    'Camera frames a second: no verdict, the camera view off run has no camera frames in its hand timeline and the camera view on run has no hand timeline.',
  ]);
});

// XR2-1238: a camera view run that is no reading of the view it set reads incomplete, with each reason. The views are the
// results tests' above: a pair that holds or not, with cameras near 60 or not, is a valid comparison.
test('the cameraview check names each run that is no reading of its camera view, and none for a valid pair', () => {
  const off = { name: 'View off', on: false, phase: viewPhase('View off', 58), cameras: viewCameras(59.9, 60.1), cameraDrops: 0, hostLines: [] };
  const on = { name: 'View on', on: true, phase: viewPhase('View on', 57.5), cameras: viewCameras(59.8, 60), cameraDrops: 0, hostLines: ['   14.207 [host] camera images on'] };
  assert.deepEqual([cameraViewGaps([off, on]), cameraViewGaps([off, { ...on, phase: viewPhase('View on', 50), cameras: viewCameras(59.9, 52.4) }])], [[], []]);
  assert.deepEqual(cameraViewGaps([{ ...off, hostLines: ['   31.522 [host] camera images on'] }, { ...on, hostLines: [] }]), ['View off: camera images streamed.', 'View on: camera images not streamed.']);
  assert.deepEqual(cameraViewGaps([{ ...off, phase: viewPhase('View off', 0), cameras: [] }, { ...on, phase: viewPhase('View on', 57), cameras: null, hostLines: null }]),
    ['View off: no camera frames.', 'View on: host.log not readable.', 'View off: no tracking rate.']);
});

// The fixture holds the camera and frame set member records of the last 10 s of a 60-second hand timeline exported on
// the rig PC with the camera view on, by a tracker that counted each delivery of its cameras as a frame. Its camera
// records were counted apart from this code: 709 from camera 1 and 867 from camera 2.
test('each camera\'s frames a second are its camera records in the hand timeline over the timeline\'s seconds', () => {
  const trace = JSON.parse(fs.readFileSync(path.join(folder, 'fixtures', 'hand-timeline-camera-records.json'), 'utf8'));
  assert.deepEqual(cameraRates(trace), [{ input: 0, camera: 0, frames: 709, fps: 70.9 }, { input: 0, camera: 1, frames: 867, fps: 86.7 }]);
});

// The pacing lines are the lab run's of the Sync and Eye width test above.
test('the pacing summary names the run it reads and keeps the reports before and after the camera images switch apart', () => {
  const hostLines = [
    '    5.301 [host] pacing (one frame per tracking pass): page 57.3 fps, tracking 45.7 fps, pass 16.0 ms',
    '    9.412 [host] camera images on',
    '   10.308 [host] pacing (one frame per tracking pass): page 46.9 fps, tracking 50.3 fps, pass 14.1 ms',
    '   15.310 [host] pacing (one frame per tracking pass): page 48.0 fps, tracking 51.2 fps, pass 13.6 ms',
  ];
  assert.deepEqual(pacingSummary(hostLines, 'camera view on'), [
    'Host pacing reports of the camera view on run, every 5 s (median page fps, tracking fps, tracker pass ms; pass max):',
    'start (saved settings): page 57.3 | tracking 45.7 fps | pass 16.0 ms (max 16.0) | 1 reports',
    'camera images on: page 46.9 | tracking 50.3 fps | pass 13.6 ms (max 14.1) | 2 reports',
  ]);
});

/**
 * A panel with one app, Ascendis, whose Run starts it at once with hand tracking running and whose Stop ends it.
 * `cameras` answers POST /api/run/cameras as [status, body].
 */
/**
 * A panel answering the routes the cameraview check reads. `cameras` answers a camera view switch; with `timeline`, each run
 * has that hand timeline ready, and `hostLog` is the host.log in `local` the host writes at each start and camera view switch.
 */
async function standInCameraPanel(t, { host, cameras, timeline = null, local = null, hostLog = () => '' }) {
  const requests = [];
  let phase = 'idle', startedMs = null, body = '';
  const writeLog = on => { if (local) fs.writeFileSync(path.join(local, 'XRBuild', 'logs', 'host.log'), `    0.001 [host] app-host start\n${hostLog(on)}`); };
  const server = http.createServer((req, res) => {
    let sent = '';
    req.on('data', chunk => { sent += chunk; });
    req.on('end', () => {
      requests.push(`${req.method} ${req.url}`);
      let status = 200;
      body = undefined;
      const handTimeline = timeline ? { handTimeline: { id: `timeline-${startedMs}`, projectId: 'apps/ascendis', phase: 'ready' } } : {};
      if (req.url === '/api/ping') body = { app: 'ds-control-panel', workspace: 'C:/xrb' };
      else if (req.url === '/api/projects') body = { projects: [{ id: 'apps/ascendis', manifest: { name: 'Ascendis' } }] };
      else if (req.url === '/api/host') body = host;
      else if (req.url === '/api/run/state') body = phase === 'idle' ? { phase } : { phase, projectId: 'apps/ascendis', startedMs, capture: { epoch: 'run-1' }, status: runStatus('running', TRACKING, 58), ...handTimeline };
      else if (req.url === '/api/run') body = { state: { phase }, log: [] };
      else if (req.url === '/api/run/stop') { phase = 'idle'; body = {}; }
      else if (req.url === '/api/run/cameras') { [status, body] = cameras(JSON.parse(sent || '{}').enabled); if (status === 200) writeLog(body.cameraView); }
      else if (req.url === '/api/projects/apps/ascendis/portable-run') body = { platform: 'desktop', receipt: { revision: 'r1' } };
      else if (req.url === '/api/projects/apps/ascendis/run') { phase = 'running'; startedMs = Date.now(); writeLog(false); body = {}; }
      else if (timeline && req.url === `/api/projects/apps/ascendis/hand-timeline/timeline-${startedMs}`) body = timeline;
      res.writeHead(body ? status : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body ?? { error: 'not found' }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { port: server.address().port, requests };
}

const builtHost = { ...currentTracker, exe: 'C:/xrb/host/app-host.exe' };
const posts = requests => requests.filter(line => line.startsWith('POST'));

// XR2-1238: each camera view run reports its Hand timeline, as every check that reads one does, and the check names a run that
// is no reading of its view. Both runs give the camera records fixture; the host writes its camera images line only with the
// view on, as the host does, and in the second case not at all. Each hold is 1 s, shorter than the 10 s the status rates settle
// over, so neither run has a tracking rate to compare.
for (const streamed of [true, false]) test(`the cameraview check reports each run's Hand timeline${streamed ? '' : ' and names a view on run that streamed no camera images'}`, async t => {
  const local = await temporaryDirectory(t, { prefix: 'pc-checks-appdata' });
  fs.mkdirSync(path.join(local, 'XRBuild', 'logs'), { recursive: true });
  setEnv(t, { LOCALAPPDATA: local });
  const timeline = JSON.parse(fs.readFileSync(path.join(folder, 'fixtures', 'hand-timeline-camera-records.json'), 'utf8'));
  const hostLog = on => on && streamed ? '   14.207 [host] camera images on\n' : '';
  const panel = await standInCameraPanel(t, { host: builtHost, cameras: on => [200, { cameraView: on }], timeline, local, hostLog });
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-out' });
  const readings = [];
  let outcome = null;
  await runCheck({ ...optionsFor(['cameraview', '--app', 'Ascendis', '--port', String(panel.port), '--out', out]), holdSeconds: 1 }, { reading: row => readings.push(row), measurements: value => { outcome = value; } });
  assert.deepEqual(readings.filter(row => row.label === 'Hand timeline'), [{ label: 'Hand timeline', stored: true, opened: true }, { label: 'Hand timeline', stored: true, opened: true }]);
  assert.deepEqual(outcome.missing, [...(streamed ? [] : [{ part: 'on', text: 'View on: camera images not streamed.' }]), { part: 'off', text: 'View off: no tracking rate.' }, { part: 'on', text: 'View on: no tracking rate.' }]);
});

test('the cameraview check stops before starting the app when the hand tracker needs Rebuild', async t => {
  const changed = 'plugins/input-tracker/src/camera_capture.cpp';
  const host = { ...builtHost, plugins: [{ dir: 'input-tracker', built: true, outdated: true, newestSource: changed }] };
  const panel = await standInCameraPanel(t, { host, cameras: () => [200, { cameraView: true }] });
  const { code, log } = await runUnattended(t, ['cameraview', '--app', 'Ascendis', '--port', String(panel.port)], { localAppData: await temporaryDirectory(t, { prefix: 'pc-checks-appdata' }) });
  assert.equal(code, 1);
  assert.match(log, /Step 2 of 6: checking that the host and the hand tracker builds are current/);
  assert.match(log, new RegExp(escape(`Stopped: The hand tracker plugin needs Rebuild (${changed} changed since it was built). Press Rebuild in the panel, then run this again.`)));
  assert.deepEqual(posts(panel.requests), []);
});

test('the cameraview check stops with plain words for an app that has no camera input', async t => {
  const panel = await standInCameraPanel(t, { host: builtHost, cameras: () => [409, { error: 'this app has no input camera views' }] });
  const { code, log } = await runUnattended(t, ['cameraview', '--app', 'Ascendis', '--port', String(panel.port)], { localAppData: await temporaryDirectory(t, { prefix: 'pc-checks-appdata' }) });
  assert.equal(code, 1);
  assert.match(log, /Stopped: Ascendis runs with no camera input, so it has no camera view to switch\. Run this check with an app whose hands come from the hand tracker: add --app <name>\./);
  assert.deepEqual(posts(panel.requests), ['POST /api/projects/apps/ascendis/run', 'POST /api/run/cameras', 'POST /api/run/stop']);
});

// The approved headset capture must exercise Dev server on both transports without editing the selected app.
test('headset capture starts Wi-Fi before unplugging, edits only its test copy and keeps it for the next run', async t => {
  const root = await temporaryDirectory(t, { prefix: 'pc-headset' });
  const original = '<!doctype html><title>Launcher</title>';
  const source = path.join(root, 'projects', 'unsorted', 'launcher', 'index.html');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, original);
  const project = { id: 'launcher', manifest: { name: 'Launcher', scripts: { dev: 'dev' } } };
  let phase = 'idle', connection, copy, id, baseline, unplugged = false, firstPoll = 0, reloadPoll = 0;
  const receipt = { platform: 'headset', revision: 'r'.repeat(64) }, requests = [];
  const server = http.createServer(async (req, res) => {
    const send = (payload, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const route = req.url;
    if (route === '/api/ping') return send({ app: 'ds-control-panel', workspace: root, projects: root });
    if (route === '/api/projects') return send({ projects: [project] });
    if (route === '/api/projects/launcher/duplicate' && req.method === 'POST') {
      id = body.folder;
      const dir = `projects/unsorted/${id}`;
      copy = path.join(root, dir, 'index.html');
      fs.mkdirSync(path.dirname(copy)); fs.copyFileSync(source, copy);
      requests.push('duplicate launcher');
      return send({ ...project, id, dir, canDelete: true }, 201);
    }
    if (route === `/api/projects/${id}/portable-run`) return send({ platform: 'headset', values: {}, receipt });
    if (route?.startsWith('/api/headset/device')) {
      if (connection === 'wifi' && route.endsWith('cable')) { unplugged = true; requests.push('read unplugged cable'); }
      return send({ quest: unplugged ? null : { name: 'Meta Quest 3', transport: 'usb' }, reason: null });
    }
    if (route === `/api/projects/${id}/headset-run` && req.method === 'POST') {
      if (body.mode !== 'dev' || body.receipt?.revision !== receipt.revision) return send({ error: 'Dev server receipt required' }, 409);
      requests.push(`start ${body.connection} with cable ${unplugged ? 'unplugged' : 'connected'}`);
      connection = body.connection; phase = 'running'; baseline = fs.readFileSync(copy, 'utf8');
      firstPoll = 0; reloadPoll = 0;
      return send({ url: 'http://127.0.0.1:5321/' });
    }
    const state = { phase, projectId: id };
    if (route === '/api/run/state') return send(state);
    if (route === '/api/run') {
      const automatic = connection === 'wifi';
      const marker = '[panel] Headset app drew its first immersive frame' + (automatic ? ' (XR Build Dev: frame after 2.3s)' : '');
      const reloading = connection && fs.readFileSync(copy, 'utf8') !== baseline;
      const log = reloading || (automatic || firstPoll > 0) ? [marker] : [];
      const reloadStep = reloading ? reloadPoll++ : -1;
      const sameDocumentReentry = reloadStep === 0;
      const newDocument = reloadStep >= 2;
      const frameReady = reloading ? sameDocumentReentry || newDocument : automatic || phase === 'running' && firstPoll++ > 0;
      if (reloading && frameReady) {
        log.push(marker); // Both same-document re-entry and a new draw may have the same log marker.
        if (phase === 'running') requests.push(`read ${connection} ${newDocument ? 'reload' : 'same-document re-entry'}`);
      }
      return send({ state: { ...state, headset: { automatic, frameReady, stage: frameReady ? 'immersive' : automatic ? 'opening' : 'enter',
        frameDocument: frameReady ? `${connection}-${newDocument ? 'new' : 'old'}` : undefined } }, log });
    }
    if (route === '/api/run/stop') { requests.push(`stop ${connection}`); phase = 'idle'; return send({ phase }); }
    if (route === `/api/projects/${id}/delete` && req.method === 'POST') {
      requests.push('delete copy'); fs.rmSync(path.dirname(copy), { recursive: true }); return send({ deleted: id });
    }
    return send({ error: `Unexpected ${req.method} ${route}` }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const out = await temporaryDirectory(t, { prefix: 'pc-headset-log' });
  const [file] = await runCheck({ ...optionsFor(['headset', '--app', 'Launcher', '--port', String(server.address().port), '--out', out]), seconds: 0 });
  assert.deepEqual(requests, ['duplicate launcher', 'start cable with cable connected', 'read cable same-document re-entry', 'read cable reload', 'stop cable',
    'start wifi with cable connected', 'read unplugged cable', 'read wifi same-document re-entry', 'read wifi reload', 'stop wifi']);
  assert.equal(fs.readFileSync(source, 'utf8'), original);
  assert.equal(fs.existsSync(copy), true, 'the test copy is kept for the next run');
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, /first immersive draw over cable \(Meta Browser\)[\s\S]*fresh immersive draw after the source edit over cable \(Meta Browser\)[\s\S]*idle after cable/);
  assert.match(log, /first immersive draw over wifi \(XR Build Dev\)[\s\S]*fresh immersive draw after the source edit over wifi \(XR Build Dev\)[\s\S]*idle after wifi/);
  assert.equal((log.match(/Press Enter in Meta Browser on the headset/g) ?? []).length, 2, 'manual entry is prompted at launch and reload, not on the automatic path');
});

test('the headset check counts only a reload after its own source edit, not one during the unplug wait', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'pc-headset-baseline' });
  const source = path.join(dir, 'index.html');
  for (const drawsAfterEdit of [false, true]) {
    fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
    let phase = 'idle', frameDocument, edited = false, pollsAfterEdit = 0;
    const server = http.createServer((req, res) => {
      const send = value => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
      switch (req.url) {
        case '/api/projects/launcher/portable-run': return send({ platform: 'headset', receipt: {} });
        case '/api/headset/device?connection=wifi': return send({ quest: { name: 'Fixture', transport: 'wifi' } });
        case '/api/projects/launcher/headset-run': phase = 'running'; frameDocument = 'first'; return send({});
        case '/api/run/state': return send({ phase, projectId: 'launcher' });
        case '/api/run': {
          edited = fs.readFileSync(source, 'utf8').includes('PC check wifi full reload');
          if (edited && phase === 'running' && pollsAfterEdit++ > 0) {
            if (drawsAfterEdit) frameDocument = 'after-edit';
            else phase = 'idle'; // Ends the wait at once instead of after its deadline.
          }
          return send({ state: { phase, projectId: 'launcher', headset: { automatic: true, frameReady: true, stage: 'immersive', frameDocument } }, log: [] });
        }
        case '/api/run/stop': phase = 'idle'; return send({});
        default: res.writeHead(404).end();
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const notes = [];
      const run = new AppRun({ port: server.address().port, project: { id: 'launcher' }, label: 'Launcher' }, { say: text => notes.push(text), record() {} });
      const checked = run.runOnHeadset('wifi', 0, source, () => {
        frameDocument = 'reloaded-during-wait'; // A successor document drew before the check edits the file.
      }, { drawn: 'Connection: Wi-Fi' });
      if (drawsAfterEdit) {
        await checked;
        assert.ok(notes.some(line => line.includes('confirmed a fresh immersive draw after the source edit')));
      } else {
        await assert.rejects(checked, /did not confirm an immersive draw in a new document after reload/);
        assert.ok(!notes.some(line => line.includes('confirmed a fresh immersive draw after the source edit')));
      }
    } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('the headset check does not count a reload that began before its edit and drew after it, nor a draw of another Run', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'pc-headset-reload-began' });
  const source = path.join(dir, 'index.html');
  for (const scenario of ['reload under way at the edit', 'another Run draws after the edit']) {
    fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
    let phase = 'idle', frameDocument, frameReady = true, startedMs = 1, reloadPolls = 0, edited = false, polls = 0;
    const server = http.createServer((req, res) => {
      const send = value => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
      switch (req.url) {
        case '/api/projects/launcher/portable-run': return send({ platform: 'headset', receipt: {} });
        case '/api/headset/device?connection=wifi': return send({ quest: { name: 'Fixture', transport: 'wifi' } });
        case '/api/projects/launcher/headset-run': phase = 'running'; frameDocument = 'first'; return send({});
        case '/api/run/state': return send({ phase, projectId: 'launcher' });
        case '/api/run': {
          edited = fs.readFileSync(source, 'utf8').includes('PC check wifi full reload');
          if (scenario === 'reload under way at the edit' && !frameReady && ++reloadPolls > 2) { frameReady = true; frameDocument = 'began-before-edit'; }
          if (edited && polls++ > 0) {
            if (scenario === 'another Run draws after the edit' && polls < 4) { startedMs = 2; frameDocument = 'other-run'; } else phase = 'idle'; // The idle end stops the wait early.
          }
          return send({ state: { phase, projectId: 'launcher', startedMs, headset: { automatic: true, frameReady, stage: 'immersive', frameDocument: frameReady ? frameDocument : undefined } }, log: [] });
        }
        case '/api/run/stop': phase = 'idle'; return send({});
        default: res.writeHead(404).end();
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const notes = [];
      const run = new AppRun({ port: server.address().port, project: { id: 'launcher' }, label: 'Launcher' }, { say: text => notes.push(text), record() {} });
      const checked = run.runOnHeadset('wifi', 0, source, () => { if (scenario === 'reload under way at the edit') frameReady = false; }, { drawn: 'Connection: Wi-Fi' });
      await assert.rejects(checked, scenario === 'reload under way at the edit' ? /did not confirm an immersive draw in a new document after reload/ : /did not confirm an immersive draw|did not leave the panel idle/, scenario);
      assert.ok(!notes.some(line => line.includes('confirmed a fresh immersive draw after the source edit')), scenario);
    } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

function headsetRenderReadback(chosen, fixedFoveation, extra = {}) {
  return { contextAntialias: true, layer: 'projection', width: 3360, height: 1760, foveation: fixedFoveation, foveationSupported: fixedFoveation !== null,
    framebufferScale: 1, chosen: { antialias: 'auto', renderScale: 1, foveation: chosen }, ...extra };
}

// XR2-763: report Auto's real anti-aliasing. XR2-929: don't treat a choice, an unsupported layer or a pending one as a match.
test('render results distinguish a wrong, unreadable and missing layer reading', () => {
  const [auto, , off, , startup] = RENDER_VARIANTS;
  const lines = renderResults([
    { ...auto, before: headsetRenderReadback(0.5, 0.5) },
    { ...off, before: headsetRenderReadback(0.5, 0.5, { contextAntialias: false }) },
    { ...startup, before: headsetRenderReadback(0, 1), after: [headsetRenderReadback(1, null), null] },
  ]);
  const text = lines.join('\n');
  assert.match(text, /Anti-aliasing Off: context antialias off, projection layer 3360x1760, fixedFoveation 0\.5/);
  assert.match(text, /Foveation 0 at startup: .*fixedFoveation 1 \(does not match requested 0\)/);
  assert.match(text, /after Foveation 1 while running: .*fixedFoveation not readable \(unsupported on this layer\)/);
  assert.match(text, /after Foveation 0 while running: the page sent no active-layer readback/);
  assert.match(lines.at(-1), /Auto already creates the context with anti-aliasing and Off turns it off: the jagged edges are not from the Auto choice/);
  assert.match(renderResults([{ ...auto, before: headsetRenderReadback(0.5, 0.5, { contextAntialias: false }) }]).at(-1), /Auto creates the context without anti-aliasing/);
  assert.match(renderResults([{ ...auto, before: null }]).at(-1), /no readback/);
  // XR2-1204: the Foveation read back unlike the one asked for fails the run; an unsupported layer or no readback does not.
  assert.deepEqual(renderFaults([
    { ...auto, before: headsetRenderReadback(0.5, 0.5) },
    { ...startup, before: headsetRenderReadback(0, 1), after: [headsetRenderReadback(1, null), null] },
  ]), ['Foveation 0 at startup: Foveation 1, not 0.']);
});

// XR2-929: the render check reads an activated layer at startup and waits for the real value after each live edit.
test('headset Render check records startup 0, live 1, live 0 and a fresh startup 1', async () => {
  let phase = 'idle', startedMs = 0, saved = 0, chosen = 0, fixed = 1, readingCount = 0;
  const writes = [], starts = [];
  const server = http.createServer(async (req, res) => {
    const send = value => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    const body = async () => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks).toString()); };
    switch (`${req.method} ${req.url}`) {
      case 'GET /api/run/state': return send({ phase, projectId: 'ui-kit', startedMs });
      case 'GET /api/run': return send({ state: { phase, projectId: 'ui-kit', startedMs, headset: { frameReady: true, frameDocument: `document-${startedMs}` } } });
      case 'GET /api/projects/ui-kit/portable-run': return send({ platform: 'headset', workingRevision: 'render-variant', receipt: {} });
      case 'PUT /api/projects/ui-kit/portable-run': saved = (await body()).values.render.foveation; return send({});
      case 'GET /api/headset/device?connection=cable': return send({ quest: { transport: 'usb' } });
      case 'POST /api/projects/ui-kit/headset-run': phase = 'running'; startedMs++; starts.push(saved); chosen = saved; fixed = saved; readingCount = 0; return send({});
      case 'POST /api/run/stop': phase = 'idle'; return send({});
      case 'PUT /api/projects/ui-kit/runtime-settings': {
        const { run, rendering } = await body();
        writes.push([run, rendering.foveation]); chosen = rendering.foveation; readingCount = 0; return send({});
      }
      case 'GET /api/projects/ui-kit/runtime-settings': {
        const pending = writes.length === 0 && startedMs === 1 && readingCount === 0;
        if (++readingCount > 1) fixed = chosen;
        const readback = pending ? headsetRenderReadback(0, 1, { layer: null, width: 0, height: 0, foveationSupported: false }) : headsetRenderReadback(chosen, fixed);
        return send({ renderingBaseline: { foveation: { readback } } });
      }
      default: res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const run = new AppRun({ port: server.address().port, project: { id: 'ui-kit' }, label: 'UI Kit' }, { say() {} });
    const first = RENDER_VARIANTS.find(v => v.render.foveation === 0), fresh = RENDER_VARIANTS.find(v => v.render.foveation === 1);
    const { before, after } = await run.runHeadsetRender(first.render, first.live, 0, () => {});
    const restart = await run.runHeadsetRender(fresh.render, fresh.live, 0, () => {});
    assert.deepEqual(starts, [0, 1]);
    assert.deepEqual(writes, [[1, 1], [1, 0]], 'both edits belong to the first run');
    assert.deepEqual([before, ...after, restart.before].map(r => [r.layer, r.foveation]), [['projection', 0], ['projection', 1], ['projection', 0], ['projection', 1]]);
    assert.equal(phase, 'idle');
  } finally { await new Promise(resolve => server.close(resolve)); }
});

// The captain's ask: Anti-aliasing and Render scale change while a headset app runs. The Render check's last step makes
// those changes in one run and keeps what the page reports for each new layer, in the same log as the other steps.
test('headset Render check changes Anti-aliasing and Render scale in one run and logs each layer the page reports', async () => {
  // A Quest 3 projection layer at 100% (both eyes side by side); the page reports a choice only once a layer made with it drew.
  const layerAt = ({ antialias, renderScale }) => headsetRenderReadback(0.5, 0.5, { width: Math.round(3360 * renderScale), height: Math.round(1760 * renderScale),
    framebufferScale: renderScale, layerAntialias: antialias !== 'off', chosen: { antialias, renderScale, foveation: 0.5 } });
  let phase = 'idle', startedMs = 0, chosen = null, shown = null, starts = 0;
  const writes = [];
  const server = http.createServer(async (req, res) => {
    const send = value => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    const body = async () => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks).toString()); };
    switch (`${req.method} ${req.url}`) {
      case 'GET /api/run/state': return send({ phase, projectId: 'ui-kit', startedMs });
      case 'GET /api/run': return send({ state: { phase, projectId: 'ui-kit', startedMs, headset: { frameReady: true, frameDocument: `document-${startedMs}` } } });
      case 'GET /api/projects/ui-kit/portable-run': return send({ platform: 'headset', workingRevision: 'render-variant', receipt: {} });
      case 'PUT /api/projects/ui-kit/portable-run': await body(); return send({});
      case 'GET /api/headset/device?connection=cable': return send({ quest: { transport: 'usb' } });
      case 'POST /api/projects/ui-kit/headset-run': phase = 'running'; startedMs++; starts++; chosen = shown = { antialias: 'auto', renderScale: 1 }; return send({});
      case 'POST /api/run/stop': phase = 'idle'; return send({});
      case 'PUT /api/projects/ui-kit/runtime-settings': {
        const { run, rendering } = await body();
        writes.push([run, rendering]); chosen = { ...chosen, ...rendering }; return send({});
      }
      case 'GET /api/projects/ui-kit/runtime-settings': {
        // The first read after a change still finds the old layer: the page is making the new one.
        const readback = layerAt(shown);
        shown = chosen;
        return send({ renderingBaseline: { foveation: { readback } } });
      }
      default: res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const run = new AppRun({ port: server.address().port, project: { id: 'ui-kit' }, label: 'UI Kit' }, { say() {} });
    const steps = [], variant = RENDER_VARIANTS.at(-1);
    const { before, after } = await run.runHeadsetRender(variant.render, variant.live, 0, line => steps.push(line));
    assert.equal(starts, 1, 'every change reaches the same run');
    assert.deepEqual(writes, [[1, { antialias: 'off' }], [1, { renderScale: 1.5 }], [1, { antialias: 'on' }], [1, { renderScale: 1 }]]);
    // A step that sets something shows only the setting's name and value, the captain's rule for every Debug Tests message.
    assert.deepEqual(steps, ['Anti-aliasing: Off', 'Render scale: 150%', 'Anti-aliasing: On', 'Render scale: 100%']);
    assert.deepEqual([before, ...after].map(r => [r.width, r.height, r.layerAntialias]), [[3360, 1760, true], [3360, 1760, false], [5040, 2640, false], [5040, 2640, true], [3360, 1760, true]]);
    const lines = renderResults([{ ...variant, before, after }]);
    assert.ok(lines.includes('    after Render scale 150% while running: context antialias on, projection layer 5040x2640, fixedFoveation 0.5, scale 1.5, layer antialias off'), lines.join('\n'));
    assert.equal(lines.at(-1), 'Anti-aliasing and Render scale while running: Render scale gave the session a new layer size 2 of 2 times, Anti-aliasing reached the layer 2 of 2 times, Foveation stayed 0.5.');
    assert.deepEqual(renderFaults([{ ...variant, before, after }]), []);
    const stuck = { ...variant, before, after: after.map(r => ({ ...r, width: 3360, height: 1760, layerAntialias: true, foveation: 1 })) };
    assert.equal(renderResults([stuck]).at(-1), 'Anti-aliasing and Render scale while running: Render scale gave the session a new layer size 0 of 2 times, Anti-aliasing reached the layer 1 of 2 times, Foveation did not stay at its startup value.');
    // XR2-1204: a Foveation the live changes did not keep fails the run, once however many changes read it. XR2-1238: so does
    // each Render scale change that gave the layer no new size and each Anti-aliasing change the layer did not take.
    assert.deepEqual(renderFaults([stuck]), ['Anti-aliasing and Render scale while running: Foveation 1, not 0.5.', 'Anti-aliasing and Render scale while running: Anti-aliasing Off did not reach the layer.',
      'Anti-aliasing and Render scale while running: Render scale 150% did not reach the layer.', 'Anti-aliasing and Render scale while running: Render scale 100% did not reach the layer.']);
    // XR2-1238: a runtime that does not read the layer's multisampling gives no reading of the Anti-aliasing changes, so the run
    // reads incomplete, while the Render scale changes it did read stay a reading.
    const older = { ...variant, before, after: after.map(({ layerAntialias, ...r }) => r) };
    assert.deepEqual([renderGaps([{ ...variant, before, after }]), renderFaults([older])], [[], []]);
    assert.deepEqual(renderGaps([older]), ['Anti-aliasing and Render scale while running: Anti-aliasing Off not read on the layer.', 'Anti-aliasing and Render scale while running: Anti-aliasing On not read on the layer.']);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

// XR2-1151 part foveation-readings: the readback names the draw path, and each Foveation lane ends with whether Foveation reached the drawing.
test('Foveation lanes start at 0, change to 1, and each ends with whether the drawing got coarser bins', () => {
  assert.deepEqual(RENDER_VARIANTS.filter(v => v.lane).map(v => [v.lane, v.render, v.live[0], !!v.noDepth]), [
    ['Anti-aliasing Auto', { foveation: 0 }, 1, false],
    ['Anti-aliasing Off', { antialias: 'off', foveation: 0 }, 1, false],
    ['Anti-aliasing On with the marker', { antialias: 'on', foveation: 0 }, 1, true],
  ]);
  const [, , , , auto, , off, marked] = RENDER_VARIANTS;
  const trace = (ms, foveatedBins) => ({ surface: { width: 3360, height: 1760, msaa: 4, bins: 60, ms, stages: [] }, tracedBins: 60, foveatedBins });
  const copied = { drawPath: 'copy', ignoreDepthValues: false, multisampledRenderToTexture: true };
  const direct = { drawPath: 'direct-multisampled', ignoreDepthValues: true, multisampledRenderToTexture: true };
  const text = renderResults([
    { ...auto, before: headsetRenderReadback(0, 0, copied), after: [headsetRenderReadback(1, 1, copied), headsetRenderReadback(0, 0, copied)], gpu: [trace(6.1, 0), trace(6.1, 0), trace(6.1, 0)] },
    { ...off, before: headsetRenderReadback(0, 0, { contextAntialias: false, drawPath: 'direct' }), after: [headsetRenderReadback(1, 1, { drawPath: 'direct' })], gpu: [trace(6.2, 0), trace(5.1, 40)] },
    { ...marked, before: headsetRenderReadback(0, 0, direct), after: [headsetRenderReadback(1, 1, direct)], gpu: [trace(6.3, 0), null] },
  ]).join('\n');
  assert.match(text, /layer keeps depth, multisampled render-to-texture available, drawing into three\.js's own 4-sample buffer, then copied into the layer/);
  assert.match(text, /layer ignores depth, multisampled render-to-texture available, drawing straight into the layer, multisampled/);
  assert.match(text, /GPU profiler at Foveation 1: eye surface 3360x1760, MSAA 4, 60 bins, 5\.1 ms; 40 of 60 bins with Fov above 1/);
  assert.match(text, /^ {2}Anti-aliasing Auto: Foveation did not reach the drawing \(0 coarser bins at 1, 0 at 0\); eye 6\.1 ms at 0, 6\.1 ms at 1\.$/m);
  assert.match(text, /^ {2}Anti-aliasing Off: Foveation reached the drawing \(40 coarser bins at 1, 0 at 0\); eye 6\.2 ms at 0, 5\.1 ms at 1\.$/m);
  assert.match(text, /^ {2}Anti-aliasing On with the marker: Foveation not judged, no trace at 1; eye 6\.3 ms at 0, not traced at 1\.$/m);
});

// XR2-1238: a lane with no trace is not judged, which is a missing reading: the run reads incomplete, never done.
test('a Foveation lane without a GPU trace is a missing reading, and a traced or moved-on lane is not', () => {
  const [, , , , auto, , off] = RENDER_VARIANTS;
  const trace = foveatedBins => ({ surface: { width: 3360, height: 1760, msaa: 4, bins: 60, ms: 6, stages: [] }, tracedBins: 60, foveatedBins });
  const read = { before: headsetRenderReadback(0, 0), after: [headsetRenderReadback(1, 1), headsetRenderReadback(0, 0)] };
  assert.deepEqual(renderGaps([{ ...auto, ...read }, { ...off, ...read, after: read.after.slice(0, 1), gpu: [trace(0), null] }]), ['Anti-aliasing Auto: Foveation not judged, no GPU trace.', 'Anti-aliasing Off: Foveation not judged, no GPU trace.']);
  assert.deepEqual(renderGaps([{ ...off, ...read, after: read.after.slice(0, 1), gpu: [trace(0), trace(30)] }, { ...auto, ...read, movedOn: true }]), []);
});

test('a Foveation lane traces the GPU after each readback and keeps the traces with the report', async () => {
  let phase = 'idle', startedMs = 0, chosen = 0;
  const events = [];
  const server = http.createServer(async (req, res) => {
    const send = value => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    const body = async () => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks).toString()); };
    switch (`${req.method} ${req.url}`) {
      case 'GET /api/run/state': return send({ phase, projectId: 'ui-kit', startedMs });
      case 'GET /api/run': return send({ state: { phase, projectId: 'ui-kit', startedMs, headset: { frameReady: true, frameDocument: `document-${startedMs}` } } });
      case 'GET /api/projects/ui-kit/portable-run': return send({ platform: 'headset', workingRevision: 'render-variant', receipt: {} });
      case 'PUT /api/projects/ui-kit/portable-run': await body(); return send({});
      case 'GET /api/headset/device?connection=cable': return send({ quest: { transport: 'usb' } });
      case 'POST /api/projects/ui-kit/headset-run': phase = 'running'; startedMs++; chosen = 0; return send({});
      case 'POST /api/run/stop': phase = 'idle'; return send({});
      case 'PUT /api/projects/ui-kit/runtime-settings': chosen = (await body()).rendering.foveation; events.push(`set ${chosen}`); return send({});
      case 'GET /api/projects/ui-kit/runtime-settings': return send({ renderingBaseline: { foveation: { readback: headsetRenderReadback(chosen, chosen, { drawPath: 'direct' }) } } });
      default: res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const run = new AppRun({ port: server.address().port, project: { id: 'ui-kit' }, label: 'UI Kit' }, { say() {}, record() {} });
    const lane = RENDER_VARIANTS.find(v => v.lane === 'Anti-aliasing Off');
    const profiler = { reason: 'none', trace: async () => { events.push(`trace at ${chosen}`); return { surface: { width: 3360, height: 1760, msaa: 0, bins: 60, ms: chosen ? 5 : 6, stages: [] }, tracedBins: 60, foveatedBins: chosen ? 30 : 0 }; } };
    const { gpu } = await run.runHeadsetRender(lane.render, lane.live, 0, () => {}, { profiler });
    assert.deepEqual(events, ['trace at 0', 'set 1', 'trace at 1'], 'each trace follows its readback, before the hold');
    assert.deepEqual(gpu.map(t => [t.step, t.surface.ms, t.foveatedBins]), [['Foveation 0', 6, 0], ['Foveation 1', 5, 30]]);
    assert.equal(phase, 'idle');
  } finally { await new Promise(resolve => server.close(resolve)); }
});

// XR2-763 part c-hands-and-controllers: the inputs check says what each tick combination really reported and flags an input that works while unticked.
test('inputs results judge each choice against its ticks and say whether hand and controller were seen together', () => {
  const read = (seen, over = {}) => ({ lane: 'XR Build Dev', seen, stillRunning: true, ...over });
  const text = variants => inputsResults(variants).join('\n');
  assert.deepEqual(INPUT_VARIANTS.map(v => [v.hands, v.controllers, v.inputs]), [[true, false, ['hand']], [false, true, ['controller']], [true, true, null]]);
  const [handsOnly, controllersOnly, both] = INPUT_VARIANTS;
  const good = text([{ ...handsOnly, reading: read([{ hands: 2, controllers: 0, tracked: 0 }]) }, { ...controllersOnly, reading: read([{ hands: 0, controllers: 2, tracked: 0 }]) }]);
  assert.match(good, /Hands only: 2:0:0 {2}\(hands:controllers:tracked\) {2}matches the ticks/);
  assert.match(good, /Controllers only: 0:2:0 {2}\(hands:controllers:tracked\) {2}matches the ticks/);
  const wrong = text([{ ...handsOnly, reading: read([{ hands: 1, controllers: 0, tracked: 0 }, { hands: 1, controllers: 1, tracked: 0 }]) }, { ...controllersOnly, reading: read([{ hands: 1, controllers: 1, tracked: 0 }]) }]);
  assert.match(wrong, /Hands only: .*WRONG: a controller was read although Controllers is off/);
  assert.match(wrong, /Controllers only: .*WRONG: a hand was drawn although Hands is off/);
  // XR2-1204: an input that works while unticked is the test's own result broken, so the run fails with it.
  assert.deepEqual(inputsFaults([{ ...handsOnly, reading: read([{ hands: 1, controllers: 0, tracked: 0 }, { hands: 1, controllers: 1, tracked: 0 }]) }, { ...controllersOnly, reading: read([{ hands: 1, controllers: 1, tracked: 0 }]) }]),
    ['Hands only: a controller was read although Controllers is off.', 'Controllers only: a hand was drawn although Hands is off.']);
  assert.deepEqual(inputsFaults([{ ...handsOnly, reading: read([{ hands: 2, controllers: 0, tracked: 0 }]) }, { ...both, reading: read([]) }, { ...both, reading: null }]), []);
  const together = text([{ ...both, reading: read([{ hands: 0, controllers: 2, tracked: 0 }, { hands: 1, controllers: 1, tracked: 1 }]) }]);
  assert.match(together, /hand and controller at the same time: seen/);
  assert.match(together, /a controller tracked but not active: seen/);
  assert.match(text([{ ...both, reading: read([{ hands: 1, controllers: 0, tracked: 0 }, { hands: 0, controllers: 1, tracked: 0 }]) }]), /at the same time: not seen \(this headset or browser may only switch/);
  assert.match(text([{ ...both, reading: read([]) }]), /Both: unconfirmed, the page reported no inputs/);
  assert.match(text([{ ...both, reading: null }]), /Both: unconfirmed, no reading/);
});

// XR2-1282: run f6a5bebd read each answer after it was saved, when the wearer had put the controller down again, and still
// said the ticks matched. Each answer now keeps what the page showed from the moment its question showed until the answer.
const HELD = (frame, aim) => ({ inputs: { hands: 0, controllers: 1, tracked: 0 }, diagnostic: `diagnostic:${frame}:xxax:realistic:loaded:1:${aim}:1` });
const PUT_DOWN = frame => ({ inputs: { hands: 0, controllers: 0, tracked: 1 }, diagnostic: `diagnostic:${frame}:aatx:realistic:none:0:-1:-1` });
/** One question's reading: the page reports `heads` in turn, and the wearer answers once the last of them was read. */
async function answeredWhile(label, answer, heads) {
  const asked = Promise.withResolvers();
  let reads = 0;
  const read = async () => { const head = heads[Math.min(reads++, heads.length - 1)]; if (reads === heads.length) asked.resolve(answer); return head; };
  return { label, ...await askWhileReading(() => asked.promise, read, () => new Promise(resolve => setImmediate(resolve))) };
}
const controllersRun = rows => [{ ...INPUT_VARIANTS[1], reading: { lane: 'XR Build Dev', stillRunning: true, seen: rows } }];

test('a controller active while its question shows and put down before the answer confirms the answer and the ticks', async () => {
  // The first report came before the question showed, so it does not count; the controller was down again at the answer.
  const aim = await answeredWhile('Realistic: aim', 'On target', [HELD(10, 2), HELD(11, 3), PUT_DOWN(12)]);
  assert.deepEqual([aim.answer, aim.controllers, aim.tracked, aim.diagnostic], ['On target', 0, 1, 'diagnostic:12:aatx:realistic:none:0:-1:-1']);
  assert.deepEqual({ ...aim.window, reads: undefined }, { reads: undefined, diagnostics: 2, counts: [{ hands: 0, controllers: 1, tracked: 0 }, { hands: 0, controllers: 0, tracked: 1 }],
    sides: { hands: { left: 'active', right: 'active' }, controllers: { left: 'active', right: 'absent' } }, models: ['realistic'], loads: ['loaded', 'none'], hit: true, dotToAimMm: [3, 3], dotToTipMm: [1, 1] });
  const look = await answeredWhile('Realistic: dot look', 'Sharp', [PUT_DOWN(12), HELD(13, 0), PUT_DOWN(14)]);
  const variants = controllersRun([aim, look]), text = inputsResults(variants).join('\n');
  assert.match(text, /Controllers only: 0:1:0 {2}0:0:1 {2}\(hands:controllers:tracked\) {2}matches the ticks/);
  assert.match(text, /Realistic: aim: On target, seen\n {4}Realistic: dot look: Sharp, seen/);
  assert.deepEqual([inputsFaults(variants), inputsGaps(variants)], [[], []]);
});

test('a ticked controller never active while its questions show is flagged, and an answer without a reading is unconfirmed', async () => {
  const tracked = frame => ({ inputs: { hands: 0, controllers: 0, tracked: 1 }, diagnostic: `diagnostic:${frame}:aaxt:realistic:none:0:-1:-1` });
  const rows = [await answeredWhile('Realistic: aim', 'On target', [tracked(871), tracked(872), tracked(873)]), await answeredWhile('Realistic: dot look', 'No dot', [tracked(873), tracked(874)])];
  const variants = controllersRun(rows), text = inputsResults(variants).join('\n');
  assert.match(text, /Controllers only: 0:0:1 {2}\(hands:controllers:tracked\) {2}WRONG: no controller was active although Controllers is on/);
  assert.doesNotMatch(text, /matches the ticks/);
  assert.match(text, /Realistic: aim: On target, but no controller was active and no dot was on a control \(WRONG\)/);
  assert.deepEqual(inputsFaults(variants), ['Controllers only: no controller was active although Controllers is on.', 'Realistic: aim: On target, but no controller was active and no dot was on a control.']);
  // A page that reported nothing while the question showed leaves the answer unconfirmed: never wrong, so the run is incomplete.
  const silent = [{ ...INPUT_VARIANTS[2], reading: { lane: 'XR Build Dev', stillRunning: true, seen: [await answeredWhile('Before pickup', 'Hands raised', [{}, {}])] } }];
  assert.match(inputsResults(silent).join('\n'), /Both: unconfirmed, the page reported no inputs\n {4}Before pickup: Hands raised, unconfirmed: the page did not report it/);
  assert.deepEqual([inputsFaults(silent), inputsGaps(silent)], [[], ['Before pickup: Hands raised unconfirmed.']]);
});

// Asked for: "Add check handpresets ... running the app with the first two Hands presets by itself", so the captain compares presets
// without switching one by hand and the saved choice is left as it was found.
test('the handpresets check starts the app with the first two Hands presets, one run each, and puts the saved choice back', async t => {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks-handpresets' });
  const saved = { values: { general: { inputs: ['mouse', 'hand'] }, hands: { presetId: 'p-third' } }, revision: 'w1' };
  const chosenAtStart = [], writes = [];
  let phase = 'idle';
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const send = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const url = new URL(req.url, 'http://127.0.0.1');
      const status = { stereo: true, eyeW: 2880, eyeH: 1620, pageFpsCap: 60, pageFps: 60, handsHz: 30, hands: 1, handState: 'running' };
      if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
      if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
      if (url.pathname === '/api/hands/presets') return send({ presets: [{ id: 'default', name: 'Default' }, { id: 'p-first', name: 'First' }, { id: 'p-second', name: 'Second' }, { id: 'p-third', name: 'Third' }] });
      if (url.pathname === '/api/run/state') return send(phase === 'idle' ? { phase, last: { projectId: 'launcher' } } : { phase, projectId: 'launcher', startedMs: Date.now(), capture: { epoch: 'e' }, status });
      if (url.pathname === '/api/projects/launcher/portable-run' && req.method === 'GET') return send({ platform: 'desktop', receipt: 'receipt', workingRevision: saved.revision, values: saved.values });
      if (url.pathname === '/api/projects/launcher/portable-run' && req.method === 'PUT') {
        const write = JSON.parse(body);
        if (write.revision !== saved.revision) return send({ error: 'stale' }, 409);
        writes.push(write.values); saved.values = write.values; saved.revision = `w${writes.length + 1}`;
        return send({});
      }
      if (url.pathname === '/api/projects/launcher/run' && req.method === 'POST') { chosenAtStart.push(saved.values.hands?.presetId); phase = 'running'; return send({}); }
      if (url.pathname === '/api/run/stop') { phase = 'idle'; return send({}); }
      if (url.pathname === '/api/run') return send({ log: [] });
      send({ error: `no ${url.pathname}` }, 404);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const before = structuredClone(saved.values);
  const files = await runCheck({ ...optionsFor(['handpresets', '--port', String(server.address().port), '--out', out]), holdSeconds: 2 });
  assert.deepEqual(chosenAtStart, ['p-first', 'p-second'], 'each run starts with the next listed preset, Default skipped');
  assert.deepEqual(saved.values, before, 'the app\'s saved Hands preset is put back');
  const text = fs.readFileSync(files[0], 'utf8');
  assert.match(text, /Step 5 of 5: results/);
  assert.match(text, /^First\s+page .* \| hands /m);
  assert.match(text, /^Second\s+page .* \| hands /m);
});

test('the handpresets check stops before starting the app when fewer than two Hands presets are listed', async t => {
  const server = http.createServer((req, res) => {
    const send = value => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/ping') return send({ app: 'ds-control-panel', repo: null, workspace: 'stand-in' });
    if (url.pathname === '/api/projects') return send({ projects: [{ id: 'launcher', manifest: { name: 'Launcher' } }] });
    if (url.pathname === '/api/hands/presets') return send({ presets: [{ id: 'default', name: 'Default' }, { id: 'p-first', name: 'First' }] });
    if (url.pathname === '/api/run/state') return send({ phase: 'idle', last: {} });
    if (url.pathname === '/api/run') return send({ log: [] });
    res.writeHead(500); res.end('{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const run = await runUnattended(t, ['handpresets', '--app', 'Launcher', '--port', String(server.address().port)]);
  assert.match(run.log, /Stopped: XR Build lists one Hands preset, and this check runs the app with the first two\./);
});

// The captain's ask on XR2-763 part g-wake-on-play: a check that lets the headset sleep, presses Play and reports whether it woke.
// The run log lines are the panel's own (HeadsetRunTiming through HostRunner.note, with HeadsetWake's labels), in the order a
// cable Play on a sleeping Quest writes them with XR Build Dev installed.
const wakeTiming = (label, ms) => `[panel] [Headset timing] ${label} +${ms}ms from click`;
const WOKEN_RUN = [
  '[panel] [Headset timing] click → request 41ms', wakeTiming('runner reserved', 52), `${wakeTiming('Quest connection check', 310)} (240ms)`,
  wakeTiming('headset power asleep/sleep', 702), wakeTiming('headset asleep, put-on simulated', 731), wakeTiming('headset power awake/standby', 1745),
  wakeTiming('headset power awake/running', 3760), wakeTiming('headset awake', 3760), wakeTiming('VIEW sent', 3912), wakeTiming('loaded', 6120),
  wakeTiming('proximity sensor handed back', 6305), wakeTiming('xr-requested', 6410), wakeTiming('session', 6650), wakeTiming('first immersive frame', 6801),
  '[panel] Headset app drew its first immersive frame (XR Build Dev: first immersive frame after 2.9s (0.2s since progress))',
];
// `ends`: 'before-draw' ends the run before any draw, 'during-wait' after its draw, 'after-observation' once the check has
// read the run after the wait; `firstEnds` the same for the first launch alone, so the run can be launched again. `around` wraps
// the panel's CheckIO, as watchSubsteps does.
// `served` and `dialog`: as questPanel's `served`, and the panel's dialog callbacks in place of the ones the test sets.
async function wakeCheck(t, { log = WOKEN_RUN, lane = 'XR Build Dev', ends = null, firstEnds = null, afterStop = [], panel = false, press = null, again = 0, around = io => io, served = () => {}, dialog = {} } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'pc-wake' });
  const source = path.join(root, 'projects', 'unsorted', 'launcher', 'index.html');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
  const project = { id: 'launcher', manifest: { name: 'Launcher', scripts: { dev: 'dev' } } };
  let phase = 'idle', connection, copy, id, runReads = 0, stopped = false;
  const readings = [], requests = [], receipt = { platform: 'headset', revision: 'r'.repeat(64) };
  // Each launch is a new run: its own start time, which the check tells runs apart by.
  const launches = () => requests.filter(request => request.startsWith('start')).length;
  const ending = () => firstEnds && launches() === 1 ? firstEnds : ends;
  const gone = () => ending() === 'before-draw' || ending() === 'during-wait' && runReads >= 1 || ending() === 'after-observation' && runReads >= 2;
  const server = http.createServer(async (req, res) => {
    const send = (payload, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const route = req.url;
    if (route === '/api/ping') return send({ app: 'ds-control-panel', workspace: root, projects: root });
    if (route === '/api/projects') return send({ projects: [project] });
    if (route === '/api/projects/launcher/duplicate' && req.method === 'POST') {
      id = body.folder; copy = path.join(root, 'projects/unsorted', id, 'index.html');
      fs.mkdirSync(path.dirname(copy)); fs.copyFileSync(source, copy);
      return send({ ...project, id, dir: `projects/unsorted/${id}`, canDelete: true }, 201);
    }
    if (route === '/api/projects/launcher/portable-run/platform/headset') return send({ values: {} });
    if (route === `/api/projects/${id}/portable-run`) return send({ platform: 'headset', values: {}, workingRevision: receipt.revision, receipt });
    if (route?.startsWith('/api/headset/device')) return send({ quest: route.endsWith('cable') ? { name: 'Meta Quest 3', transport: 'usb' } : null, reason: null });
    if (route === `/api/projects/${id}/headset-run` && req.method === 'POST') {
      requests.push(`start ${body.connection}`); connection = body.connection; phase = 'running';
      return send({ url: 'http://127.0.0.1:5321/' });
    }
    if (route === '/api/run/state') return send({ phase: gone() ? 'idle' : phase, projectId: id, startedMs: launches() || null });
    if (route === '/api/run') {
      const ended = gone() || phase === 'idle';
      // Only reads of the launched run count: the check reads the run while its launch request is in flight, and a loaded
      // PC can serve such a read before the launch, which made a run end one read early.
      if (connection) runReads++;
      const state = ended ? { phase: 'idle', projectId: id, startedMs: launches() || null } : { phase, projectId: id, startedMs: launches(), headset: { automatic: lane === 'XR Build Dev', frameReady: true, stage: 'immersive', frameDocument: `${connection}-doc` } };
      served(state, { project: { id } });
      return send({ state, log: stopped ? [...log, ...afterStop] : log });
    }
    if (route === '/api/run/stop-owned' && (body.projectId !== id || body.startedMs !== launches())) return send({error:'Wrong run'},409);
    if (route === (panel ? '/api/run/stop-owned' : '/api/run/stop')) { requests.push(`stop ${connection}`); phase = 'idle'; stopped = true; return send({ phase }); }
    if (route === `/api/projects/${id}/delete` && req.method === 'POST') { fs.rmSync(path.dirname(copy), { recursive: true }); return send({ deleted: id }); }
    return send({ error: `Unexpected ${req.method} ${route}` }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const waits = { ...WAKE_WAIT_S };
  t.after(() => Object.assign(WAKE_WAIT_S, waits));
  Object.assign(WAKE_WAIT_S, { asleep: 0, again });
  const out = await temporaryDirectory(t, { prefix: 'pc-wake-log' });
  const options = { ...optionsFor(['wake', '--app', 'launcher', '--port', String(server.address().port), '--out', out]), seconds: 0 };
  const [file] = await (panel ? executeCheck(await withPrepared({ ...options, id:'wake-selection', part:'cable', platform:'headset' }, true), around({
    ownedOnly: true, answer: async (_question, choices) => choices[0], reading: row => readings.push(row),
    // `press`: the person presses Next once the wait after the draw has been announced.
    ...(press ? { advance: () => ({ signal: press.signal, end() {} }), instruction: text => { if (/Take the headset off again/.test(text)) press.abort(); } } : {}),
    ...dialog,
  })) : runCheck(options))
    .catch(error => { if (!error.logged) throw error; return error.files; });
  return { readings, requests, log: fs.readFileSync(file, 'utf8'), copy };
}

test('the wake check qualifies one attempt from the first reading through the admitted page and hand-back, and reports entry and draw apart', async t => {
  const { requests, log, copy } = await wakeCheck(t);
  assert.deepEqual(requests, ['start cable', 'stop cable']);
  assert.match(log, /Leave the headset asleep: Play wakes it/);
  assert.match(log, /Step 5 of 5: results/);
  assert.match(log, /Cable: Meta Quest 3\. First power reading at Play: asleep\/sleep, which the panel read as asleep\./);
  assert.match(log, /Wake attempt: qualified\. In one attempt the headset was read as asleep, acknowledged the put-on \(a command reply, not proof it woke\), was then read as awake, one launch was sent, its page was admitted and the proximity sensor was handed back, in that order, before the check stopped the run\./);
  assert.match(log, /Page admission: the panel admitted the XR Build Dev page\./);
  assert.match(log, /Manual Enter: not needed\. The XR Build Dev page requested XR by itself\./);
  assert.match(log, /Draw: the panel confirmed an immersive draw in XR Build Dev, and the log holds a first immersive frame after the admitted page\./);
  assert.match(log, /cable: \[panel\] \[Headset timing\] headset asleep, put-on simulated \+731ms from click/);
  assert.equal(fs.existsSync(copy), true, 'the test copy is kept for the next run');
});

test('Next in Wake ends the timed survival wait, still asks the wearer and marks the reading and the survival line as moved on', async t => {
  const started = Date.now();
  const { readings, log } = await wakeCheck(t, { panel: true, press: new AbortController(), again: 600 });
  assert.ok(Date.now() - started < 20000, 'the ten-minute wait was cut short');
  assert.equal(readings.find(row => row.label === 'Wake on Play').movedOn, true);
  assert.match(log, /Survival after hand-back: moved on by the person before the wait was over, so this is not a measured survival; after a timed 10-minute wait/);
  assert.match(log, /the wearer saw the app drawing/);
});

test('the survival result gives the timed wait and the panel\'s lease, never a second sleep or a drawing app', async t => {
  const { log } = await wakeCheck(t);
  assert.match(log, /After the 0-minute wait the panel shows the run running with its frame lease current; the check does not know whether the headset slept\./);
  assert.match(log, /Survival after hand-back: after a timed 0-minute wait with the app open \(the check does not know whether the headset slept again\), the panel's run was running and its frame lease was current \(the page still renewed it; this is not a view of the headset\); no wearer answered\./);
  assert.doesNotMatch(log, /slept again the panel|still drawing/);
});

test('the wake check does not claim a wake when the headset was never read as asleep, and reports a Meta Browser Enter as manual', async t => {
  const { log } = await wakeCheck(t, { lane: 'Meta Browser', log: [wakeTiming('headset power awake/running', 702), wakeTiming('VIEW sent', 760),
    wakeTiming('manual page ready', 2900), wakeTiming('first immersive frame', 9400)] });
  assert.match(log, /First power reading at Play: awake\/running\./);
  assert.match(log, /Wake attempt: not exercised: the panel did not read the headset as asleep at Play, so there was nothing to wake\./);
  assert.match(log, /Manual Enter: needed\. The Meta Browser page waited for Enter, so Play alone did not enter XR\./);
  assert.match(log, /Survival \(Play took no proximity sensor\): /);
});

// XR2-1204: a hand-back the panel logged as failed is the Wake test's own result broken, so the run fails with it.
test('a hand-back the panel logged as failed after the admitted page fails the wake run', async t => {
  let faults = null;
  const failed = WOKEN_RUN.map(line => line.replace('proximity sensor handed back', 'proximity hand-back failed'));
  const { log } = await wakeCheck(t, { log: failed, panel: true, dialog: { measurements: outcome => { faults = outcome.faults; } } });
  assert.match(log, /Wake attempt: not qualified: the hand-back after the admitted page failed\./);
  assert.deepEqual(faults, ['Proximity hand-back failed.']);
});

// XR2-1238: the wearer who sees the app no longer drawing after the wait has seen the survival this test asks about fail, so the
// run fails with it.
test('a wearer who sees the app no longer drawing after the survival wait fails the wake run', async t => {
  let faults = null;
  const answer = async (question, choices) => /still draw/.test(question) ? 'No' : choices[0];
  const { readings, log } = await wakeCheck(t, { panel: true, dialog: { answer, measurements: outcome => { faults = outcome.faults; } } });
  assert.match(log, /the wearer saw it not drawing/);
  assert.equal(readings.find(row => row.label === 'Wake on Play').wearer, false);
  assert.deepEqual(faults, ['App stopped drawing after the wait.']);
});

test('a hand-back that only the check\'s own Stop caused does not qualify the attempt', async t => {
  const { log } = await wakeCheck(t, { log: WOKEN_RUN.filter(line => !line.includes('proximity sensor handed back')), afterStop: [wakeTiming('proximity sensor handed back', 9210)] });
  assert.match(log, /Wake attempt: not qualified: no hand-back followed the admitted page before the check stopped the run; the sensor was handed back only once the check stopped the run\./);
  assert.match(log, /Survival \(no hand-back was logged before the observation\): /);
});

test('a run that ends during the survival wait gives an explicit not-measured result', async t => {
  const { log } = await wakeCheck(t, { ends: 'during-wait' });
  assert.match(log, /Survival after hand-back: not measured: the run ended \(idle\) by the end of the 0-minute wait, before the observation\./);
});

test('a run that ends after the survival observation keeps that observation and says when it ended', async t => {
  const { log } = await wakeCheck(t, { ends: 'after-observation' });
  assert.match(log, /Survival after hand-back: after a timed 0-minute wait .*the panel's run was running and its frame lease was current .*; no wearer answered; the run ended later \(idle\), after this observation\./);
  assert.match(log, /Wake attempt: qualified\./);
});

test('a cable run that ends before a draw stops the check with the attempt unqualified and survival not measured', async t => {
  const { requests, log } = await wakeCheck(t, { ends: 'before-draw', log: WOKEN_RUN.slice(0, WOKEN_RUN.indexOf(wakeTiming('loaded', 6120))) });
  assert.deepEqual(requests, ['start cable']);
  assert.match(log, /Stopped: Cable failed: Dev server did not confirm an immersive draw over cable\. Results so far: /);
  assert.match(log, /Wake attempt: not qualified: no page was admitted after the awake reading\./);
  assert.match(log, /Page admission: no admitted page was logged\./);
  assert.match(log, /Survival after hand-back: not measured: the check stopped before the survival wait\./);
});

// Debug Test and the CLI must qualify the same logged attempt, including a hand-back that only Stop caused.
test('the selected cable part records an ordered wake and keeps the wearer answer when the run ends later', async t => {
  const { readings, log } = await wakeCheck(t, { panel: true, ends: 'after-observation' });
  assert.deepEqual(readings.find(row => row.label === 'Wake on Play'), {
    label: 'Wake on Play', lane: 'XR Build Dev', asleep: true, woke: true, handedBack: true,
    page: 'XR Build Dev', entry: 'automatic', drew: true, lease: true, wearer: true,
  });
  assert.match(log, /the wearer saw the app drawing; the run ended later \(idle\), after this observation/);
});

test('the selected cable part does not credit Play with the hand-back caused by its own Stop', async t => {
  const { readings, requests } = await wakeCheck(t, { panel: true,
    log: WOKEN_RUN.filter(line => !line.includes('proximity sensor handed back')), afterStop: [wakeTiming('proximity sensor handed back', 9210)] });
  assert.deepEqual(requests, ['start cable','stop cable']);
  const observation = readings.find(row => row.label === 'Wake on Play');
  assert.equal(observation.woke, false);
  assert.equal(observation.handedBack, false);
});

// XR2-984 found that Hand appearance (handlook) looked up workspace Hands presets named Meta OS, Skeleton and Off, which
// nothing creates, so it stopped at its first step. It must run the copy with the preset the app's Headset Hands tab shows.
// A headset run then showed its first question before the launch, so the wearer saw only the Quest's own hands and no
// app. Every question must follow its part's launch, and the Quest menu opened over the running app must not fail the step.
// `presets`: GET /api/hands/presets as the panel answers it; `chosen`: the source app's saved Headset Hands choice;
// `around`: wraps the panel's CheckIO, as watchSubsteps does; `fallback`: the browser has no mixed reality, so a run saved in
// MR draws in VR and the panel says so as its run state does. `meshes`: the presets that draw a hand mesh, as GET
// /api/hands/postprocessing answers for each; every other preset draws only a skeleton. `answer`: the wearer's answer.
async function handlookCheck(t, { presets, chosen, around = io => io, fallback = false, meshes = [], answer = (question, choices) => choices[0] }) {
  const root = await temporaryDirectory(t, { prefix: 'pc-handlook' });
  const source = path.join(root, 'projects', 'unsorted', 'launcher', 'index.html');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
  const project = { id: 'launcher', manifest: { name: 'Launcher', scripts: { dev: 'dev' } } };
  const headset = { general: { mode: 'mr', inputs: ['hand', 'controller'] }, ...(chosen ? { hands: { presetId: chosen } } : {}) };
  let phase = 'idle', startedMs = 0, copy, id, saved = { values: {}, revision: 'w0' }, menu = false, appearance = 'mr', change = null;
  // `events`: each part begun, each launch request and each question, in the order the panel saw them.
  const launches = [], readings = [], events = [], outcomes = [];
  const server = http.createServer(async (req, res) => {
    const send = (payload, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const route = req.url;
    if (route === '/api/ping') return send({ app: 'ds-control-panel', workspace: root, projects: root });
    if (route === '/api/projects') return send({ projects: [project] });
    if (route === '/api/hands/presets') return send({ presets, selected: 'default', revision: 'h1' });
    if (route?.startsWith('/api/hands/postprocessing?presetId=')) {
      const mesh = meshes.includes(decodeURIComponent(route.split('=')[1]));
      return send({ choice: { version: 1, selected: mesh ? { owner: 'bundled:meshes', id: 'skin' } : null, settings: {} } });
    }
    if (route === '/api/projects/launcher/portable-run/platform/headset') return send({ values: headset });
    if (route === '/api/projects/launcher/duplicate' && req.method === 'POST') {
      id = body.folder; copy = path.join(root, 'projects/unsorted', id, 'index.html');
      fs.mkdirSync(path.dirname(copy)); fs.copyFileSync(source, copy);
      return send({ ...project, id, dir: `projects/unsorted/${id}`, canDelete: true }, 201);
    }
    if (route === `/api/projects/${id}/portable-run` && req.method === 'GET') return send({ platform: 'headset', workingRevision: saved.revision, receipt: { platform: 'headset', revision: saved.revision }, values: saved.values });
    if (route === `/api/projects/${id}/portable-run` && req.method === 'PUT') {
      if (body.revision !== saved.revision) return send({ error: 'stale' }, 409);
      saved = { values: body.values, revision: `${saved.revision}+` }; return send({});
    }
    if (route?.startsWith('/api/headset/device')) return send({ quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null });
    if (route === `/api/projects/${id}/headset-run` && req.method === 'POST') {
      launches.push(structuredClone(saved.values)); events.push('launch'); phase = 'running'; startedMs++; appearance = 'mr'; change = null;
      return send({ url: 'http://127.0.0.1:5321/' });
    }
    if (route === `/api/projects/${id}/runtime-settings` && req.method === 'GET') return send({ headset: { modeGeneration: 'session-output', confirmedMode: { document: `document-${startedMs}`, requestId: change?.requestId } } });
    if (route === `/api/projects/${id}/runtime-settings` && req.method === 'PUT') {
      change = body.headset.mode; appearance = change.mode; events.push(`switch:${appearance}`); return send({});
    }
    if (route === '/api/run/state') return send({ phase, projectId: id, startedMs, headset: { frameReady: true, frameDocument: `document-${startedMs}`, mode: change } });
    // From the reference question over the running app until the next question, the frame lease reads lapsed the way
    // the panel shows a lease the page has not renewed: frameReady false and no frame document.
    if (route === '/api/run') return send({ state: { phase, projectId: id, startedMs, headset: { automatic: true, stage: 'immersive', ...(fallback && saved.values.general?.mode === 'mr' ? { mrFallback: true } : {}),
      ...(menu ? { frameReady: false } : { frameReady: true, frameDocument: `document-${startedMs}` }) } }, log: [] });
    if (route === '/api/run/stop-owned' && body.projectId === id && body.startedMs === startedMs) { phase = 'idle'; return send({ phase }); }
    if (route === `/api/projects/${id}/delete` && req.method === 'POST') { fs.rmSync(path.dirname(copy), { recursive: true }); return send({ deleted: id }); }
    return send({ error: `Unexpected ${req.method} ${route}` }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const out = await temporaryDirectory(t, { prefix: 'pc-handlook-log' });
  const options = optionsFor(['handlook', '--app', 'launcher', '--port', String(server.address().port), '--out', out]);
  await executeCheck(await withPrepared({ ...options, seconds: 0, id: 'handlook-selection', part: 'all', platform: 'headset' }, true), around({
    ownedOnly: true, part: part => events.push(`part:${part}`), reading: row => readings.push(row), measurements: outcome => outcomes.push(outcome),
    answer: async (question, choices) => { assert.equal(appearance, 'mr', 'wearer questions always follow a return to MR'); events.push(question); menu = question === APPEARANCE.metaHands && phase === 'running'; return answer(question, choices); },
  }));
  const questions = events.filter(event => event !== 'launch' && !event.startsWith('part:') && !event.startsWith('switch:'));
  return { launches, readings, events, questions, copy, outcomes };
}

// XR2-1238: MR that fell back to VR, because the browser has no mixed reality, is no reading of MR: Hand appearance asks no MR
// question and marks that reading skipped, so the run reads incomplete, as Headset VR and MR reads the same fallback, not failed.
test('Hand appearance marks MR that fell back to VR skipped and asks it nothing, instead of stopping', async t => {
  const run = await handlookCheck(t, { presets: [{ id: 'default', name: 'Default' }], fallback: true });
  assert.deepEqual(run.readings.map(row => [row.mode, row.skipped ?? false]), [['vr', true], ['vr', true]]);
  assert.ok(!run.questions.some(question => /\bMR\b/.test(question)), run.questions.join('\n'));
  assert.ok(fs.existsSync(run.copy), 'the test copy is kept for the next run');
});

test('Hand appearance runs in VR and MR with the Hands preset the app\'s Headset Hands tab shows, logs its name and asks only once the app is open', async t => {
  const none = await handlookCheck(t, { presets: [{ id: 'default', name: 'Default' }], meshes: ['default'] });
  assert.deepEqual(none.launches.map(values => values.general), [{ mode: 'mr', inputs: ['hand'] }, { mode: 'mr', inputs: ['hand'] }]);
  assert.deepEqual(none.launches.map(values => values.hands), [undefined, undefined], 'no preset is named, so the run uses the base default');
  assert.deepEqual(none.readings.map(row => [row.mode, row.presetName]), [['vr', 'Default'], ['mr', 'Default']]);
  assert.ok(fs.existsSync(none.copy), 'the test copy is kept for the next run');
  assert.deepEqual(none.events, ['vr', 'mr'].flatMap(part => [`part:${part}`, 'launch', ...(part === 'vr' ? ['switch:vr', 'switch:mr'] : []), APPEARANCE.metaHands, APPEARANCE.wrist, APPEARANCE.fingers,
    APPEARANCE.touch('left'), APPEARANCE.touch('right')]),
  'each part launches the app before its first question, and a lapsed lease while the Quest menu is open does not end the step');
  assert.deepEqual(none.outcomes.flatMap(outcome => outcome.missing ?? []), []);

  const listed = [{ id: 'default', name: 'Default' }, { id: 'p-studio', name: 'Studio' }, { id: 'p-lab', name: 'Lab' }];
  const first = await handlookCheck(t, { presets: listed });
  assert.deepEqual(first.launches.map(values => values.hands), [undefined, undefined]);
  assert.deepEqual(first.readings.map(row => row.presetName), ['Studio', 'Studio'], 'with no choice saved, the run uses the first listed preset');

  const picked = await handlookCheck(t, { presets: listed, chosen: 'p-lab' });
  assert.deepEqual(picked.launches.map(values => values.hands), [{ presetId: 'p-lab' }, { presetId: 'p-lab' }]);
  assert.deepEqual(picked.readings.map(row => row.presetName), ['Lab', 'Lab']);
});

// XR2-993: a headset test that waits for the app's first immersive frame said "Opening the prepared app" from launch to the frame
// and showed the same general reason when the launch ended. The dialog must say what the person does or what the panel waits for,
// show the panel's own failure reason, and let the person end the wait with Next.
// `states`: what GET /api/run answers, one entry per poll, the last repeated; `launch`: how XR Build Dev's headset-run request ends;
// `seconds`: how long a step holds, as Debug Tests passes it; `again`: the states of every launch after the first.
// `served(state, run)`: sees each GET /api/run answer before it is sent, with the run headsetWaitText reads it for.
async function questPanel(t, { states, again = states, launch, check = 'inputs', part = 'hands', seconds = null, device = { quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null }, served = () => {} }) {
  const root = await temporaryDirectory(t, { prefix: 'pc-quest-wait' });
  const source = path.join(root, 'projects', 'unsorted', 'launcher', 'index.html');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
  const project = { id: 'launcher', manifest: { name: 'Launcher', scripts: { dev: 'dev' } } };
  let id, copy, saved = { values: {}, revision: 'w0' }, polls = 0, stopped = false, launched = false, launches = 0, release = () => {}, mode = null;
  let open = new Promise(resolve => { release = resolve; });
  const sockets = new Set();
  const server = http.createServer(async (req, res) => {
    const send = (payload, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const route = req.url;
    if (route === '/api/ping') return send({ app: 'ds-control-panel', workspace: root, projects: root });
    if (route === '/api/projects') return send({ projects: [project] });
    if (route === '/api/hands/presets') return send({ presets: [], selected: 'default', revision: 'h1' });
    if (route === '/api/projects/launcher/portable-run/platform/headset') return send({ values: { general: { mode: 'mr', inputs: ['hand', 'controller'] } } });
    if (route === '/api/projects/launcher/duplicate' && req.method === 'POST') {
      id = body.folder; copy = path.join(root, 'projects/unsorted', id, 'index.html');
      fs.mkdirSync(path.dirname(copy)); fs.copyFileSync(source, copy);
      return send({ ...project, id, dir: `projects/unsorted/${id}`, canDelete: true }, 201);
    }
    if (route === `/api/projects/${id}/portable-run` && req.method === 'GET') return send({ platform: 'headset', workingRevision: saved.revision, receipt: { platform: 'headset', revision: saved.revision }, values: saved.values });
    if (route === `/api/projects/${id}/portable-run` && req.method === 'PUT') { saved = { values: body.values, revision: `${saved.revision}+` }; return send({}); }
    if (route?.startsWith('/api/headset/device')) return send(device);
    if (route === `/api/projects/${id}/headset-run` && req.method === 'POST') {
      // A launch after Stop (the test's next part) goes through the same run states again.
      if (stopped) { stopped = false; polls = 0; open = new Promise(resolve => { release = resolve; }); }
      launched = true; launches++; mode = null;
      if (launch === 'open-until-frame') { await open; return send({ url: 'http://127.0.0.1:5321/' }); }
      return send({ url: 'http://127.0.0.1:5321/' });
    }
    const shown = launches > 1 ? again : states;
    const snapshot = () => (stopped ? { phase: 'idle' } : shown[Math.min(polls, shown.length - 1)]);
    if (route === '/api/run/state') {
      const state = launched ? snapshot() : { phase: 'idle' };
      return send({ projectId: id, startedMs: 1, ...state, ...(mode && state.headset ? { headset: { ...state.headset, mode } } : {}) });
    }
    if (route === '/api/run') {
      const now = snapshot(); polls++;
      if (polls >= shown.length) release();
      const state = { projectId: id, startedMs: 1, ...now };
      served(state, { project: { id } });
      return send({ state, log: [] });
    }
    if (route === `/api/projects/${id}/runtime-settings`) {
      const document = snapshot().headset?.frameDocument;
      if (req.method === 'GET') return send({ headset: { modeGeneration: 'session-output', confirmedMode: { document, requestId: mode?.requestId } } });
      mode = body.headset.mode;
      return send({});
    }
    if (route === '/api/run/stop-owned' && body.projectId === id) { stopped = true; release(); return send({ phase: 'idle' }); }
    if (route === `/api/projects/${id}/delete` && req.method === 'POST') { fs.rmSync(path.dirname(copy), { recursive: true }); return send({ deleted: id }); }
    return send({ error: `Unexpected ${req.method} ${route}` }, 404);
  });
  server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { for (const socket of sockets) socket.destroy(); server.close(resolve); }));
  const out = await temporaryDirectory(t, { prefix: 'pc-quest-wait-log' });
  // A Debug Tests-only check is not on the console, so its options are what the panel passes.
  const port = String(server.address().port), options = ['eyes', 'webxr-hands', 'pointer-input', 'voice-microphone'].includes(check) || seconds !== null ? { check, part, app: 'launcher', port: Number(port), out, render: null, tracking: null, step: null, seconds }
    : optionsFor([check, '--part', part, '--app', 'launcher', '--port', port, '--out', out]);
  return { run: async io => executeCheck(await withPrepared({ ...options, id: 'quest-wait', part, platform: 'headset' }, true), { ownedOnly: true, ...io }) };
}
const QUEST_OPENING = { phase: 'starting', headset: { stage: 'opening', pageLoaded: false, frameReady: false, automatic: true } };
const QUEST_LOADED = { phase: 'running', headset: { stage: 'opening', pageLoaded: true, frameReady: false, automatic: true } };
const QUEST_DRAWN = { phase: 'running', headset: { stage: 'immersive', pageLoaded: true, frameReady: true, automatic: true, frameDocument: 'document-1', inputs: { hands: 1, controllers: 0, tracked: 0 }, diagnostic: 'diagnostic:7:atxx:realistic:loaded:1:12' } };

test('while XR Build Dev has not drawn, the dialog names each stage, ending with the app open and the headset to put on', async t => {
  const panel = await questPanel(t, { launch: 'open-until-frame', states: [{ phase: 'idle' }, { phase: 'starting' }, QUEST_OPENING, QUEST_LOADED, QUEST_DRAWN] });
  const said = [], displayed = [], questions = [];
  await panel.run({ instruction: (text, _preparation, display) => { said.push(text); if (display) displayed.push(display); }, answer: async (question, choices) => { questions.push(question); return choices[0]; }, reading: () => {} });
  const at = pattern => said.findIndex(text => pattern.test(text));
  assert.ok(at(/^Preparing the app$/) >= 0, said.join(' | '));
  assert.ok(at(/^Starting the app$/) > at(/^Preparing the app$/));
  assert.ok(at(/^Opening the app on the headset$/) > at(/^Starting the app$/));
  assert.ok(at(/^Put on the headset$/) > at(/^Opening the app on the headset$/));
  assert.deepEqual(displayed.slice(0, 5), ['Preparing the app', 'Starting the app', 'Opening the app on the headset', 'Put on the headset', 'Input: Hands only']);
  assert.equal(questions.length, 1);
});

// A headset test said each of these wait stages as a numbered step, so a full run's log read like "Step 14 of 8" and its reader could
// not tell how far the test got. Every launch of a full run passes through them here, and the log must still end on its own total.
test('a full headset test run logs every wait stage without a step number and ends on Step N of N: results', async t => {
  const stages = [/Preparing the app(?=\r?$)/, /Starting the app(?=\r?$)/, /Opening the app on the headset(?=\r?$)/, /Put on the headset(?=\r?$)/];
  for (const check of ['handlook', 'inputs']) {
    const panel = await questPanel(t, { launch: 'open-until-frame', check, part: 'all', seconds: check === 'handlook' ? 0 : null, states: [{ phase: 'idle' }, { phase: 'starting' }, QUEST_OPENING, QUEST_LOADED, QUEST_DRAWN] });
    const [file] = await panel.run({ instruction: () => {}, answer: async (question, choices) => choices[0], reading: () => {} });
    const log = fs.readFileSync(file, 'utf8');
    const steps = log.match(/Step \d+ of \d+: .*/g) ?? [];
    assert.match(steps.at(-1) ?? '', /^Step (\d+) of \1: results\r?$/, `${check}: ${steps.at(-1)}`);
    for (const stage of stages) {
      assert.match(log, new RegExp(`^\\[\\d\\d:\\d\\d:\\d\\d\\] ${stage.source}`, 'm'), `${check}: the log names the stage ${stage.source}`);
      assert.ok(!steps.some(step => stage.test(step)), `${check}: ${stage.source} is not a numbered step`);
    }
  }
});

// Headset stereo photos logged "Step 12 of 11": its total still counted two live switches on each link where it makes four.
// Every numbered line of a full run must carry one total, and the count must end on it.
test('a full Headset stereo photos run numbers its steps against one total and ends on Step N of N: results', async t => {
  const switchable = { ...QUEST_DRAWN, headset: { ...QUEST_DRAWN.headset, modeAvailable: true } };
  const panel = await questPanel(t, { launch: 'immediate', check: 'eyes', part: 'all', seconds: 1, states: [switchable] });
  const [file] = await panel.run({ instruction: () => {}, answer: async (question, choices) => choices[0], reading: () => {} });
  const steps = [...fs.readFileSync(file, 'utf8').matchAll(/Step (\d+) of (\d+): (.*)/g)];
  assert.deepEqual(new Set(steps.map(step => step[2])), new Set(['13']), steps.map(step => step[0]).join(' | '));
  assert.deepEqual(steps.map(step => Number(step[1])), Array.from({ length: 13 }, (_, i) => i + 1));
  assert.equal(steps.at(-1)[3].trim(), 'results');
});

test('when the launch ends, the recovery question shows the panel\'s own reason, not the general one', async t => {
  const reason = 'XR Build Dev could not start immersive mode (XR Build Dev stopped making startup progress). Quest is offline.';
  const panel = await questPanel(t, { launch: 'immediate', states: [QUEST_OPENING, { phase: 'idle', warning: reason }] });
  const asked = [];
  await assert.rejects(panel.run({ instruction: () => {}, recover: async text => { asked.push(text); return false; }, answer: async () => 'x', reading: () => {} }), error => error.message === reason);
  assert.deepEqual(asked, [reason]);
});

test('Next ends the wait before a frame: the step still asks its questions and its reading is marked moved on with what is missing', async t => {
  const panel = await questPanel(t, { launch: 'open-until-frame', states: [{ phase: 'idle' }, QUEST_OPENING, QUEST_LOADED, QUEST_LOADED, QUEST_LOADED, QUEST_LOADED, QUEST_LOADED] });
  const press = new AbortController(), questions = [], readings = [];
  await panel.run({
    instruction: text => { if (/Put on the headset/.test(text)) press.abort(); },
    advance: () => ({ signal: press.signal, end() {} }),
    answer: async (question, choices) => { questions.push(question); return choices[0]; },
    reading: row => readings.push(row),
  });
  assert.deepEqual(questions, ['Raise your hands, then press a controller trigger. Did only the hands work?']);
  assert.equal(readings.length, 1);
  assert.equal(readings[0].movedOn, true);
  assert.equal(readings[0].document, null);
  assert.equal(readings[0].hands, null);
  assert.equal(readings[0].diagnostic, null);
});

// Nothing measures after an answer any more (XR2-1282): Next pressed once the app draws still asks the question and keeps
// the readings taken while it shows.
test('Next once the app draws keeps the readings taken while the question shows and still marks the step moved on', async t => {
  const panel = await questPanel(t, { launch: 'immediate', states: [QUEST_DRAWN] });
  const press = new AbortController(), readings = [];
  await panel.run({
    instruction: text => { if (/^Input: Hands only$/.test(text)) press.abort(); },
    advance: () => ({ signal: press.signal, end() {} }),
    answer: async (question, choices) => choices[0], reading: row => readings.push(row),
  });
  assert.equal(readings[0].movedOn, true);
  assert.equal(readings[0].hands, 1);
});

// XR2-1005: the same Next for every other headset test that waits, from the shared helper and wait code. The person presses it
// (the stand-in's pressed signal) while the app has not drawn, or while the step measures; the step goes on and its report says so.
const pressOn = (press, pattern) => text => { if (pattern.test(text)) press.abort(); };
const holdOf = press => () => ({ signal: press.signal, end() {} });
const WAITING = [{ phase: 'idle' }, QUEST_OPENING, QUEST_LOADED, QUEST_LOADED, QUEST_LOADED, QUEST_LOADED];

test('Next in Render before a frame goes on with the readback missing and the report line saying so', async t => {
  const panel = await questPanel(t, { launch: 'open-until-frame', states: WAITING, check: 'render', part: partsFor('render')[0].id });
  const press = new AbortController(), readings = [];
  const [file] = await panel.run({ instruction: pressOn(press, /^Put on the headset$/), advance: holdOf(press), reading: row => readings.push(row) });
  assert.deepEqual(readings, [{ label: 'Rendering', movedOn: true }]);
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, /Defaults .*: moved on by the person, so this is not a measured result\. Readbacks missing: the startup readback and every live change\./);
  assert.match(log, /Start stages over cable \(moved on before the first drawn frame\): preparing the copy [\d.]+ s/);
});

test('Next in Mode after the first frame skips the hold but still reads the session and marks it moved on', async t => {
  const panel = await questPanel(t, { launch: 'immediate', states: [QUEST_DRAWN], check: 'mode', part: 'cable-xr-dev' });
  const press = new AbortController(), readings = [], started = Date.now();
  const [file] = await panel.run({ instruction: pressOn(press, /^Put on the headset$/), advance: holdOf(press), reading: row => readings.push(row) });
  assert.ok(Date.now() - started < 8000, 'Next skipped the full hold');
  assert.deepEqual(readings, [{ label: 'Output', lane: 'XR Build Dev', mode: 'mr', document: 'document-1', modeAvailable: false, link: 'cable', server: 'dev', movedOn: true }]);
  assert.match(fs.readFileSync(file, 'utf8'), /Cable · XR Build Dev · Dev server: moved on by the person, so this is not a measured result\.\r?\n\s+Cable · XR Build Dev · Dev server: XR Build Dev/);
});

// XR2-963: a lane the Quest cannot run is skipped and named in the log, never counted as a pass, and no app is started for it.
for (const [name, device, reason] of [
  ['a cable with no Quest answering', { quest: null, reason: 'No Quest answered over the cable.' }, /Cable · XR Build Dev · Dev server: skipped, No Quest answered over the cable\./],
  ['XR Build Dev removed from the Quest', { quest: { name: 'Meta Quest 3', transport: 'usb' }, runtime: { installed: false } }, /Cable · XR Build Dev · Dev server: skipped, XR Build Dev is not installed on this Quest/],
]) test(`Headset VR and MR skips ${name} and says why`, async t => {
  const panel = await questPanel(t, { launch: 'immediate', states: [{ phase: 'idle' }], check: 'mode', part: 'cable-xr-dev', device });
  const readings = [];
  const [file] = await panel.run({ instruction: () => {}, reading: row => readings.push(row) });
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, reason);
  assert.match(log, /Lanes measured: 0 of 1 begun\. Skipped, not passed: /);
  assert.deepEqual(readings, [{ label: 'Output', skipped: true, link: 'cable', server: 'dev' }]);
});

// XR2-980: Headset stereo photos reuses the lane, so a Wi-Fi lane with no Quest is skipped and named, no photo is asked for and the marker meta is removed again.
test('Headset stereo photos skips Wi-Fi with no Quest answering, names it and leaves the page source as it found it', async t => {
  const panel = await questPanel(t, { launch: 'immediate', states: [{ phase: 'idle' }], check: 'eyes', part: 'wifi', device: { quest: null, reason: 'No Quest answered over Wi-Fi.' } });
  const [file] = await panel.run({ instruction: () => {}, reading: () => {} });
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, /Wi-Fi · XR Build Dev · Dev server: skipped, No Quest answered over Wi-Fi\./);
  // The summary's wording is owned by eyes-check.test.mjs; this test owns only that no photo was taken and the lane is skipped.
  assert.match(log, /Photos: 0 taken, [^\n]*\. Skipped, not passed: Wi-Fi · XR Build Dev · Dev server\./);
});

test('Next in App launch before the app draws marks the step moved on instead of confirming a new run', async t => {
  const panel = await questPanel(t, { launch: 'open-until-frame', states: WAITING, check: 'launch', part: 'open' });
  const press = new AbortController(), readings = [];
  const [file] = await panel.run({ instruction: pressOn(press, /^Put on the headset$/), advance: holdOf(press), reading: row => readings.push(row) });
  assert.deepEqual(readings, [{ label: 'Open', document: 'null', movedOn: true }]);
  assert.match(fs.readFileSync(file, 'utf8'), /Open app: moved on by the person before the new headset run was confirmed\./);
});

test('Next in the Headset test before the first draw ends the wait, still stops the run and records the step as moved on', async t => {
  const panel = await questPanel(t, { launch: 'open-until-frame', states: WAITING, check: 'headset', part: 'cable' });
  const press = new AbortController(), readings = [];
  const [file] = await panel.run({ instruction: pressOn(press, /^Put on the headset$/), advance: holdOf(press), reading: row => readings.push(row) });
  assert.deepEqual(readings, [{ label: 'Initial draw', lane: null, movedOn: true }]);
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, /Cable: Meta Quest 3 moved on by the person before startup, reload and Stop were all confirmed\./);
  assert.match(log, /Start stages over cable \(moved on before the first drawn frame\)/);
});

// The Debug dialog's substep dots (substeps.mjs): one dot per question or instruction to act on, counted from what each test
// really runs, never growing, moving back or passing over one the run cannot skip. Each test below goes through its real
// sequence with a stand-in panel and answers, and the counts are the questions and instructions of docs/pc-checks.md.
const answerFirst = async (_question, choices) => choices[0];
test('Headset Hands and Controllers reaches each step\'s substeps in order: its start and each question', async t => {
  const panel = await questPanel(t, { launch: 'immediate', check: 'inputs', part: 'all', states: [QUEST_DRAWN] });
  const watch = watchSubsteps('inputs', { platform: 'headset' }, { answer: answerFirst, reading: () => {} });
  await panel.run(watch.io);
  // Hands only: start, one question. Controllers only: start, then per Controller Style two questions. Both: start, then two
  // questions. Each is read while it shows, so no step measures after an answer.
  assert.deepEqual(watch.verify(), [{ part: 'hands', count: 2, reached: 2 }, { part: 'controllers', count: 7, reached: 7 }, { part: 'both', count: 3, reached: 3 }]);
});

test('Headset VR and MR asks in MR, switches to VR and back, and reaches each substep in order', async t => {
  const drawn = { ...QUEST_DRAWN, headset: { ...QUEST_DRAWN.headset, modeAvailable: true } };
  const panel = await questPanel(t, { launch: 'immediate', check: 'mode', part: 'all', seconds: 0, states: [drawn] });
  const watch = watchSubsteps('mode', { platform: 'headset' }, { answer: answerFirst, reading: () => {} });
  await panel.run(watch.io);
  assert.deepEqual(watch.verify(), [{ part: 'cable-xr-dev', count: 5, reached: 5 }]);
  assert.deepEqual(watch.positions('cable-xr-dev'), [0, 1, 2, 3, 4]);
});

test('Hand appearance reaches each mode\'s substeps in order: a mesh preset\'s Meta hands and four questions, a skeleton preset\'s three', async t => {
  let watch;
  await handlookCheck(t, { presets: [{ id: 'default', name: 'Default' }], meshes: ['default'], around: io => (watch = watchSubsteps('handlook', { platform: 'headset' }, io)).io });
  assert.deepEqual(watch.verify(), [{ part: 'vr', count: 5, reached: 5 }, { part: 'mr', count: 5, reached: 5 }]);
  await handlookCheck(t, { presets: [{ id: 'default', name: 'Default' }], around: io => (watch = watchSubsteps('handlook', { platform: 'headset' }, io)).io });
  assert.deepEqual(watch.verify(), [{ part: 'vr', count: 3, reached: 3 }, { part: 'mr', count: 3, reached: 3 }]);
});

// The captain ran Hand appearance with UI Kit, whose Hands preset draws a skeleton, and was asked to compare skin and a wrist
// edge it cannot draw. A skeleton preset must be asked only whether its bones follow the fingers, the rest recorded as not
// applicable so the run still ends done; and Meta hands the wearer could not see must leave the comparison missing.
test('Hand appearance asks a skeleton preset only about its bones and a touch, and leaves the comparison missing without the Meta hands', async t => {
  const listed = [{ id: 'default', name: 'Default' }, { id: 'p-skeleton', name: 'Skeleton' }, { id: 'p-skin', name: 'Skin' }];
  const skeleton = await handlookCheck(t, { presets: listed, chosen: 'p-skeleton', meshes: ['p-skin'] });
  assert.deepEqual(skeleton.questions, ['vr', 'mr'].flatMap(() => [APPEARANCE.skeleton, APPEARANCE.touch('left'), APPEARANCE.touch('right')]));
  assert.deepEqual(skeleton.outcomes.flatMap(outcome => outcome.missing ?? []), []);
  assert.deepEqual(skeleton.outcomes.flatMap(outcome => outcome.results.map(result => JSON.parse(result).notApplicable)), [['Meta hands', 'Wrist edge'], ['Meta hands', 'Wrist edge']]);

  const unseen = await handlookCheck(t, { presets: listed, chosen: 'p-skin', meshes: ['p-skin'], answer: (question, choices) => question === APPEARANCE.metaHands ? 'No' : choices[0] });
  assert.deepEqual(unseen.questions, ['vr', 'mr'].flatMap(() => [APPEARANCE.metaHands, APPEARANCE.touch('left'), APPEARANCE.touch('right')]));
  assert.deepEqual(unseen.outcomes.flatMap(outcome => outcome.missing ?? []), [{ part: 'vr', text: 'VR: the Meta hands were not seen, so nothing was compared.' }, { part: 'mr', text: 'MR: the Meta hands were not seen, so nothing was compared.' }]);
});

test('a relaunch of Hand appearance keeps the question about the Quest\'s own hands done, since the relaunch does not ask it again', async t => {
  const reason = 'XR Build Dev could not start immersive mode (XR Build Dev stopped making startup progress). Quest is offline.';
  const panel = await questPanel(t, { launch: 'immediate', check: 'handlook', part: 'vr', seconds: 0, states: [QUEST_OPENING, { phase: 'idle', warning: reason }], again: [QUEST_DRAWN] });
  const relaunches = [];
  const watch = watchSubsteps('handlook', { platform: 'headset' }, { answer: answerFirst, recover: async text => relaunches.push(text) > 0, reading: () => {} });
  await panel.run(watch.io);
  assert.deepEqual(relaunches, [reason]);
  assert.deepEqual(watch.verify(), [{ part: 'vr', count: 5, reached: 5 }]);
  assert.deepEqual(watch.positions('vr'), [0, 1, 2, 3, 4]);
});

test('Wake on a sleeping Quest reaches its substeps in order: taking the headset off, its dark screen, the draw, then putting it on', async t => {
  let watch;
  await wakeCheck(t, { panel: true, around: io => (watch = watchSubsteps('wake', { platform: 'headset' }, io)).io });
  assert.deepEqual(watch.verify(), [{ part: 'cable', count: 4, reached: 4 }]);
});

test('a relaunch of Wake on a sleeping Quest takes its dots back to taking the headset off, which the relaunch asks again', async t => {
  let watch, relaunches = 0;
  await wakeCheck(t, { panel: true, firstEnds: 'before-draw', around: io => (watch = watchSubsteps('wake', { platform: 'headset' }, { ...io, recover: async () => ++relaunches > 0 })).io });
  assert.equal(relaunches, 1);
  assert.deepEqual(watch.verify(), [{ part: 'cable', count: 4, reached: 4 }]);
  assert.deepEqual(watch.positions('cable'), [0, 1, 0, 1, 2, 3]);
});

test('Pointer and Input reaches each step\'s substeps in order: its start, then the question after each live change', async t => {
  let watch;
  await liveCheck(t, { around: io => (watch = watchSubsteps('pointer-input', { platform: 'headset' }, io)).io });
  assert.deepEqual(watch.verify(), [{ part: 'models', count: 6, reached: 6 }, { part: 'pointer', count: 21, reached: 21 }, { part: 'input', count: 6, reached: 6 }]);
});

test('Headset stereo photos starts in MR and skips captures that need switches this Quest cannot make', async t => {
  const panel = await questPanel(t, { launch: 'immediate', check: 'eyes', part: 'cable', seconds: 1, states: [QUEST_DRAWN] });
  const watch = watchSubsteps('eyes', { platform: 'headset' }, { answer: answerFirst, reading: () => {} });
  await panel.run(watch.io);
  assert.deepEqual(watch.verify(), [{ part: 'cable', count: 5, reached: 1 }]);
});

test('a camera recording reaches its substeps in order: its start, then the cue for each third the recorder lasts', windowsOnly, async t => {
  const workspace = await standInWorkspace(t), out = await temporaryDirectory(t, { prefix: 'pc-checks-substeps' });
  const port = await standInPanel(t, { workspace, host: { ...currentTracker, exe: path.join(workspace, 'host', 'app-host.exe') } });
  const watch = watchSubsteps('record', {}, {});
  await executeCheck(optionsFor(['record', '--part', 'capture', '--port', String(port), '--out', out, '--seconds', '10']), watch.io);
  // The stand-in recorder ends within a second or two, so how many cues it reaches depends on the machine.
  const [capture] = watch.verify();
  assert.deepEqual([capture.part, capture.count, watch.positions('capture')[0]], ['capture', 4, 0]);
});

// A Render step kept "The app is open on the headset but has not drawn an immersive frame yet" while its app drew in the headset:
// the shared wait returned at the first frame and left its last waiting text up. Each headset test that waits for its app
// through the panel's run state must replace that text the moment the app draws, before it reads, asks or records anything.
// Next is pressed at the first frame so every hold after it is short; the text must change either way.
function firstFrameWatch() {
  const waits = new Set(), late = [], press = new AbortController();
  let shown = null, drawn = false;
  const still = when => { if (drawn && waits.has(shown)) late.push(`${when}: ${shown}`); };
  return {
    late, drawn: () => drawn,
    served: (state, run) => {
      still('the next read');
      if (drawn) return;
      for (const queued of [false, true]) waits.add(headsetWaitText(state, run, queued));
      if (state.headset?.frameReady) { drawn = true; press.abort(); }
    },
    dialog: { instruction: text => { shown = text; }, advance: holdOf(press), reading: () => still('a reading'),
      answer: async (question, choices) => { still('a question'); shown = question; return choices[0]; } },
  };
}
const FIRST_FRAME_TESTS = [['inputs', 'hands'], ['handlook', 'vr'], ['render', partsFor('render')[0].id], ['mode', 'cable-xr-dev'], ['eyes', 'cable'],
  ['webxr-hands', 'cable'], ['pointer-input', 'models'], ['launch', 'open'], ['headset', 'cable'], ['voice-microphone', 'headset']];
for (const [check, part] of FIRST_FRAME_TESTS) test(`${check} replaces its waiting text the moment its app draws`, async t => {
  const watch = firstFrameWatch();
  const panel = await questPanel(t, { launch: 'open-until-frame', check, part, states: [{ phase: 'idle' }, { phase: 'starting' }, QUEST_OPENING, QUEST_LOADED, QUEST_DRAWN], served: watch.served });
  await panel.run(watch.dialog);
  assert.ok(watch.drawn(), 'the app drew');
  assert.deepEqual(watch.late, []);
});
test('wake replaces its waiting text the moment its app draws', async t => {
  const watch = firstFrameWatch();
  await wakeCheck(t, { panel: true, again: 600, served: watch.served, dialog: watch.dialog });
  assert.ok(watch.drawn(), 'the app drew');
  assert.deepEqual(watch.late, []);
});

test("every start stage of a launch is timed from the panel's run state and named in the log", () => {
  const run = { project: { id: 'copy' } }, own = phase => ({ projectId: 'copy', phase });
  const timer = new StartTimer(0);
  timer.see({ phase: 'idle' }, run, false, 0);
  timer.see(own('starting'), run, false, 41000);
  timer.see({ ...own('starting'), headset: { pageLoaded: false } }, run, false, 47500);
  timer.see({ ...own('running'), headset: { pageLoaded: true } }, run, false, 56500);
  timer.see({ ...own('running'), headset: { pageLoaded: true, frameReady: true } }, run, false, 58000);
  assert.equal(timer.line('cable', 'drawn', 60000), 'Start stages over cable (drawn): preparing the copy 41.0 s, starting the Dev server 6.5 s, opening the app 9.0 s, first drawn frame 3.5 s; 60.0 s in all.');
});

test('a start stage the launch never showed reads not seen', () => {
  const run = { project: { id: 'copy' } };
  const timer = new StartTimer(1000);
  timer.see({ projectId: 'copy', phase: 'running', headset: { pageLoaded: true } }, run, false, 1500);
  assert.equal(timer.line('cable', 'moved on before the first drawn frame', 4000), 'Start stages over cable (moved on before the first drawn frame): preparing the copy not seen, starting the Dev server not seen, opening the app not seen, first drawn frame 2.5 s; 3.0 s in all.');
});

test("Next cuts a wait short once pressed, and the run's own Stop still ends it with an error", async () => {
  const press = new AbortController(), stop = new AbortController();
  const next = movable(() => ({ signal: press.signal, end() {} }), stop.signal);
  setTimeout(() => press.abort(), 50);
  const started = Date.now();
  assert.equal(await next.pause(60000), true);
  assert.ok(Date.now() - started < 5000);
  assert.equal(await next.pause(60000), true, 'once pressed it stays pressed for the step');
  const held = movable(() => ({ signal: new AbortController().signal, end() {} }), stop.signal);
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(held.pause(60000), { name: 'AbortError' });
  assert.equal(await movable(undefined).pause(20), false, 'a run with no Next never moves on');
});

// The ask behind the live Pointer and Input tests: one Headset test in Debug Tests that shows realistic controller models
// and the dot from three heights, then changes the Controller Style, Hand ray, the pointer's look and Input while the app
// runs, asks the wearer after each change and reads back after Stop that the saved Run settings did not change.
// `leaky` stands for a panel that writes a live change into the saved settings and keeps it after Stop. `strayDot` stands
// for a page that draws the dot away from its ray's tip: 475 mm is what the runtime's stand-in of that fault reads.
// `around` wraps the panel's CheckIO, as watchSubsteps does.
async function liveCheck(t, { part = 'all', leaky = false, strayDot = false, press = null, check = 'pointer-input', around = io => io } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'pc-live' });
  const source = path.join(root, 'projects', 'unsorted', 'launcher', 'index.html');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, '<!doctype html><title>Launcher</title>');
  const project = { id: 'launcher', manifest: { name: 'Launcher', scripts: { dev: 'dev' } } };
  const receipt = { platform: 'headset', revision: 'r'.repeat(64) };
  let id, copy, phase = 'idle', startedMs = 0, frames = 0, saved = {}, layer = {};
  const starts = [], puts = [], events = [], readings = [], choices = {};
  // What the page reports (packages/runtime/src/index.ts): input counts always, the controller diagnostic only with the
  // app-input-diagnostics tag in its index.html.
  const head = () => {
    const hands = layer.hands ?? saved.general.inputs.includes('hand'), controllers = layer.controllers ?? saved.general.inputs.includes('controller');
    const models = layer.controllerModels ?? saved.general.controllerModels;
    const tagged = fs.readFileSync(copy, 'utf8').includes('<meta name="app-input-diagnostics" content="counts">');
    const diagnostic = `diagnostic:${++frames}:${hands ? 'aa' : 'xx'}${controllers ? 'aa' : 'xx'}:${models}:${controllers ? models === 'realistic' ? 'loaded' : 'off' : 'none'}:${controllers ? `1:4:${strayDot ? 475 : 1}` : '0:-1:-1'}`;
    return { automatic: true, frameReady: true, stage: 'immersive', frameDocument: `doc-${startedMs}`, inputs: { hands: hands ? 2 : 0, controllers: controllers ? 2 : 0, tracked: 0 }, ...(tagged ? { diagnostic } : {}) };
  };
  const server = http.createServer(async (req, res) => {
    const send = (payload, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const route = req.url;
    if (route === '/api/ping') return send({ app: 'ds-control-panel', workspace: root, projects: root });
    if (route === '/api/projects') return send({ projects: [project] });
    if (route === '/api/projects/launcher/duplicate' && req.method === 'POST') {
      id = body.folder; copy = path.join(root, 'projects/unsorted', id, 'index.html');
      fs.mkdirSync(path.dirname(copy)); fs.copyFileSync(source, copy);
      return send({ ...project, id, dir: `projects/unsorted/${id}`, canDelete: true }, 201);
    }
    if (route === '/api/projects/launcher/portable-run/platform/headset') return send({ values: { general: { inputs: ['hand'], mode: 'mr' } } });
    if (route === `/api/projects/${id}/portable-run` && req.method === 'PUT') { saved = structuredClone(body.values); return send({ ok: true }); }
    if (route === `/api/projects/${id}/portable-run`) return send({ platform: 'headset', workingRevision: receipt.revision, receipt, values: saved });
    if (route?.startsWith('/api/headset/device')) return send({ quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null });
    if (route === `/api/projects/${id}/headset-run` && req.method === 'POST') {
      starts.push(structuredClone(saved)); startedMs++; phase = 'running'; layer = {};
      return send({ url: 'http://127.0.0.1:5321/' });
    }
    if (route === `/api/projects/${id}/runtime-settings` && req.method === 'PUT') {
      if (phase !== 'running' || body.run !== startedMs) return send({ error: 'That run has ended.' }, 409);
      puts.push(body); events.push(`put ${JSON.stringify(body.headset)}`);
      layer = { ...layer, ...body.headset };
      if (leaky && body.headset.pointer) saved = { ...saved, pointer: { ...saved.pointer, ...body.headset.pointer } };
      return send({ ok: true });
    }
    if (route === `/api/projects/${id}/runtime-settings`) return send(phase === 'running' || leaky ? { run: startedMs, headset: layer } : {});
    if (route === '/api/run/state') return send({ phase, projectId: id, startedMs });
    if (route === '/api/run') return send({ state: phase === 'idle' ? { phase, projectId: id, startedMs } : { phase, projectId: id, startedMs, headset: head() }, log: [] });
    if (route === '/api/run/stop-owned' && (body.projectId !== id || body.startedMs !== startedMs)) return send({ error: 'Wrong run' }, 409);
    if (route === '/api/run/stop-owned') { phase = 'idle'; if (!leaky) layer = {}; return send({ phase }); }
    if (route === `/api/projects/${id}/delete` && req.method === 'POST') { fs.rmSync(path.dirname(copy), { recursive: true }); return send({ deleted: id }); }
    return send({ error: `Unexpected ${req.method} ${route}` }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const out = await temporaryDirectory(t, { prefix: 'pc-live-log' });
  // The options Debug Tests passes (packages/control-panel/src/debug-tests.ts): the console does not offer this test.
  const options = { check, id: 'live-selection', part, platform: 'headset', app: 'launcher', port: server.address().port, out, render: null, tracking: null, step: null };
  let faults = null;
  const [file] = await executeCheck(await withPrepared(options, true), around({
    ownedOnly: true, reading: row => readings.push(row), measurements: outcome => { faults = outcome.faults; },
    answer: async (question, offered) => { events.push(`ask ${question}`); choices[question] = offered; press?.abort(); return offered[0]; },
    ...(press ? { advance: () => ({ signal: press.signal, end() {} }) } : {}),
  }));
  return { starts, puts, events, readings, choices, faults, log: fs.readFileSync(file, 'utf8'), copyLeft: fs.existsSync(copy) };
}

test('All steps start each step on its own run and change the running app before each question about the change', async t => {
  const { starts, puts, events, readings, faults, log, copyLeft } = await liveCheck(t);
  assert.deepEqual(starts.map(values => [values.general.inputs, values.general.controllerModels, values.general.handRay ?? null]), [
    [['controller'], 'realistic', null], [['hand','controller'], 'realistic', true], [['controller'], 'realistic', false],
  ]);
  assert.deepEqual(starts[1].pointer, { rayColor: '#ffffff', rayDot: true, handDot: true, controllerDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' });
  // The patches the panel's Pointer tab sends a running app for each choice (savePointerChoice in save-settings.js).
  const rays = (controller, hand) => ({ controllerModels: 'realistic', controllerRay: controller, handRay: hand });
  const changes = [
    [{ controllerModels: 'simple', controllerRay: true }, 'Controller Off'], [{ controllerModels: 'realistic', controllerRay: true }, 'Controller On'],
    [rays(false, true), 'Ray pointer Hands'], [rays(true, false), 'Ray pointer Controllers'], [rays(true, true), 'Ray pointer both'],
    [{ pointer: { rayDot: true, handDot: false, controllerDot: true } }, 'Dot Controllers'], [{ pointer: { rayDot: true, handDot: true, controllerDot: false } }, 'Dot Hands'],
    [{ pointer: { rayDot: true, handDot: true, controllerDot: true } }, 'Dot both'],
    [{ pointer: { rayColor: '#ff3b30' } }, 'Ray Colour red'], [{ pointer: { dotStyle: 'ring' } }, 'Dot Style Ring'], [{ pointer: { dotScale: 3 } }, 'Dot Scale 3'],
    [{ pointer: { dotColor: '#ffd60a' } }, 'Dot Colour yellow'], [rays(false, false), 'Ray pointer None'], [{ pointer: { rayDot: false, handDot: false, controllerDot: false } }, 'Dot None'],
    [{ hands: true }, 'Hands are now on'], [{ controllers: false }, 'Controllers are now off'], [{ controllers: true }, 'Controllers are on again'],
  ];
  assert.deepEqual(puts, changes.map(([headset], i) => ({ run: i < 14 ? 2 : 3, headset })));
  for (const [headset, words] of changes) {
    const at = events.indexOf(`put ${JSON.stringify(headset)}`);
    assert.ok(events[at + 1].startsWith(`ask ${words}`), `${words} is asked right after its change: ${events[at + 1]}`);
  }
  assert.equal(events.filter(line => line.startsWith('ask ')).length, 5 + 20 + 5);
  assert.deepEqual(readings.filter(row => !row.saved).slice(-5).map(row => [row.label, row.hands, row.controllers]), [
    ['Controllers only', 0, 2], ['Hands added', 2, 2], ['Picked up', 2, 2], ['Controllers removed', 2, 0], ['Controllers back', 2, 2],
  ]);
  assert.deepEqual(readings.find(row => row.saved), { label: 'Saved after Stop', saved: { changed: [], temporaryCleared: true } });
  assert.match(log, /Waist aim: 0:2:0 \(hands:controllers:tracked\), page models realistic, model loaded, dot on a control 4 mm from aim/);
  assert.match(log, /Controller Off: 2:2:0 \(hands:controllers:tracked\), page models simple, model off/);
  assert.match(log, /Hand ray dot on tip: 2:2:0 \(hands:controllers:tracked\), page models realistic, model loaded, dot on a control 4 mm from aim, drawn 1 mm from the ray's tip\r?\n/);
  assert.match(log, /Saved after Stop: saved Input and Pointer unchanged; the run's temporary settings are gone/);
  assert.deepEqual(faults, []);
  assert.equal(copyLeft, true, 'the test copy is kept for the next run');
});

// The ask: Live Pointer asks, once for a hand ray and once for a controller ray, whether the dot is on the ray's tip
// after leaning back, and its log flags a dot drawn away from the tip.
test('Live Pointer asks whether the dot is on the tip of a hand ray and a controller ray, and flags a dot drawn away from it', async t => {
  const { events, choices, faults, log } = await liveCheck(t, { part: 'pointer', strayDot: true });
  const asks = events.filter(line => line.startsWith('ask ')).map(line => line.slice(4));
  const tip = ray => `Point a ${ray} ray at a button and hold it there, then lean back about 30 cm. Is the dot on the tip of the ray?`;
  assert.equal(asks[asks.indexOf('Put the controllers down and raise your hands. Is there a ray from each hand?') + 1], tip('hand'), 'asked while the hands\' rays are on');
  assert.match(asks[asks.indexOf(tip('controller')) - 1], /^Dot both: /, 'asked once the controllers\' rays and dots are both on');
  for (const ray of ['hand', 'controller']) assert.deepEqual(choices[tip(ray)], ['Yes', 'No']);
  assert.match(log, /Hand ray dot on tip: 2:2:0 \(hands:controllers:tracked\), page models realistic, model loaded, dot on a control 4 mm from aim, drawn 475 mm from the ray's tip \(WRONG: away from the tip\)/);
  assert.match(log, /Controller ray dot on tip: .*, dot on a control 4 mm from aim, drawn 475 mm from the ray's tip \(WRONG: away from the tip\)/);
  // XR2-1204: the stray dot is the test's own result broken, so the run fails, naming it once at its farthest.
  assert.deepEqual(faults, [{ part: 'pointer', text: "Dot 475 mm from the ray's tip." }]);
});

test('Live Pointer reports a live change that reached the saved settings or outlived Stop', async t => {
  const { starts, readings, faults, log } = await liveCheck(t, { part: 'pointer', leaky: true });
  assert.equal(starts.length, 1);
  assert.deepEqual(readings.find(row => row.saved).saved, { changed: ['pointer.rayColor', 'pointer.rayDot', 'pointer.handDot', 'pointer.controllerDot', 'pointer.dotStyle', 'pointer.dotScale', 'pointer.dotColor'], temporaryCleared: false });
  assert.match(log, /Saved after Stop: WRONG: the saved pointer\.rayColor, pointer\.rayDot, pointer\.handDot, pointer\.controllerDot, pointer\.dotStyle, pointer\.dotScale, pointer\.dotColor changed; the run's temporary settings are still held \(WRONG\)/);
  // XR2-1204: both are the test's own result broken, so the run fails with them.
  assert.deepEqual(faults, [{ part: 'pointer', text: 'Saved settings changed.' }, { part: 'pointer', text: 'Temporary settings kept after Stop.' }]);
});

test('Next in Live Input keeps the live changes and every question, and each row is marked moved on', async t => {
  const press = new AbortController();
  const { puts, events, readings } = await liveCheck(t, { part: 'input', press });
  assert.deepEqual(puts.map(body => body.headset), [{ hands: true }, { controllers: false }, { controllers: true }]);
  assert.equal(events.filter(line => line.startsWith('ask ')).length, 5);
  assert.deepEqual(readings.map(row => row.movedOn), [true, true, true, true, true]);
});

test('Live Input selected by itself starts one run and makes only its own changes', async t => {
  const { starts, puts, readings } = await liveCheck(t, { part: 'input' });
  assert.deepEqual(starts.map(values => values.general.inputs), [['controller']]);
  assert.deepEqual(puts.map(body => body.headset), [{ hands: true }, { controllers: false }, { controllers: true }]);
  assert.equal(readings.some(row => row.saved), false);
});

// The ask: a Debug Tests check on the Quest for a Voice Assistant app, where only the wearer can say whether the microphone
// opened and whether spoken words reached the app. It asks three questions on one run of the test copy and changes nothing.
test('Voice microphone in the headset starts one run, asks what the status line says and whether speech and Push to talk worked, and keeps its copy', async t => {
  const { starts, puts, events, choices, readings, copyLeft } = await liveCheck(t, { check: 'voice-microphone', part: 'headset' });
  assert.equal(starts.length, 1);
  assert.deepEqual(puts, [], 'the check changes no setting while the app runs');
  assert.deepEqual(events.filter(line => line.startsWith('ask ')).map(line => line.slice(4).split(/[.?]/)[0]), ['Allow the microphone if the headset asks', 'Say "continue" aloud', 'Hold the V key or the microphone button on the panel and say "go back"']);
  assert.deepEqual([...choices['Allow the microphone if the headset asks. Does the status line under the panel say Listening?']], ['Yes', 'No', 'Other']);
  assert.deepEqual(readings.map(row => row.label), ['Microphone', 'Speech', 'Push to talk']);
  assert.equal(copyLeft, true, 'the test copy is kept for the next run');
});

test('Headset VR and MR that Play opens in Meta Browser stops before Press Enter and Put on the headset, and names the reason', async t => {
  const fellBack = { phase: 'running', warning: 'XR Build Dev not used: Java JDK is not installed (Headset setup). Press Enter in Meta Browser.', headset: { stage: 'enter', pageLoaded: true, frameReady: false, automatic: false } };
  const panel = await questPanel(t, { launch: 'immediate', states: [fellBack], check: 'mode', part: 'cable-xr-dev' });
  const said = [], questions = [];
  const [file] = await panel.run({ instruction: text => said.push(text), answer: async question => { questions.push(question); return 'Yes'; }, reading: () => {} });
  const log = fs.readFileSync(file, 'utf8');
  assert.match(log, /Cable · XR Build Dev · Dev server: skipped, Play opened Meta Browser, and this test measures XR Build Dev only\. XR Build Dev not used: Java JDK is not installed \(Headset setup\)\./);
  assert.doesNotMatch(log, /Press Enter in Meta Browser|Put on the headset/);
  assert.deepEqual(questions, []);
});
