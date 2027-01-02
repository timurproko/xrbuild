import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { reportsReady } from './host-stand-in.ts';
import { encodeSetCameras, encodeSetProjection, encodeSetView, HostRunner, hostLaunchArgs, parseHostLine, taskkill } from '../src/host-runner.ts';
import { fileTimeOf, findDescendants, type ProcessRow } from '../src/host-process.ts';

// Intent (docs/debug.md): Stop closes the hidden host through normal window shutdown rather than waiting for forced termination.
// The start-up and exit limits bound only Windows PowerShell's own speed: on a loaded CI runner the fixture once took
// over 10 s to start. The limits only end a stuck run; graceful closure is proven by exit code 0 and the @closed line.
test('graceful Stop closes a hidden owned window without a force timeout', { skip: process.platform !== 'win32', timeout: 90_000 }, async () => {
  // The fixture loads WinForms instead of compiling C# with Add-Type: under CPU contention the compile made start-up
  // 1.5 to 2 times slower.
  const script = `Add-Type -AssemblyName System.Windows.Forms
$window = New-Object System.Windows.Forms.Form
$null = $window.Handle
$window.add_FormClosed({ [System.Windows.Forms.Application]::ExitThread() })
[Console]::Out.WriteLine("@ready " + $window.Visible)
[System.Windows.Forms.Application]::Run()
$window.Dispose()
[Console]::Out.WriteLine("@closed")`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
  const exited = new Promise<number | null>(resolve => child.once('close', resolve));
  let output = '', errorOutput = '';
  child.stderr.on('data', bytes => { errorOutput += bytes; });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Hidden fixture printed no @ready within 30 s: ' + errorOutput)), 30_000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.stdout.on('data', bytes => { output += bytes; if (output.includes('@ready False')) { clearTimeout(timer); resolve(); } });
      child.once('close', code => { clearTimeout(timer); reject(new Error(`Fixture exited early (${code}): ${errorOutput}`)); });
    });
    await taskkill(child.pid!, false, true);
    const code = await new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Graceful Stop failed to close the hidden window within 15 s')), 15_000);
      void exited.then(code => { clearTimeout(timer); resolve(code); });
    });
    assert.equal(code, 0, errorOutput);
    assert.match(output, /@closed/, 'the window message loop exited normally, not through process termination');
  } finally {
    if (child.exitCode === null && child.pid) await taskkill(child.pid, true);
    await exited;
  }
});

for (const held of ['lane', 'reservation']) test(`Stop pending old ${held} cleanup cannot touch replacement host or owned resources`, { timeout: 15000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'native-stop' }), end = path.join(root, 'end-old');
  await fs.writeFile(path.join(root, 'index.html'), 'fixture');
  const old = path.join(root, 'old.mjs'), fresh = path.join(root, 'fresh.mjs');
  await fs.writeFile(old, reportsReady(`import fs from 'node:fs'; setInterval(() => { if (fs.existsSync(${JSON.stringify(end)})) process.exit(0); }, 10);`));
  await fs.writeFile(fresh, reportsReady('setInterval(() => {}, 1000);'));
  const kills: number[] = [], closed: string[] = [];
  const runner = new HostRunner(async () => [], async pid => {
    kills.push(pid);
    const child = (runner as any).host;
    assert.equal(child?.pid, pid, 'the fixture killer targets exactly the owned child');
    const childClosed = new Promise<void>(resolve => child.once('close', resolve));
    try { process.kill(pid); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
    // Windows can terminate the process before Node receives close. Await that event so the
    // teardown's 10 ms grace does not issue a second process.kill against an already-gone PID.
    await childClosed;
  });
  let finish!: () => void; const cleanup = new Promise<void>(resolve => { finish = resolve; });
  onTeardown(t, async () => { finish(); await runner.stop(10); });
  const start = (id: string, script: string) => runner.start({ projectId: id, mode: 'built', hostExe: process.execPath, projectDir: root, entryDir: root, hostArgs: [script] });
  await start('old-run', old);
  const owned = runner as any;
  owned.nativeInput = { stop: () => held === 'lane' ? cleanup : Promise.resolve(), close() {}, setPaused() {} };
  owned.rawObserver = { close() { closed.push('old-observer'); } };
  owned.handReservation = { async close() { closed.push('old-reservation'); if (held === 'reservation') await cleanup; } };
  const stopping = runner.stop(1000), oldExit = new Promise(resolve => runner.once('exit', resolve));
  await fs.writeFile(end, 'exit'); await oldExit;
  await start('new-run', fresh); const pid = runner.state().pid!;
  owned.rawObserver = { close() { closed.push('new-observer'); } };
  owned.handReservation = { async close() { closed.push('new-reservation'); } };
  finish(); await stopping;
  assert.deepEqual(closed, ['old-observer', 'old-reservation']);
  assert.ok(!kills.includes(pid), 'old Stop never kills the replacement PID');
  assert.equal(runner.state().phase, 'running'); assert.equal(runner.state().pid, pid); assert.equal(runner.state().projectId, 'new-run');
});

// Intent: with Apps and Plugins open side by side, pressing Stop showed Stopping on Apps while Plugins still showed
// Running for the seconds the hand input lane took to retire. Every page shows the run state the panel publishes.
test('Stop publishes stopping before the hand input cleanup finishes', { timeout: 15000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'stop-announce' }), script = path.join(root, 'host.mjs');
  await fs.writeFile(path.join(root, 'index.html'), 'fixture');
  await fs.writeFile(script, reportsReady('setInterval(() => {}, 1000);'));
  const runner = new HostRunner(async () => [], async pid => {
    const child = (runner as any).host, childClosed = new Promise<void>(resolve => child.once('close', resolve));
    process.kill(pid); await childClosed;
  });
  let finish!: () => void; const cleanup = new Promise<void>(resolve => { finish = resolve; });
  onTeardown(t, async () => { finish(); await runner.stop(10); });
  await runner.start({ projectId: 'app', mode: 'built', hostExe: process.execPath, projectDir: root, entryDir: root, hostArgs: [script] });
  assert.equal(runner.state().phase, 'running');
  let cleanupStarted = false;
  (runner as any).nativeInput = { stop: () => { cleanupStarted = true; return cleanup; }, close() {}, setPaused() {} };
  const published: string[] = [];
  runner.on('state', s => published.push(s.phase));
  const stopped = runner.stop(1000);
  assert.equal(cleanupStarted, true);
  assert.equal(runner.state().phase, 'stopping');
  assert.deepEqual(published, ['stopping'], 'pages that poll or listen read Stopping while the input lane retires');
  finish(); await stopped;
  assert.equal(runner.state().phase, 'idle');
});

test('parses host stdout: channel, status, log', () => {
  assert.deepEqual(parseHostLine('@channel ws://127.0.0.1:5000/?token=ab'), { kind: 'channel', url: 'ws://127.0.0.1:5000/?token=ab' });
  const s = parseHostLine('@status {"uptimeS":3.2,"pageFps":60.0,"frameMs":16.6,"latencyMs":null,"eyeW":1920,"eyeH":1080,"pageAgeMs":120,"handsHz":55.4,"handState":"running","hands":2,"clients":1}');
  assert.equal(s.kind, 'status');
  assert.equal(s.kind === 'status' && s.status.pageFps, 60);
  assert.deepEqual(parseHostLine('@status {broken'), { kind: 'log', text: '@status {broken' });
  assert.deepEqual(parseHostLine('    1.000 [host] start'), { kind: 'log', text: '    1.000 [host] start' });
});

/** A fake host: a Node script that prints like app-host and exits on its own or when "closed". */
async function fakeHost(t: TestContext, script: string, quiet = false): Promise<string> {
  const dir = await temporaryDirectory(t, { prefix: 'panel-host' });
  const file = path.join(dir, 'fake-host.mjs');
  await fs.writeFile(file, quiet ? script : reportsReady(script));
  return file;
}

test('built mode: streams status and log, reports the exit', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `
    console.log('@channel ws://127.0.0.1:1/?token=t');
    console.log('    0.1 [host] page ' + process.argv.find((a) => a.startsWith('--app-dir=')));
    console.log('@status ' + JSON.stringify({ uptimeS: 1, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 800, eyeH: 600, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 }));
    // a status line glued to a partial line of another writer (seen with a display runtime)
    console.log('[clien@status ' + JSON.stringify({ uptimeS: 2, pageFps: 59, frameMs: 16.9, latencyMs: null, eyeW: 800, eyeH: 600, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 }));
    setTimeout(() => process.exit(0), 200);
  `);
  const runner = new HostRunner(async () => [], async () => {});
  const statuses: unknown[] = [];
  runner.on('status', (s) => statuses.push(s));
  const exited = new Promise((r) => runner.once('exit', r));
  // The "host exe" is node running the fake script.
  await runner.start({ projectId: 'apps/a', projectName: 'Example app', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry,
    builtUrl: 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5191%2F', hostArgs: [host] });
  assert.equal(runner.projectId, 'apps/a');
  assert.equal(runner.state().projectName, 'Example app', 'Debug groups topics under the launch display name');
  assert.equal(await exited, 0);
  const st = runner.state();
  assert.equal(st.phase, 'idle');
  assert.equal(st.last?.exitCode, 0);
  assert.equal(statuses.length, 2, 'the glued status line is parsed too');
  assert.ok(runner.logLines().includes('[clien'), 'and the partial line before it stays in the log');
  assert.ok(!runner.logLines().some((l) => l.includes('@status')));
  assert.ok(runner.logLines().some((l) => l.includes(`--app-dir=${entry}`)));
  assert.ok(runner.logLines().some((l) => l.includes('--url=https://app.local/index.html?app-panel=')),
    'the host can serve the local build while opening it with panel workspace context');
});

test('Desktop dev URL carries selected-panel and logical project context without publication identity', async t => {
  const host = await fakeHost(t, `console.log(process.argv.find(a => a.startsWith('--url=')));`);
  const runner = new HostRunner(async () => [], async () => {});
  (runner as any).startDev = async () => 'http://127.0.0.1:54321/?existing=1';
  const exited = new Promise(resolve => runner.once('exit', resolve));
  await runner.start({ projectId: 'bundled:launcher', mode: 'dev', hostExe: process.execPath, projectDir: '.', entryDir: '.',
    panelUrl: 'http://127.0.0.1:5191/', mouseEnabled: true, handPolicy: 'native', cursor: 'system', hostArgs: [host] });
  await exited;
  const output = runner.logLines().find(line => line.startsWith('--url='));
  assert.ok(output);
  const url = new URL(output.slice('--url='.length));
  assert.equal(url.origin, 'http://127.0.0.1:54321');
  assert.equal(url.searchParams.get('app-panel'), 'http://127.0.0.1:5191/');
  assert.equal(url.searchParams.get('app-project'), 'bundled:launcher');
  assert.equal(url.searchParams.get('existing'), '1');
  assert.equal(url.searchParams.get('app-mouse'), '1');
  assert.equal(url.searchParams.get('app-hand'), 'native');
  for (const field of ['panel', 'project', 'mouse', 'hand', 'cursor']) assert.equal(url.searchParams.get(`xrb-${field}`), url.searchParams.get(`app-${field}`), `retained bundles receive ${field}`);
  assert.equal(url.searchParams.get('app-cursor'), 'system');
});

test('2D/3D: a session makes the view switchable, and a switch goes to the host channel', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const status = (session: boolean, stereo: boolean) =>
    JSON.stringify({ uptimeS: 1, session, stereo, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 1920, eyeH: 1080, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 });
  const host = await fakeHost(t, `
    console.log('@channel ws://127.0.0.1:1/?token=t');
    console.log('@status ${status(true, true)}');
    setTimeout(() => console.log('@status ${status(true, false)}'), 150);
    setTimeout(() => process.exit(0), 400);
  `);
  const sent: Array<[string, boolean]> = [], projections: boolean[] = [];
  const runner = new HostRunner(async () => [], async () => {}, async (url, stereo) => { sent.push([url, stereo]); }, undefined,
    async (_url, orthographic) => { projections.push(orthographic); });
  const statuses: Array<{ stereo?: boolean }> = [];
  runner.on('status', (s) => statuses.push(s));
  const exited = new Promise((r) => runner.once('exit', r));
  await runner.start({ projectId: 'apps/a', mode: 'built', switchView: true, hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  while (statuses.length < 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(runner.state().switchable, true, 'a session: the view can be switched');
  assert.equal(runner.state().flat, false, 'the 3D it was started with');
  await runner.setView(true);
  assert.deepEqual(projections, [true], 'asks the managed camera for Orthographic');
  assert.deepEqual(sent, [['ws://127.0.0.1:1/?token=t', false]], 'asks the host for stereo off');
  assert.equal(runner.state().flat, true, 'shown at once');
  while (statuses.length < 2) await new Promise((r) => setTimeout(r, 10));
  assert.equal(runner.state().flat, true, 'still 2D after the host reports mono');
  await exited;
  await assert.rejects(runner.setView(false), /no app is running/);
});

test('item 31: a 3D display that starts mono never turns the run\'s Perspective switch off', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const status = (stereo: boolean) => JSON.stringify({ uptimeS: 1, session: true, stereo, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 1920, eyeH: 1080, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 });
  const host = await fakeHost(t, `
    console.log('@channel ws://127.0.0.1:1/?token=t');
    console.log('@status ${status(false)}');
    setTimeout(() => console.log('@status ${status(true)}'), 100);
    setTimeout(() => console.log('@status ${status(false)}'), 200);
    setTimeout(() => process.exit(0), 400);
  `);
  const runner = new HostRunner(async () => [], async () => {}, async () => {}, undefined, async () => {});
  const flats: boolean[] = [];
  runner.on('status', () => flats.push(runner.state().flat));
  const exited = new Promise((r) => runner.once('exit', r));
  await runner.start({ projectId: 'apps/a', mode: 'built', flat: false, switchView: true, hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  await exited;
  assert.deepEqual(flats, [false, false, false], 'Perspective (3D) as started, whatever stereo state the display reports');
});

test('a host without a session cannot switch', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `
    console.log('@channel ws://127.0.0.1:1/?token=t');
    console.log('@status ' + JSON.stringify({ uptimeS: 1, session: false, stereo: false, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 800, eyeH: 600, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 }));
    setTimeout(() => process.exit(0), 300);
  `);
  const runner = new HostRunner(async () => [], async () => {}, async () => { throw new Error('must not be called'); }, undefined,
    async () => { throw new Error('must not be called'); });
  const got = new Promise((r) => runner.once('status', r));
  const exited = new Promise((r) => runner.once('exit', r));
  await runner.start({ projectId: 'apps/a', mode: 'built', flat: true, switchView: true, hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  await got;
  assert.equal(runner.state().switchable, false);
  assert.equal(runner.state().flat, true, 'keeps the mode it was started with');
  await assert.rejects(runner.setView(false), /no switchable session/);
  await exited;
});

test('desktop projection switches without a display session', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `console.log('@channel ws://127.0.0.1:1/?token=t'); setTimeout(() => process.exit(0), 300);`);
  const projections: boolean[] = [];
  const runner = new HostRunner(async () => [], async () => {}, undefined, undefined, async (_url, orthographic) => { projections.push(orthographic); });
  const exited = new Promise((r) => runner.once('exit', r));
  await runner.start({ projectId: 'apps/a', mode: 'built', switchView: false, hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  while (!runner.state().channelUrl) await new Promise((r) => setTimeout(r, 10));
  await runner.setView(true);
  await runner.setView(false);
  assert.deepEqual(projections, [true, false]);
  assert.equal(runner.state().flat, false);
  await exited;
});

test('kSetView message: header, then one byte', () => {
  const on = encodeSetView(true), off = encodeSetView(false);
  assert.equal(on.length, 17);
  assert.deepEqual([on[0], on[1], on[16]], [101, 1, 1]);
  assert.equal(off[16], 0);
});

test('kSetProjection message: header, then one byte', () => {
  assert.deepEqual([encodeSetProjection(true)[0], encodeSetProjection(true)[16], encodeSetProjection(false)[16]], [103, 1, 0]);
});

test('camera view switches without restarting the host', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-cameras' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `console.log('@channel ws://127.0.0.1:1/?token=t'); setTimeout(() => process.exit(0), 450);`);
  const sent: boolean[] = [];
  const runner = new HostRunner(async () => [], async () => {}, undefined, async (_url, enabled) => { sent.push(enabled); });
  const exited = new Promise((r) => runner.once('exit', r));
  await runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry,
    hostArgs: [host], cameraAvailable: true, cameraView: false });
  while (!runner.state().channelUrl) await new Promise((r) => setTimeout(r, 10));
  assert.match(runner.logLines()[0], /--camera-view=on --camera-stream=off/);
  await runner.setCameras(true);
  assert.equal(runner.state().cameraView, true);
  await runner.setCameras(false);
  assert.deepEqual(sent, [true, false]);
  assert.equal(runner.state().cameraView, false);
  await exited;
  await assert.rejects(runner.setCameras(true), /no app is running/);
});

test('kSetCameras message: header, then one byte', () => {
  assert.deepEqual([encodeSetCameras(true)[0], encodeSetCameras(true)[16], encodeSetCameras(false)[16]], [102, 1, 0]);
});

test('built mode refuses an entry without index.html', async t => {
  const empty = await temporaryDirectory(t, { prefix: 'panel-empty' });
  const runner = new HostRunner(async () => [], async () => {});
  await assert.rejects(runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: empty, entryDir: empty, hostArgs: [] }), /run Build first/);
  assert.equal(runner.state().phase, 'idle');
});

test('stop: gentle first, forced after the grace period, with a warning', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `setInterval(() => {}, 1000);`);  // ignores close requests
  const kills: Array<{ pid: number; force: boolean; hidden?: boolean }> = [];
  const runner = new HostRunner(async () => [], async (pid, force, hidden) => {
    kills.push({ pid, force, hidden });
    if (force) process.kill(pid);
  });
  await runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  await runner.stop(300);
  assert.ok(kills.length >= 2 && kills.slice(0, -1).every(k => !k.force) && kills.at(-1)!.force, 'clean closes repeat, then one forced kill');
  assert.equal(runner.state().phase, 'idle');
  assert.equal(runner.state().last?.forced, true);
  assert.match(runner.state().warning!, /replug/);
  assert.equal(kills[0].hidden, false, 'ordinary app Stop retains the established path');
  kills.length = 0;
  await runner.start({ projectId: 'debug:background', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host, '--background=on'] });
  await runner.stop(300);
  assert.equal(kills[0].hidden, true, 'only explicit background hosts use hidden-window closure');
  assert.ok(kills.slice(0, -1).every(k => !k.force) && kills.at(-1)!.force, 'a genuinely unresponsive hidden host still retains the force fallback');
});

// Intent (XR2-1082): a clean close sent before the host has its window is refused, so Stop sends it again.
test('stop: a clean close the host ignored is sent again and needs no forced kill', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `setInterval(() => {}, 1000);`);
  const kills: boolean[] = [];
  const runner = new HostRunner(async () => [], async (pid, force) => {
    kills.push(force);
    if (force || kills.length > 1) process.kill(pid);
  });
  await runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] });
  await runner.stop(5000);
  assert.deepEqual(kills, [false, false]);
  assert.equal(runner.state().last?.forced, false);
});

test('exit code 3 right after start: another host is running', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `process.exit(3);`, true);
  const runner = new HostRunner(async () => [{ pid: 4242, exe: 'C:\\Station\\Apps\\Demo App\\0.1.1\\Demo App.exe' }], async () => {});
  await assert.rejects(runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host] }), /another host is already running: Demo App\.exe \(pid 4242\)/);
  const st = runner.state();
  assert.match(st.warning!, /another host is already running: Demo App\.exe \(pid 4242\)/);
  assert.equal(st.foreign.length, 1);
});

/** Runs one fake host that must prove its screen; `script` can print with `say(record)` and knows its own launch token. */
async function placementRun(t: TestContext, script: string, limitMs = 8000, quiet = false) {
  const entry = await temporaryDirectory(t, { prefix: 'panel-entry' }); await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `const launch = process.env.APP_MONITOR_PLACEMENT, say = (record, to = process.stdout) => to.write('@monitor-placement ' + JSON.stringify(record) + '\\n');\n${script}`, quiet);
  const kills: number[] = [], runner = new HostRunner(async () => [], async pid => { kills.push(pid); try { process.kill(pid); } catch { /* already gone */ } });
  runner.placementTimeoutMs = limitMs; onTeardown(t, () => runner.stop(10));
  const start = (placement: { label?: string } | undefined = { label: 'Right screen' }) => runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host], ...(placement ? { placement } : {}) });
  return { runner, kills, start, entry };
}
const alive = 'setInterval(() => {}, 1000);';
test('a run on a chosen screen has started only when its host proves the screen', async t => {
  const f = await placementRun(t, `say({ v: 1, launch: 'f'.repeat(32), ok: false, code: 'mismatch' }); say({ v: 1, launch, ok: false, code: 'mismatch' }, process.stderr); console.log('@channel ws://127.0.0.1:1/?token=t');
    setTimeout(() => { process.stdout.write('[clien'); say({ v: 1, launch, ok: true }); say({ v: 1, launch, ok: false, code: 'mismatch' }); }, 400); ${alive}`);
  const phases: string[] = []; f.runner.on('state', (state: any) => { if (phases.at(-1) !== state.phase) phases.push(state.phase); });
  let settled = false; const starting = f.start().then(() => { settled = true; });
  await new Promise<void>(resolve => { const look = () => f.runner.state().channelUrl ? resolve() : void setTimeout(look, 10); look(); });
  assert.equal(settled, false, 'a started process and its channel are not yet a started run'); assert.equal(f.runner.state().phase, 'starting');
  await starting; assert.equal(f.runner.state().phase, 'running'); assert.deepEqual(phases, ['starting', 'running']);
  assert.ok(f.runner.logLines().includes('[clien')); assert.ok(!f.runner.logLines().some(line => line.includes('"ok":')&&!line.includes('mismatch')), 'the answer itself is not log text');
});
test('a refused, missing or unusable answer about the screen ends only that host with a clear reason', async t => {
  const refused = /^Right screen \(not available\)/, unconfirmed = /^Right screen: .*could not confirm.*rebuild the host/;
  for (const [script, reason, limit] of [
    [`say({ v: 1, launch, ok: false, code: 'unavailable' }); ${alive}`, refused], [`say({ v: 1, launch, ok: false, code: 'ambiguous' }); process.exitCode = 1;`, refused],
    [`say({ v: 1, launch, ok: false, code: 'C:/secret' }); ${alive}`, unconfirmed], [`say({ v: 2, launch, ok: true }); ${alive}`, unconfirmed], [`say({ v: 1, launch, ok: true, path: 'x' }); ${alive}`, unconfirmed],
    [`process.stdout.write('@monitor-placement {broken\\n'); ${alive}`, unconfirmed], [`process.exitCode = 0;`, unconfirmed], [alive, unconfirmed, 300], [`say({ v: 1, launch: 'a'.repeat(32), ok: true }); ${alive}`, unconfirmed, 500],
  ] as Array<[string, RegExp, number?]>) {
    const f = await placementRun(t, script, limit);
    await assert.rejects(f.start(), (error: any) => { assert.match(error.message, reason, script); assert.equal(error.status, 409); assert.ok(!error.message.includes('secret')); return true; });
    const state = f.runner.state(); assert.equal(state.phase, 'idle'); assert.equal(state.pid, null); assert.match(state.warning!, reason); assert.ok(f.kills.length <= 1);
  }
  const busy = await placementRun(t, 'process.exit(3);', 8000, true); await assert.rejects(busy.start(), /another host is already running/);
});
test('Stop before the host has answered cancels the start; a late answer reaches neither it nor the next run', async t => {
  const f = await placementRun(t, `console.log('@channel ws://127.0.0.1:1/?token=t'); process.on('message', () => {}); setTimeout(() => say({ v: 1, launch, ok: true }), 1500); ${alive}`);
  const first = f.start(); first.catch(() => {}); await new Promise<void>(resolve => { const look = () => f.runner.state().channelUrl ? resolve() : void setTimeout(look, 10); look(); });
  const pid = f.runner.state().pid!; await f.runner.stop(2000); await assert.rejects(first, /launch was stopped/); assert.equal(f.runner.state().phase, 'idle'); assert.deepEqual([...new Set(f.kills)], [pid]);
  await f.start(undefined); assert.equal(f.runner.state().phase, 'running', 'a run on the primary screen needs no answer'); assert.notEqual(f.runner.state().pid, pid);
});

// Intent (XR2-415 part present-next-refresh): the pc-checks present check starts the host with Sync render with tracking off and the
// present option off, then on; a run that names neither keeps the app's saved settings.
test('the started host gets the launch options of its run, and none when the run names none', async t => {
  const entry = await temporaryDirectory(t, { prefix: 'panel-launch' });
  await fs.writeFile(path.join(entry, 'index.html'), 'x');
  const host = await fakeHost(t, `console.log('@channel ws://127.0.0.1:1/?token=t'); console.log(process.argv.slice(2).join(' ')); setTimeout(() => process.exit(0), 450);`);
  const lineOf = async (hostLaunch: { syncRender?: boolean; presentNextRefresh?: boolean } | undefined) => {
    const runner = new HostRunner(async () => [], async () => {});
    const exited = new Promise(r => runner.once('exit', r));
    await runner.start({ projectId: 'apps/a', mode: 'built', hostExe: process.execPath, projectDir: entry, entryDir: entry, hostArgs: [host], hostLaunch });
    while (!runner.state().channelUrl) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 100));
    const lines = runner.logLines();
    await exited;
    return lines.join('\n');
  };
  assert.match(await lineOf({ syncRender: false, presentNextRefresh: true }), /--frame-governor=off --present-next-refresh=on/);
  // XR2-663: the host presents at the next refresh unless told otherwise, so the check's option-off run must say off.
  assert.match(await lineOf({ syncRender: false, presentNextRefresh: false }), /--frame-governor=off --present-next-refresh=off/);
  assert.doesNotMatch(await lineOf(undefined), /--present-next-refresh|--frame-governor/);
});
test('host launch options become host arguments only when named', () => {
  assert.deepEqual(hostLaunchArgs(undefined), []);
  assert.deepEqual(hostLaunchArgs({}), []);
  assert.deepEqual(hostLaunchArgs({ syncRender: false }), ['--frame-governor=off']);
  assert.deepEqual(hostLaunchArgs({ syncRender: false, presentNextRefresh: true }), ['--frame-governor=off', '--present-next-refresh=on']);
  assert.deepEqual(hostLaunchArgs({ syncRender: true, presentNextRefresh: false }), ['--frame-governor=on', '--present-next-refresh=off']);
  assert.deepEqual(hostLaunchArgs({ presentNextRefresh: false }), ['--present-next-refresh=off']);
});

// The Dev server's descendants are tracked from the launch on, with each process's start time as its identity, so Stop and the root's own exit
// end exactly the processes the launch started, also after the root or an intermediate is gone, and never a newer process that holds a reused id.

const T0 = 1_800_000_000_000;
const at = (ms: number) => fileTimeOf(T0 + ms);
const proc = (pid: number, parent: number, ms: number): ProcessRow => ({ pid, parent, created: at(ms) });
function trackedDevRunner(initial: ProcessRow[], options: { killRemoves?: (pid: number) => number[]; killHeld?: Promise<void> } = {}) {
  const table = { rows: initial, failing: false, ended: [] as number[], identities: [] as Array<[number, bigint]> };
  const kill = async (pid: number) => {
    table.ended.push(pid);
    if (options.killHeld) await options.killHeld;
    const removed = options.killRemoves ? options.killRemoves(pid) : [pid];
    table.rows = table.rows.filter(r => !removed.includes(r.pid));
    return [];
  };
  const runner = new HostRunner(async () => [], kill as any);
  // A member is ended through its identity: the same check a process handle makes, so an id another program holds is left alone.
  runner.devTracker.endProcess = async (pid, created) => {
    table.identities.push([pid, created]);
    const row = table.rows.find(r => r.pid === pid);
    if (!row) return 'gone';
    if (row.created !== created) return 'mismatch';
    await kill(pid);
    return 'ended';
  };
  // The root is ended through the child handle: its exit is what the runner waits for.
  runner.devTracker.endRoot = c => { void kill(100).then(() => { (c as any).exitCode = 0; c.emit('exit', 0); }); return true; };
  runner.devTracker.confirmMs = 300;
  runner.processAlive = pid => table.rows.some(r => r.pid === pid);
  runner.devTracker.clock = () => T0;
  runner.devTracker.snapshot = async () => table.failing ? null : [...table.rows];
  const child = new EventEmitter() as any;
  child.pid = 100; child.exitCode = null; child.signalCode = null; child.stdout = { setEncoding: () => ({ on() {} }) }; child.stderr = child.stdout;
  (runner as any).dev = child;
  (runner as any).s = { ...(runner as any).s, phase: 'starting', projectId: 'p' };
  (runner as any).watchDevOutput(child);
  const exit = () => { table.rows = table.rows.filter(r => r.pid !== 100); child.exitCode = 0; child.emit('exit', 0); };
  const settle = () => runner.devTracker.devTrees.get(100)?.inflight;
  return { runner, child, table, exit, settle };
}

test('a Dev server whose root exited on its own has its remaining child ended, verified by its start time and waited for', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  exit();
  await runner.stop();
  assert.deepEqual(table.ended, [101]);
});

test('a Dev child that survives the end of its exited root is reported by Stop', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)], { killRemoves: () => [] });
  await settle();
  exit();
  await assert.rejects(runner.stop(), /the Dev server \(pid 101\) was still running/);
  assert.deepEqual(table.ended, [101]);
});

test('an exited Dev root whose process list cannot be read is not reported as cleanly ended, even if the known child exits', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  table.rows = table.rows.filter(r => r.pid !== 101);
  table.failing = true;
  exit();
  await assert.rejects(runner.stop(), /could not be read|could not be listed/);
});

test('a failed look is never cleared by a later successful one, because the later one cannot show what came and went between them', async () => {
  const { runner, table, settle, exit } = trackedDevRunner([proc(100, 1, 0)]);
  await settle();
  table.failing = true; await runner.devTracker.devTrees.get(100).look(true);
  table.failing = false; await runner.devTracker.devTrees.get(100).look(true);
  exit();
  await assert.rejects(runner.stop(), /a look at its processes failed/);
});

test('Stop of a running Dev server also ends a child the kill did not name, and waits for it', async () => {
  const { runner, table, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)], { killRemoves: pid => pid === 100 ? [100] : [pid] });
  await settle();
  await runner.stop();
  assert.deepEqual(table.ended, [100, 101]);
  assert.equal(runner.state().phase, 'idle');
});

test('a Dev child whose id now belongs to a newer process is not signalled', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  table.rows = [proc(101, 1, 5_000)];
  exit();
  await runner.stop();
  assert.deepEqual(table.ended, []);
});

test('an exited Dev root whose id now belongs to another program leaves that program and its children alone', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0)]);
  await settle();
  table.rows = [proc(100, 1, 5_000), proc(300, 100, 5_010)];
  // The root is gone and its id already belongs to another program when Stop's first read happens.
  (runner as any).dev.exitCode = 0; (runner as any).dev.emit('exit', 0);
  await runner.stop();
  assert.deepEqual(table.ended, []);
});

test('a child of an intermediate that is gone and was never seen starting it is not adopted: it is reported unconfirmed and not signalled', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  table.rows = [proc(100, 1, 0), proc(101, 100, 10), proc(102, 101, 20)];
  table.rows = [proc(102, 101, 20)];
  exit();
  await assert.rejects(runner.stop(), /parent was gone/);
  assert.deepEqual(table.ended, [], 'a process whose lineage was not seen is not ended');
});

test('an id that another program takes while an earlier member is being ended is not signalled', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10), proc(102, 100, 10)], {
    killRemoves: pid => { if (pid === 101) table.rows = table.rows.filter(r => r.pid !== 102).concat(proc(102, 1, 5_000)); return [pid]; },
  });
  await settle();
  exit();
  await runner.stop();
  assert.deepEqual(table.ended, [101]);
});

test('Stop does not wait behind a process list that never answers, and reports that the tree could not be confirmed', async () => {
  const { runner, table, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  runner.devTracker.snapshot = () => new Promise(() => {});
  const began = Date.now();
  await assert.rejects(runner.stop(), /could not confirm the end of the Dev server/);
  assert.ok(Date.now() - began < 3_000, 'Stop ended within its bound');
  assert.deepEqual(table.ended, [100], 'only the root, through its held handle; the budget closed while the list was unanswered, so no member was signalled after it');
});

test('polling coalesces: a slow process list gets one look running and one waiting, never a queue', async () => {
  const { runner, table, settle } = trackedDevRunner([proc(100, 1, 0)]);
  await settle();
  let calls = 0, release: () => void = () => {};
  const gate = new Promise<void>(r => { release = r; });
  runner.devTracker.snapshot = async () => { calls++; await gate; return [...table.rows]; };
  const tree = runner.devTracker.devTrees.get(100);
  try {
    for (let i = 0; i < 5; i++) void tree.look();
    void tree.look(true); void tree.look(true);
    assert.equal(calls, 1);
    release();
    await tree.next; await new Promise(r => setTimeout(r, 20));
    assert.equal(calls, 2, 'one more look for the fresh request, no more');
  } finally { release(); clearInterval(tree.timer); }
});

test('a child forked after the last look by a known member is found during retirement, ended and waited for', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)], { killRemoves: pid => { if (pid === 100) table.rows.push(proc(102, 101, 20)); return [pid]; } });
  await settle();
  // 102 is forked by the live 101 while the root is being ended, after the last look: only the retirement's own fresh lists can see it.
  await runner.stop();
  assert.deepEqual([...table.ended].sort(), [100, 101, 102]);
});

test('a kill that never answers is given up at the one deadline and reported, and nothing is signalled after it', async () => {
  let freed: () => void = () => {};
  const killHeld = new Promise<void>(r => { freed = r; });
  const { runner, table, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)], { killHeld });
  await settle();
  const began = Date.now();
  try {
    await assert.rejects(runner.stop(), /could not confirm|still running|kill command failed/);
    assert.ok(Date.now() - began < 2_000, 'Stop ended within its bound');
    assert.deepEqual(table.ended, [100], 'only the first kill was started');
  } finally { freed(); }
});

test('Stop does not answer while a cleanup command is still running: a kill that ends just past the deadline is waited for and reported', async () => {
  let freed: () => void = () => {};
  const killHeld = new Promise<void>(r => { freed = r; });
  const { runner, settle } = trackedDevRunner([proc(100, 1, 0)], { killHeld });
  await settle();
  const stopped = runner.stop().then(() => 'clean', () => 'refused');
  let answered = false;
  void stopped.then(() => { answered = true; });
  try {
    // Past the deadline (300 ms) but inside the grace for the command's own end: still waiting for it.
    await new Promise(r => setTimeout(r, 500));
    assert.equal(answered, false, 'Stop answered while its kill command was still running');
    freed();
    assert.equal(await stopped, 'refused');
  } finally { freed(); }
});

test('a root that exits before any list showed it is reported as unconfirmed, not clean, and a process found under its id is never adopted or signalled', async () => {
  // The very first list already lacks the root row while its child is there: read through the real tracker, nothing is cleared by hand.
  const { runner, table, exit, settle } = trackedDevRunner([proc(101, 100, 10)]);
  await settle();
  exit();
  await assert.rejects(runner.stop(), /never seen in a process list/);
  assert.deepEqual(table.ended, [], 'a process guessed to descend from the unbound root was not signalled');
  assert.deepEqual(table.identities, []);
});

test('a member whose end reports an error stays a survivor even when a later list no longer shows it', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  runner.devTracker.endProcess = async pid => { table.rows = table.rows.filter(r => r.pid !== pid); return 'error'; };
  exit();
  await assert.rejects(runner.stop(), /pid 101/);
});

test('an id taken between the last list and the signal is not signalled', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  const checked = runner.devTracker.endProcess;
  // The identity check happens at the handle: the occupant changed after the list that showed the member.
  runner.devTracker.endProcess = async (pid, created) => { table.rows = table.rows.map(r => r.pid === pid ? proc(pid, 1, 9_000) : r); return checked(pid, created); };
  exit();
  await runner.stop().catch(() => {});
  assert.deepEqual(table.ended, [], 'the new holder was left alone');
});

test('the process commands Stop starts carry the remaining budget as their own timeout', async () => {
  const budgets: number[] = [];
  const { runner, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  const snapshot = runner.devTracker.snapshot;
  runner.devTracker.snapshot = async (ms?: number) => { if (ms !== undefined) budgets.push(ms); return snapshot(ms); };
  const kills: (number | undefined)[] = [];
  const kill = (runner as any).kill;
  (runner as any).kill = async (pid: number, force: boolean, hidden?: boolean, ms?: number) => { kills.push(ms); return kill(pid, force, hidden, ms); };
  const endProcess = runner.devTracker.endProcess;
  runner.devTracker.endProcess = async (pid, created, ms) => { kills.push(ms); return endProcess(pid, created, ms); };
  await settle();
  await runner.stop();
  assert.ok(kills.length >= 1 && kills.every(ms => typeof ms === 'number' && ms >= 1 && ms <= 300), `kills bounded: ${kills}`);
  assert.ok(budgets.length >= 1 && budgets.every(ms => ms >= 1 && ms <= 300), `reads bounded: ${budgets}`);
});

test('a member is ended through the identity first seen, never a newer holder of its id', async () => {
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  await settle();
  exit();
  await runner.stop();
  assert.deepEqual(table.identities, [[101, at(10)]], 'the member was named with the start time first seen');
});

test('a member that reports an error from its handle stays a survivor and is reported', async () => {
  const { runner, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)]);
  runner.devTracker.endProcess = async () => 'error';
  await settle();
  exit();
  await assert.rejects(runner.stop(), /still running/);
});

test('a member kill that never answers is given up at the deadline and reported, with the root already gone', async () => {
  let freed: () => void = () => {};
  const killHeld = new Promise<void>(r => { freed = r; });
  const { runner, table, exit, settle } = trackedDevRunner([proc(100, 1, 0), proc(101, 100, 10)], { killHeld });
  await settle();
  exit();
  const began = Date.now();
  try {
    await assert.rejects(runner.stop(), /still running|could not confirm/);
    assert.ok(Date.now() - began < 2_000, 'Stop ended within its bound');
    assert.deepEqual(table.ended, [101], 'the member was named once and not again');
  } finally { freed(); }
});

test('a process holding the root id that started before the launch is not taken for the root', () => {
  const rows = [proc(100, 1, -10_000), proc(101, 100, -9_000)];
  const seen = findDescendants(rows, 100, null, new Map(), at(-2_000));
  assert.equal(seen.rootLive, false);
  assert.equal(seen.members.size, 0);
});

test('an unreadable row under the root, and a child older than a verified member\'s replacement, are gaps and never adopted', () => {
  const unreadable = findDescendants([proc(100, 1, -1_000), { pid: 101, parent: 100, created: 0n }], 100, null, new Map(), at(-2_000));
  assert.equal(unreadable.members.size, 0);
  assert.equal(unreadable.gaps, 1);
  const known = new Map([[101, fileTimeOf(Date.now() - 1_500)]]);
  const replaced = findDescendants([proc(100, 1, -1_000), proc(101, 1, -200), proc(102, 101, -900)], 100, null, known, at(-2_000));
  assert.equal(replaced.members.has(102), false);
  assert.equal(replaced.gaps, 1);
});

test('Stop reports the runner failure and a Dev failure kept earlier together', async () => {
  const runner = new HostRunner(async () => [], async () => []);
  (runner as any).stopOwned = async () => { throw new Error('the host would not close'); };
  runner.devTracker.devFailures.push('the Dev server (pid 7)');
  await assert.rejects(runner.stop(), /the host would not close; Stop could not confirm the end of the Dev server \(pid 7\)/);
});

test('Stop does not call a browser ended whose own exit was not reported yet, because its profile cleanup is registered by that exit', async () => {
  const runner = new HostRunner(async () => [], async () => []);
  runner.processAlive = () => false;
  const preview = new EventEmitter() as any;
  preview.pid = 555;
  (runner as any).preview = preview;
  (runner as any).s = { ...(runner as any).s, phase: 'running', projectId: 'p' };
  await assert.rejects(runner.stop(50), /its exit was not reported, so its profile cleanup could not be joined/);
});

// Intent (XR2-1101): a running host whose FFmpeg libraries are missing says Video is off, not that it was built before video.
test('a host that reports missing video libraries says why Video is off', () => {
  const runner = new HostRunner(async () => [], async () => {});
  const state = runner as unknown as { s: { phase: string; status: unknown }; host: unknown };
  state.s.phase = 'running';
  state.host = { pid: 1 };
  state.s.status = { videoCapture: true };
  assert.equal(runner.videoAvailability(), null);
  state.s.status = { videoCapture: false, videoOff: "Video is off: FFmpeg's avcodec-62.dll is not beside the app." };
  assert.equal(runner.videoAvailability(), "Video is off: FFmpeg's avcodec-62.dll is not beside the app.");
});
