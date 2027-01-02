import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HostRunner, hostLaunchFailure, hostPage, pageLoadError, hostFailureNote, type HostFailureNotes } from '../src/host-runner.ts';
import { runOperationFixture } from './run-operation.fixture.ts';
import { STAND_IN_STATUS } from './host-stand-in.ts';

// Intent (XR2-1125 part desktop-launch-fails-fast): on Desktop, Play reports the app as running only once the host's first
// @status line has arrived, and a host that ends first is a failed launch with its own reason. The stand-in hosts are Node scripts
// that print what app-host prints; the exit codes and log lines come from native/host/src/main.cpp (3 a second host, 4 app storage,
// "[host] ERROR" for an exception, "[host] page load error" from the CEF load handler).

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (what: string, ready: () => boolean, ms = 10_000) => { const end = Date.now() + ms; while (!ready()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 10)); } };

async function standIn(t: test.TestContext, body: string) {
  const dir = await temporaryDirectory(t, { prefix: 'launch-report' }), script = path.join(dir, 'host.mjs'), pids = path.join(dir, 'pids');
  await fs.writeFile(path.join(dir, 'index.html'), 'x');
  await fs.writeFile(script, `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(pids)}, process.pid + '\\n');\nsetTimeout(() => process.exit(0), 40_000);\n${body}`);
  const spawned = async () => (await fs.readFile(pids, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(Number);
  const request = (extra: object = {}) => ({ projectId: 'app', mode: 'built' as const, hostExe: process.execPath, projectDir: dir, entryDir: dir, hostArgs: [script], ...extra });
  return { dir, script, spawned, request };
}
const killOwn = async (pid: number, force: boolean) => { if (force) { try { process.kill(pid); } catch { /* gone */ } } else { try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ } } };

test('the reason for a host that ended before its first status line is the host\'s own', () => {
  const notes = (fill: (n: HostFailureNotes) => void) => { const n: HostFailureNotes = {}; fill(n); return n; };
  assert.equal(hostLaunchFailure(3, {}, 'app-host.exe (pid 41)'), 'another host is already running: app-host.exe (pid 41)');
  assert.equal(hostLaunchFailure(3, {}), 'another host is already running');
  assert.equal(hostLaunchFailure(4, notes(n => hostFailureNote('app storage: The package storage identity is invalid.', n))), "the app's storage cannot be used: The package storage identity is invalid.");
  assert.equal(hostLaunchFailure(1, notes(n => hostFailureNote('    0.412 [host] ERROR cannot open display plugin', n))), 'the host reported an error: cannot open display plugin');
  assert.equal(hostLaunchFailure(0xC0000005, {}), 'the host crashed with code 0xC0000005 before the app started');
  assert.equal(hostLaunchFailure(-1073741819, {}), 'the host crashed with code 0xC0000005 before the app started');
  assert.equal(hostLaunchFailure(7, {}), 'the host exited with code 7 before the app started');
  assert.equal(hostLaunchFailure(0, {}), 'the host exited at once without starting the app');
  assert.equal(hostLaunchFailure(null, { spawn: 'spawn app-host.exe ENOENT' }), 'the host program could not start: spawn app-host.exe ENOENT');
  assert.equal(pageLoadError('    2.100 [host] page load error -6 ERR_FILE_NOT_FOUND loading https://app.local/index.html'), 'error -6 ERR_FILE_NOT_FOUND loading https://app.local/index.html');
  assert.equal(pageLoadError('    2.100 [page] page load error in the app'), null);
});

test('a host that exits at once fails the launch with its reason instead of answering success', { timeout: 20_000 }, async t => {
  const host = await standIn(t, `console.log('    0.100 [host] ERROR cannot open display plugin'); process.exit(1);`);
  const runner = new HostRunner(async () => [], killOwn);
  const began = Date.now();
  await assert.rejects(runner.start(host.request()), /the host reported an error: cannot open display plugin/);
  assert.ok(Date.now() - began < 5000);
  const s = runner.state();
  assert.equal(s.phase, 'idle'); assert.match(s.warning!, /cannot open display plugin/); assert.equal(s.last?.exitCode, 1);
});

test('exit code 3 names the other host and offers it to Stop, however long the press was ago', { timeout: 30_000 }, async t => {
  const host = await standIn(t, `setTimeout(() => process.exit(3), 5500);`);
  const runner = new HostRunner(async () => [{ pid: 4242, exe: 'C:/xr/app-host.exe' }], killOwn);
  // The old rule named the other host only when the exit came within 5 s of the press.
  await assert.rejects(runner.start(host.request()), /^Error: another host is already running: app-host\.exe \(pid 4242\)$/);
  assert.deepEqual(runner.state().foreign, [{ pid: 4242, exe: 'C:/xr/app-host.exe' }]);
});

test('exit code 4 says the app storage cannot be used', { timeout: 20_000 }, async t => {
  const host = await standIn(t, `console.error('app storage: The package executable does not match its storage identity.'); process.exit(4);`);
  const runner = new HostRunner(async () => [], killOwn);
  await assert.rejects(runner.start(host.request()), /^Error: the app's storage cannot be used: The package executable does not match its storage identity\.$/);
});

test('a host program that cannot start is a failed launch', { timeout: 20_000 }, async t => {
  const host = await standIn(t, '');
  const runner = new HostRunner(async () => [], killOwn);
  await assert.rejects(runner.start(host.request({ hostExe: path.join(host.dir, 'no-such-host.exe') })), /the host program could not start: .*ENOENT/);
  assert.equal(runner.state().phase, 'idle');
});

test('running starts at the first status line, not when the process exists', { timeout: 20_000 }, async t => {
  const host = await standIn(t, `setTimeout(() => console.log(${JSON.stringify(STAND_IN_STATUS)}), 700); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  const phases: string[] = []; runner.on('state', s => phases.push(s.phase));
  const starting = runner.start(host.request());
  await new Promise(r => setTimeout(r, 300));
  assert.equal(runner.state().phase, 'starting', 'the process exists but has said nothing yet');
  await starting;
  assert.equal(runner.state().phase, 'running'); assert.equal(runner.state().status?.pageFps, 60);
  await runner.stop(2000);
  assert.equal(runner.state().phase, 'idle');
});

test('a host with no status line within the limit is closed and reported as such', { timeout: 30_000 }, async t => {
  const host = await standIn(t, `process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  runner.firstStatusTimeoutMs = 400;
  await assert.rejects(runner.start(host.request()), /^Error: the host reported no status within 0\.4 s, so it was closed$/);
  const [pid] = await host.spawned();
  await until('the host to end', () => !alive(pid));
  assert.equal(runner.state().phase, 'idle'); assert.match(runner.state().warning!, /no status/);
});

test('a main page that cannot load ends the launch with that reason', { timeout: 20_000 }, async t => {
  const host = await standIn(t, `console.log('    1.200 [host] page load error -6 ERR_FILE_NOT_FOUND loading https://app.local/index.html'); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  await assert.rejects(runner.start(host.request()), /^Error: the app's page could not load: error -6 ERR_FILE_NOT_FOUND loading https:\/\/app\.local\/index\.html$/);
  const [pid] = await host.spawned();
  await until('the host to end', () => !alive(pid));
});

// Intent (Recorder video): the run keeps the page the host last named in its log, at start and after a 2D/3D switch or a window
// resize, because a video records that page (all of it in 2D, its left half in 3D), not the smaller size the app draws at.
test('the run keeps the page the host last named', { timeout: 20_000 }, async t => {
  assert.deepEqual(hostPage('    1.200 [host] page https://app.local/index.html?app-panel=x, view 3840x1080 (side by side)'), { width: 3840, height: 1080, stereo: true });
  assert.deepEqual(hostPage('    1.200 [host] page file:///C:/xr/testpages/sbs.html, view 1920x1080 (mono)'), { width: 1920, height: 1080, stereo: false });
  assert.deepEqual(hostPage('   30.000 [host] view -> 3D (side by side): page 3840x1080'), { width: 3840, height: 1080, stereo: true });
  assert.deepEqual(hostPage('   31.000 [host] window resized: page 1280x720'), { width: 1280, height: 720, stereo: false });
  assert.equal(hostPage('    2.100 [host] page load error -6 ERR_FILE_NOT_FOUND loading https://app.local/index.html'), null);
  const host = await standIn(t, `console.log('    1.200 [host] page https://app.local/index.html, view 3840x1080 (side by side)'); console.log(${JSON.stringify(STAND_IN_STATUS)}); console.log('    5.000 [host] view -> 2D (mono): page 1920x1080'); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  await runner.start(host.request());
  await until('the 2D page', () => runner.state().page?.stereo === false);
  assert.deepEqual(runner.state().page, { width: 1920, height: 1080, stereo: false });
  await runner.stop(2000);
});

test('a page load error right after the first status line closes the run with that reason', { timeout: 20_000 }, async t => {
  const host = await standIn(t, `console.log(${JSON.stringify(STAND_IN_STATUS)}); setTimeout(() => console.log('    1.200 [host] page load error -102 ERR_CONNECTION_REFUSED loading http://127.0.0.1:5173/'), 300); process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  await runner.start(host.request());
  await until('the run to end', () => runner.state().phase === 'idle');
  assert.match(runner.state().warning!, /^the app's page could not load: error -102 ERR_CONNECTION_REFUSED/);
});

test('Stop while the host has not reported ends the launch and leaves nothing running', { timeout: 30_000 }, async t => {
  const host = await standIn(t, `process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`);
  const runner = new HostRunner(async () => [], killOwn);
  const starting = runner.start(host.request()).catch(error => error as Error);
  await until('the host to start', () => runner.state().pid !== null);
  const began = Date.now();
  await runner.stop(2000);
  assert.ok(Date.now() - began < 5000);
  assert.match(String(await starting), /cancelled/);
  const [pid] = await host.spawned(); assert.ok(!alive(pid)); assert.equal(runner.state().phase, 'idle');
});

test('stopping another host that blocks the launch ends it by force after the grace period', async () => {
  const kills: Array<[number, boolean]> = [];
  const runner = new HostRunner(async () => [], async (pid, force) => { kills.push([pid, force]); });
  runner.processAlive = () => true;
  (runner as any).s = { ...runner.state(), foreign: [{ pid: 77, exe: 'x' }] };
  await runner.stopForeign(77, 250);
  assert.deepEqual(kills, [[77, false], [77, true]]);
  assert.deepEqual(runner.state().foreign, []);
  const gentle: Array<[number, boolean]> = [];
  const polite = new HostRunner(async () => [], async (pid, force) => { gentle.push([pid, force]); });
  let polls = 0; polite.processAlive = () => ++polls < 3;
  await polite.stopForeign(78, 5000);
  assert.deepEqual(gentle, [[78, false]], 'a host that exits when asked is never forced');
});

// Through the real server: the press comes in over HTTP, the run goes through the panel's own admission, and only the host program is a stand-in.
async function server(t: test.TestContext, body: string) {
  const f = await runOperationFixture(t), host = await standIn(t, body);
  f.panel.runner.findForeign = async () => [];
  f.panel.runner.start = (request: object) => f.start({ ...request, hostExe: process.execPath, hostArgs: [host.script], acquisitionHelper: undefined });
  const press = async () => {
    const reply = await f.client.act('desk', 'run', { mode: 'built' });
    if (reply.status !== 202) return { status: reply.status, error: reply.json.error as string | undefined };
    const job = await f.done(reply.json.id); return { status: job.state === 'done' ? 200 : 409, error: job.error as string | undefined };
  };
  return { f, host, press };
}

test('Play through the server fails at once for a host that exits at once', { timeout: 30_000 }, async t => {
  const { f, press } = await server(t, `console.log('    0.050 [host] ERROR no display'); process.exit(1);`);
  const began = Date.now(), reply = await press();
  assert.notEqual(reply.status, 200); assert.match(reply.error!, /the host reported an error: no display/);
  assert.ok(Date.now() - began < 8000);
  assert.equal(f.panel.runner.state().phase, 'idle'); assert.equal(f.panel.activeRun, null);
});

test('Play through the server closes a host that never reports and says so', { timeout: 40_000 }, async t => {
  const { f, host, press } = await server(t, `process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`);
  f.panel.runner.firstStatusTimeoutMs = 600;
  const reply = await press();
  assert.notEqual(reply.status, 200); assert.match(reply.error!, /the host reported no status within/);
  const [pid] = await host.spawned(); await until('the host to end', () => !alive(pid));
  assert.equal(f.panel.runner.state().phase, 'idle');
});

test('two Plays at once through the server start one host', { timeout: 40_000 }, async t => {
  const { f, host, press } = await server(t, `setTimeout(() => console.log(${JSON.stringify(STAND_IN_STATUS)}), 500); process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`);
  const replies = await Promise.all([press(), press()]);
  assert.equal(replies.filter(r => r.status === 200).length, 1, JSON.stringify(replies));
  assert.equal((await host.spawned()).length, 1, 'the second press never reaches the host program');
  assert.equal(f.panel.runner.state().phase, 'running');
  await f.panel.runner.stop(2000);
});
