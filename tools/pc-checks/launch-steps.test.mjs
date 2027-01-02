// The ask behind these tests: Debug > Tests > App launch records elevation, monitor, step times, the result and leftover
// processes by itself on Browser and Desktop, and has steps that Stop and press Play again while the app is launching.
// The panel is a stand-in that answers as the real one does (preview-browser.ts words, run state fields); the PC readings
// are launch-readings.test.mjs's recorded answers.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { chosenMonitor, launchLines, leftoverLine, elevationLine, monitorLine, resultLine, stepLine } from './launch-readings.mjs';
import { launchCheck } from './launch-steps.mjs';
import { movable } from './next.mjs';

const REFUSAL = 'Selected monitor: the browser exited before its window appeared (exit code 13 after 0.6 s), so it was closed. Try again, or choose another monitor.';
const LIST = [{ index: 0, device: '\\\\.\\DISPLAY5', name: 'SAMSUNG', primary: true }];
const PARTS = ids => ids.map(id => ({ id, name: id }));

/**
 * A panel that starts an app `launchMs` after a press. `ignoresStop` keeps the launch going after Stop, as the real panel did.
 * With `stopRefusal`, the press is answered once the app runs and refused in those words when Stop ends the launch first, as the real panel does.
 */
function standIn({ launchMs = 120, refuse = false, ignoresStop = false, orphans = [], stopRefusal = null } = {}) {
  const panel = { state: { phase: 'idle' }, presses: 0, stops: 0, leftovers: [], timer: null, notes: [] };
  const start = () => { panel.state = { phase: 'running', projectId: 'app', startedMs: Date.now(), pid: 500, status: { pageFps: 60 } }; panel.leftovers = [{ pid: 500, name: 'chrome.exe' }]; };
  const api = async (port, method, route) => {
    if (route === '/api/projects/app/portable-run') return { platform: 'browser', receipt: 'r', workingRevision: 'w' };
    if (route === '/api/monitors') return { monitors: [{ handle: null, index: 0, name: 'SAMSUNG', primary: true, slots: [] }] };
    if (route === '/api/projects/app/preview' || route === '/api/projects/app/run') {
      panel.presses++;
      panel.state = { phase: 'starting', projectId: 'app', startedMs: Date.now() };
      if (refuse) {
        await delay(launchMs);
        panel.state = { phase: 'idle', last: { projectId: 'app', exitCode: 13, endedMs: Date.now(), lines: ['[panel] chrome.exe --user-data-dir'] } };
        throw Object.assign(new Error(`POST ${route} answered 409: ${REFUSAL}`), { status: 409 });
      }
      if (stopRefusal) return new Promise((resolve, reject) => {
        panel.timer = setTimeout(() => { start(); resolve({ id: 1 }); }, launchMs);
        panel.refuseStopped = () => reject(Object.assign(new Error(`POST ${route} answered 409: ${stopRefusal}`), { status: 409 }));
      });
      panel.timer = setTimeout(start, launchMs);
      return { id: 1, kind: 'preview' };
    }
    if (route === '/api/run/stop') {
      panel.stops++;
      if (!ignoresStop) { clearTimeout(panel.timer); panel.refuseStopped?.(); }
      panel.state = { phase: 'idle' }; panel.leftovers = orphans;
      return {};
    }
    if (route === '/api/jobs/1') return { state: 'running' };
    throw new Error(`unexpected ${method} ${route}`);
  };
  return { panel, api };
}

function harness(options) {
  const { panel, api } = standIn(options);
  const notes = [];
  const run = { port: 1, id: 'app', project: { id: 'app', manifest: { scripts: {} } }, started: false, startedMs: null, note: text => notes.push(text),
    state: async () => panel.state, stopAny: async () => { if (panel.state.phase !== 'idle') await api(1, 'POST', '/api/run/stop'); },
    stopRun: async () => api(1, 'POST', '/api/run/stop'), runOnDesktop: async view => view };
  const probes = { chosenMonitor, launchLines, leftoverLine, elevationLine, monitorLine, resultLine, stepLine,
    readElevation: async () => ({ admin: false, elevationType: 'limited' }), readMonitorList: async () => LIST,
    readLeftovers: async () => panel.leftovers, readWindows: async () => [{ pid: 500, device: '\\\\.\\DISPLAY5' }] };
  const deps = ids => ({ api, sleep: ms => delay(ms), ask: async () => 'Yes', begin: () => true, step: () => {}, context: () => ({ ownedOnly: false }),
    withRelaunch: async (_, action) => action(), movable, parts: PARTS(ids), afterStopWatchMs: 600 });
  return { panel, notes, run, probes, deps };
}

test('Open app on Browser reports elevation, monitor, step times, result and that Stop left no process', async () => {
  const { notes, run, probes, deps } = harness();
  await launchCheck(run, { platform: 'browser', part: 'open' }, deps(['open']), probes);
  const report = notes.join('\n');
  assert.match(report, /Open app on browser:/);
  assert.match(report, /XR Build runs as administrator: no; token elevation type: limited/);
  assert.match(report, /Monitor chosen: SAMSUNG \(primary\), number 1\. Window opened on: SAMSUNG \(\\\\\.\\DISPLAY5, primary\)\. It is the chosen monitor\./);
  assert.match(report, /Launch steps: pressed 0 ms, panel answered \d+ ms, starting \d+ ms, running \d+ ms, window found \d+ ms, Stop answered \d+ ms\./);
  assert.match(report, /Result: running\./);
  assert.match(report, /After Stop: no app process is left\./);
});

test('WebXR Hands does not start App launch’s Open step and a browser failure belongs to Browser', async () => {
  const { run, probes, deps } = harness({ refuse: true });
  const began = [];
  await assert.rejects(launchCheck(run, { platform: 'browser', part: 'open' }, {
    ...deps(['open']), parentPart: 'browser', begin: (_, id) => began.push(id), keep: true,
  }, probes), error => {
    assert.deepEqual(error.faults.map(fault => fault.part), ['browser']);
    return true;
  });
  assert.deepEqual(began, []);
});

test('Open app with keep leaves the app running for the step that uses it, as WebXR Hands records it', async () => {
  const { panel, run, probes, deps } = harness();
  await launchCheck(run, { platform: 'browser', part: 'open' }, { ...deps(['open']), keep: true }, probes);
  assert.equal(panel.state.phase, 'running');
  assert.equal(panel.stops, 0);
});

test('a refused launch fails the test and reports the reason and the host\'s exit code', async () => {
  const { notes, run, probes, deps } = harness({ refuse: true });
  await assert.rejects(launchCheck(run, { platform: 'browser', part: 'open' }, deps(['open']), probes), /Open app: Selected monitor: the browser exited before its window appeared/);
  const report = notes.join('\n');
  assert.match(report, new RegExp(`Result: refused\\. ${REFUSAL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} Exit code 13\\. Last lines: \\[panel\\] chrome\\.exe`));
});

test('Stop while launching passes when the launch ends and the app never starts', async () => {
  const { panel, notes, run, probes, deps } = harness({ launchMs: 300 });
  await launchCheck(run, { platform: 'browser', part: 'stop-launching' }, deps(['stop-launching']), probes);
  assert.equal(panel.stops, 1);
  assert.match(notes.join('\n'), /The run state stayed idle for 0\.6 s after Stop\./);
});

// Source: the nightly App launch run with the real host, where Desktop's Stop while launching failed as "the launch never opened
// (Native launch was cancelled)": the panel refuses a launch that Stop ended in these words, on each platform.
test('Stop while launching passes when the panel refuses the launch Stop ended, on Browser and on Desktop', async () => {
  for (const [platform, words] of [['browser', 'The preview was stopped'], ['desktop', 'Native launch was cancelled']]) {
    const { panel, notes, run, probes, deps } = harness({ launchMs: 300, stopRefusal: words });
    await launchCheck(run, { platform, part: 'stop-launching' }, deps(['stop-launching']), probes);
    assert.equal(panel.stops, 1);
    assert.match(notes.join('\n'), new RegExp(`Launch ended with: refusal "${words}"\\. The run state stayed idle for 0\\.6 s after Stop\\.`), platform);
  }
});

test('Stop while launching fails when the app starts anyway after Stop', async () => {
  const { notes, run, probes, deps } = harness({ launchMs: 300, ignoresStop: true });
  await assert.rejects(launchCheck(run, { platform: 'browser', part: 'stop-launching' }, deps(['stop-launching']), probes), /Stop while launching: the app started after Stop\./);
  assert.match(notes.join('\n'), /The app started anyway: the run state read running after Stop\./);
});

test('Stop while launching fails when Stop leaves a process', async () => {
  const { run, probes, deps } = harness({ launchMs: 300, orphans: [{ pid: 901, name: 'chrome.exe' }] });
  await assert.rejects(launchCheck(run, { platform: 'browser', part: 'stop-launching' }, deps(['stop-launching']), probes), /Stop left an app process\./);
});

test('a second press while launching is answered and reported, and the first launch still runs', async () => {
  const { panel, notes, run, probes, deps } = harness({ launchMs: 400 });
  await launchCheck(run, { platform: 'browser', part: 'second-press' }, deps(['second-press']), probes);
  assert.equal(panel.presses, 2);
  assert.match(notes.join('\n'), /The second press was answered without a refusal after \d+ ms\./);
});

// Source: a reported run where every Browser launch was refused ("node.exe asked for the Browser preview, but it is not a
// browser") and Stop while launching still read as passed, because nothing started after Stop.
test('Stop while launching fails when the launch was refused for a reason other than Stop', async () => {
  const { run, probes, deps } = harness({ launchMs: 300, refuse: true });
  await assert.rejects(launchCheck(run, { platform: 'browser', part: 'stop-launching' }, deps(['stop-launching']), probes), /Stop while launching: the launch never opened \(/);
});
