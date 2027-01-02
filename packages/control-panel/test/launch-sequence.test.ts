import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { HttpError } from '../src/http.ts';
import { taskkill } from '../src/host-process.ts';
import { LaunchSequence, browserLaunchKey, desktopLaunchKey, launchPlatformOf, type LaunchSequencePorts } from '../src/features/run/launch-sequence.ts';
import type { Job } from '../src/jobs.ts';
import { barrier, runOperationFixture } from './run-operation.fixture.ts';

// Intent (XR2-1125 part one-launch-sequence, the captain's ask to make launching reliable): one launch sequence owns every
// Play on Browser and Desktop. The lock is taken at the door, Stop ends a launch at any step, a refused or stopped launch frees
// Play at once, and a failed launch writes one log line. Everything outside the panel (the browser, the host) is a stand-in;
// the press comes in over HTTP, so admission, the job queue and the launch lock are the panel's own.

type Fixture = Awaited<ReturnType<typeof runOperationFixture>>;
const until = async (what: string, ready: () => boolean, ms = 10_000) => { const end = Date.now() + ms; while (!ready()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 10)); } };
const settled = async (f: Fixture, reply: { status: number; json: any }) => {
  if (reply.status !== 202) return { status: reply.status, error: reply.json.error as string | undefined, reason: reply.json.details?.reason as string | undefined };
  const job = await f.done(reply.json.id);
  return { status: job.state === 'done' ? 200 : job.state === 'cancelled' ? 499 : 409, error: job.error as string | undefined, reason: undefined };
};

/** A fixture whose admission waits at the run settings read, the step a press spends up to 6 s in on a loaded PC. */
async function gated(t: test.TestContext, { gateAdmission = true } = {}) {
  const f = await runOperationFixture(t), gate = barrier(), reads = { count: 0 }, lines: string[] = [];
  const capture = f.panel.runSettings.capture.bind(f.panel.runSettings);
  f.panel.runSettings.capture = async (...args: unknown[]) => { reads.count++; if (gateAdmission) await gate.opened; return capture(...args); };
  (f.panel.launches as any).ports.log = (line: string) => lines.push(line);
  const killed: number[] = [], child = Object.assign(new EventEmitter(), { pid: 4321, exitCode: null as number | null });
  f.panel.runner.kill = async (pid: number) => { killed.push(pid); child.exitCode = 0; child.emit('exit', 0); child.emit('close', 0); };
  return { f, gate, reads, lines, killed, child, stop: () => f.client.request('POST', '/api/run/stop') };
}
const press = (f: Fixture, id: 'desk' | 'page', mode = 'built') => f.client.act(id, id === 'desk' ? 'run' : 'preview', { mode });
const apps = [['Browser', 'page'], ['Desktop', 'desk']] as const;

for (const [platform, id] of apps) {
  test(`a second press on ${platform} during admission is answered at once, starts nothing and reads as in progress`, { timeout: 30_000 }, async t => {
    const { f, gate, reads } = await gated(t);
    const first = press(f, id);
    await until('the first press to reach admission', () => reads.count === 1);
    const began = Date.now(), second = await press(f, id);
    assert.equal(second.status, 409); assert.equal(second.json.details.reason, 'launch-in-progress');
    assert.ok(Date.now() - began < 2000, 'answered while the first is still in admission');
    assert.equal(reads.count, 1, 'the refused press read no run settings');
    gate.open();
    assert.equal((await settled(f, await first)).status, 200);
    assert.equal(f.started.length + f.opened.length, 1, 'one launch started');
  });

  test(`Stop during admission on ${platform} ends the launch before anything starts and frees Play`, { timeout: 30_000 }, async t => {
    const { f, gate, reads, stop } = await gated(t);
    const first = press(f, id);
    await until('the press to reach admission', () => reads.count === 1);
    assert.equal((await stop()).status, 200);
    const reply = await settled(f, await first);
    assert.equal(reply.status, 409); assert.equal(reply.reason, 'launch-stopped');
    gate.open(); await new Promise(r => setTimeout(r, 200));
    assert.equal(f.started.length + f.opened.length, 0, 'nothing opened after Stop');
    assert.equal(f.panel.runner.state().phase, 'idle');
    assert.equal((await settled(f, await press(f, id))).status, 200, 'Play works again at once');
  });
}

test('Stop during the browser window wait ends the browser and leaves nothing running', { timeout: 30_000 }, async t => {
  const { f, killed, child, stop } = await gated(t, { gateAdmission: false }), waiting = barrier();
  f.panel.launchBrowser = async (_url: string, _port: number, _placement: unknown, _fullscreen: boolean, launch: { started: (c: unknown) => void; current: () => boolean }) => {
    launch.started(child); waiting.open();
    while (launch.current()) await new Promise(r => setTimeout(r, 10));
    throw new Error('The launch was stopped');
  };
  const first = press(f, 'page');
  await waiting.opened;
  assert.equal((await stop()).status, 200);
  const reply = await first;
  assert.equal(reply.status, 409); assert.equal(reply.json.details.reason, 'launch-stopped');
  assert.deepEqual(killed, [4321]); assert.equal(f.panel.runner.state().phase, 'idle'); assert.equal(f.panel.previewProjection, null);
  f.panel.launchBrowser = async () => ({ once() {}, on() {}, exitCode: null, pid: 1 });
  assert.equal((await settled(f, await press(f, 'page'))).status, 200, 'Play works again at once');
});

test('Stop during the Dev server wait ends the launch and leaves no browser or server', { timeout: 30_000 }, async t => {
  const { f, stop } = await gated(t, { gateAdmission: false }), waiting = barrier(), opened: string[] = [];
  const manifest = path.join(f.workspace, 'projects/unsorted/page/xrb-project.json');
  await fs.writeFile(manifest, JSON.stringify({ name: 'page', kind: 'app', entry: 'dist', target: 'webxr', inputs: ['mouse', 'keyboard'], scripts: { dev: 'dev-stand-in' } }));
  f.panel.ensureDevInstalled = async () => {};
  f.panel.launchBrowser = async (url: string) => { opened.push(url); return { once() {}, on() {}, exitCode: null, pid: 1 }; };
  f.panel.runner.startDev = async (_request: unknown, current: () => boolean) => { waiting.open(); while (current()) await new Promise(r => setTimeout(r, 10)); throw new Error('The launch was stopped'); };
  const first = press(f, 'page', 'dev');
  await waiting.opened;
  assert.equal((await stop()).status, 200);
  const reply = await settled(f, await first);
  assert.equal(reply.status, 409, JSON.stringify(reply)); assert.equal(reply.reason, 'launch-stopped');
  assert.deepEqual(opened, []); assert.equal(f.panel.runner.state().phase, 'idle');
});

test('Stop while the Desktop host is being waited for ends the launch and leaves no host', { timeout: 30_000 }, async t => {
  const { f, stop } = await gated(t, { gateAdmission: false }), waiting = barrier(), seen: string[] = [], recording = f.panel.runner.start;
  f.panel.runner.start = async (request: { launch: { stopped: () => boolean; enter: (s: string) => void } }) => {
    request.launch.enter('start'); waiting.open();
    while (!request.launch.stopped()) await new Promise(r => setTimeout(r, 10));
    seen.push('cancelled'); throw new Error('The launch was stopped');
  };
  const first = press(f, 'desk');
  await waiting.opened;
  assert.equal((await stop()).status, 200);
  const reply = await settled(f, await first);
  assert.notEqual(reply.status, 200); await until('the host wait to end', () => seen.length === 1);
  assert.equal(f.panel.runner.state().phase, 'idle'); assert.equal(f.panel.activeRun, null);
  f.panel.runner.start = recording;
  assert.equal((await settled(f, await press(f, 'desk'))).status, 200, 'Play works again at once');
});

for (const [platform, id] of apps) {
  test(`a failed ${platform} launch writes one log line with app, platform, step, times and evidence, and Play can be pressed again`, { timeout: 30_000 }, async t => {
    const { f, lines } = await gated(t, { gateAdmission: false }), recording = f.panel.runner.start;
    if (platform === 'Browser') f.panel.launchBrowser = async () => { throw new HttpError(409, 'Right screen: the browser window did not appear within 15 seconds', { reason: 'preview-window-missing' }); };
    else f.panel.runner.start = async (request: { launch: { enter: (s: string) => void } }) => { request.launch.enter('Dev server'); throw new Error('the dev server exited with code 1'); };
    const refused = await settled(f, await press(f, id));
    assert.notEqual(refused.status, 200);
    const mine = lines.filter(line => line.includes(`${platform} launch of ${id} failed`));
    assert.equal(mine.length, 1, lines.join('\n'));
    assert.match(mine[0], platform === 'Browser'
      ? /failed at start \((?:door \d+ ms, )?admission \d+ ms.*prepare \d+ ms.*\): preview-window-missing: Right screen: the browser window did not appear/
      : /failed at Dev server \((?:door \d+ ms, )?admission \d+ ms.*prepare \d+ ms.*\): the dev server exited with code 1/);
    if (platform === 'Browser') f.panel.launchBrowser = async () => ({ once() {}, on() {}, exitCode: null, pid: 1 });
    else f.panel.runner.start = recording;
    assert.equal((await settled(f, await press(f, id))).status, 200, 'the refused launch left no lock behind');
  });
}

test('the lock is released once, whatever way a launch ends, and a held lock refuses the next begin at once', () => {
  const lines: string[] = []; let holds = 0, releases = 0, freed = 0;
  const sequence = new LaunchSequence({ hold: () => { holds++; return () => { releases++; }; }, released: () => { freed++; }, jobs: { wait: async () => { throw new Error('no job'); }, cancel: () => {}, activeIds: () => [], isQueued: () => true }, log: line => lines.push(line) });
  const first = sequence.begin('app', 'Browser'); first.holdPreparing(); first.holdPreparing();
  assert.throws(() => sequence.begin('other', 'Desktop'), /already being launched/);
  first.settle(); first.settle();
  assert.deepEqual({ holds, releases, freed }, { holds: 1, releases: 1, freed: 1 });
  assert.doesNotThrow(() => sequence.begin('other', 'Desktop').settle());
});

test('Stop before a Play press reaches its door cancels it: nothing starts and Play works again', { timeout: 30_000 }, async t => {
  const { f, stop } = await gated(t, { gateAdmission: false }), yielded = barrier(), gate = barrier(), yieldBackground = f.panel.yieldBackground.bind(f.panel);
  let held = false;
  f.panel.yieldBackground = async () => { if (!held) { held = true; yielded.open(); await gate.opened; } return yieldBackground(); };
  const first = press(f, 'page');
  await yielded.opened;
  assert.equal((await stop()).status, 200);
  gate.open();
  const reply = await first;
  assert.equal(reply.status, 409); assert.equal(reply.json.details.reason, 'launch-stopped');
  assert.equal(f.opened.length, 0); f.panel.yieldBackground = yieldBackground;
  assert.equal((await settled(f, await press(f, 'page'))).status, 200);
});

for (const [platform, id] of apps) {
  test(`Stop on a ${platform} launch waiting in the job queue cancels the job, starts nothing and frees Play`, { timeout: 30_000 }, async t => {
    const { f, stop } = await gated(t, { gateAdmission: false }), held = f.hold();
    f.panel.preparationNeeded = async () => true;
    const queued = await press(f, id);
    assert.equal(queued.status, 202);
    assert.equal((await stop()).status, 200);
    assert.equal(f.panel.jobs.get(queued.json.id).state, 'cancelled');
    held.gate.open(); await f.done(held.job.id);
    assert.equal(f.started.length + f.opened.length, 0);
    f.panel.preparationNeeded = async () => false;
    assert.equal((await settled(f, await press(f, id))).status, 200, 'the cancelled launch left no lock behind');
  });

  test(`a ${platform} press repeated while its launch waits in the queue attaches to that job; another action is refused at the door`, { timeout: 30_000 }, async t => {
    const { f } = await gated(t, { gateAdmission: false }), held = f.hold();
    f.panel.preparationNeeded = async () => true;
    const first = await press(f, id), again = await press(f, id), other = await press(f, id, 'dev');
    assert.equal(again.status, 202); assert.equal(again.json.id, first.json.id);
    assert.equal(other.status, 409); assert.equal(other.json.details.reason, 'launch-in-progress');
    assert.equal((await f.client.act(id, id === 'desk' ? 'run' : 'preview', { mode: 'built', unknown: true })).status, 400, 'an invalid body is not acknowledged as the running launch');
    held.gate.open(); await f.done(held.job.id); await f.done(first.json.id);
  });

  test(`a ${platform} launch that fails in the job queue logs its real step and evidence once`, { timeout: 30_000 }, async t => {
    const { f, lines } = await gated(t, { gateAdmission: false });
    f.panel.preparationNeeded = async () => true;
    if (platform === 'Browser') f.panel.launchBrowser = async () => { throw new HttpError(409, 'Right screen: the browser window did not appear', { reason: 'preview-window-missing' }); };
    else f.panel.runner.start = async (request: { launch: { enter: (s: string) => void } }) => { request.launch.enter('Dev server'); throw new HttpError(400, 'the dev server exited', 'line one\nvite: port in use'); };
    const reply = await press(f, id);
    assert.equal(reply.status, 202); assert.equal((await f.done(reply.json.id)).state, 'failed');
    const mine = lines.filter(line => line.includes(`${platform} launch of ${id} failed`));
    assert.equal(mine.length, 1, lines.join('\n'));
    assert.match(mine[0], platform === 'Browser' ? /failed at start .*preview-window-missing: Right screen/ : /failed at Dev server .*the dev server exited \| line one \| vite: port in use/);
    assert.doesNotMatch(mine[0], /failed at queue/);
  });
}

test('Jobs Cancel on a running launch job stops its launch like Stop does', { timeout: 30_000 }, async t => {
  const { f } = await gated(t, { gateAdmission: false }), waiting = barrier(), seen: string[] = [];
  f.panel.preparationNeeded = async () => true;
  f.panel.runner.start = async (request: { launch: { stopped: () => boolean } }) => {
    waiting.open();
    while (!request.launch.stopped()) await new Promise(r => setTimeout(r, 10));
    seen.push('stopped'); throw new Error('The launch was stopped');
  };
  let runnerStops = 0;
  f.panel.runner.stop = async () => { runnerStops++; };
  const queued = await press(f, 'desk');
  await waiting.opened;
  assert.equal((await f.client.request('POST', `/api/jobs/${queued.json.id}/cancel`)).status, 200);
  assert.equal((await f.done(queued.json.id)).state, 'cancelled');
  assert.deepEqual(seen, ['stopped'], 'the launch itself was told to stop, not only the job');
  assert.equal(runnerStops, 1, 'the runner this launch reserved was stopped once, by the one shared shutdown');
  f.panel.preparationNeeded = async () => false; f.panel.runner.start = async () => {};
  assert.equal((await settled(f, await press(f, 'desk'))).status, 200);
});

test('Stop resolves only once the launch has finished its own work and let go of the lock', async () => {
  let freed = 0;
  const sequence = new LaunchSequence({ hold: () => () => {}, released: () => { freed++; }, jobs: { wait: async () => { throw new Error('no job'); }, cancel: () => {}, activeIds: () => [], isQueued: () => true }, log: () => {} });
  const launch = sequence.begin('app', 'Browser'), ending = barrier();
  const work = (async () => { await ending.opened; launch.settle(); })();
  let stopped = false;
  const stopping = sequence.stop().then(() => { stopped = true; });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(launch.stopped, true); assert.equal(stopped, false, 'the owned work is still running');
  ending.open(); await work; await stopping;
  assert.equal(freed, 1);
});

test('Stop answers only after the browser launch it stopped has finished unwinding', { timeout: 30_000 }, async t => {
  const { f, stop, child } = await gated(t, { gateAdmission: false }), waiting = barrier(); let unwound = false;
  f.panel.launchBrowser = async (_url: string, _port: number, _placement: unknown, _fullscreen: boolean, launch: { started: (c: unknown) => void; current: () => boolean }) => {
    launch.started(child); waiting.open();
    while (launch.current()) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 400)); unwound = true;
    throw new Error('The launch was stopped');
  };
  const first = press(f, 'page');
  await waiting.opened;
  assert.equal((await stop()).status, 200);
  assert.equal(unwound, true, 'the launch let go of its lock and state before Stop answered');
  assert.equal((await first).json.details.reason, 'launch-stopped');
});

const unit = (jobs: Partial<LaunchSequencePorts['jobs']> = {}) => {
  const lines: string[] = [], events: string[] = [], cancelled: number[] = [];
  const sequence = new LaunchSequence({ hold: () => () => { events.push('unhold'); }, released: () => { events.push('freed'); },
    jobs: { wait: async job => job, cancel: id => { cancelled.push(id); }, activeIds: () => [], isQueued: () => true, ...jobs }, log: line => lines.push(line) });
  return { sequence, lines, events, cancelled };
};

test('a second Play is refused at dispatch while another waits for the door or runs unqueued, and Stop cancels the one waiting', () => {
  const { sequence } = unit(), first = {}, second = {};
  const end = sequence.expect(first);
  assert.throws(() => sequence.expect(second), /already being launched/);
  sequence.cancelWaiting();
  assert.throws(() => sequence.begin('app', 'Browser', first), /stopped/);
  end();
  const launch = sequence.begin('app', 'Browser');
  assert.throws(() => sequence.expect({}), /already being launched/, 'a launch already running, not queued');
  launch.settle();
  assert.doesNotThrow(() => sequence.expect({})());
});

test('the lock stays until the shutdown that follows Stop has ended, and Stop itself resolves before that', async () => {
  const { sequence, events } = unit(), launch = sequence.begin('app', 'Browser');
  launch.holdPreparing();
  let finishCleanup!: () => void;
  launch.after(new Promise<void>(resolve => { finishCleanup = resolve; }));
  const stopped = sequence.stop();
  launch.settle();
  await stopped;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(events, [], 'still held while cleanup runs');
  assert.throws(() => sequence.begin('next', 'Browser'), /already being launched/);
  finishCleanup();
  await launch.finished;
  assert.deepEqual(events, ['unhold', 'freed']);
  assert.doesNotThrow(() => sequence.begin('next', 'Browser').settle());
});

test('Stop cancels a web build the launch started, and leaves a build that was already running alone', async () => {
  const running = { id: 7, state: 'running', lines: [] } as unknown as Job, fresh = { id: 8, state: 'running', lines: [] } as unknown as Job;
  let end!: (job: Job) => void;
  const ended = new Promise<Job>(resolve => { end = resolve; });
  const cancelled: number[] = [], { sequence } = unit({ activeIds: () => [7], wait: job => job.id === 8 ? ended : new Promise<Job>(() => {}), cancel: id => { cancelled.push(id); end(fresh); } });
  const own = sequence.begin('app', 'Browser'), ownBuild = own.build(() => fresh).catch(() => {});
  own.stop(); assert.deepEqual(cancelled, [8]); own.settle(); await ownBuild;
  const borrower = sequence.begin('app', 'Browser'), borrowed = borrower.build(() => running).catch(error => error);
  borrower.stop(); assert.match(String(await borrowed), /stopped/); assert.deepEqual(cancelled, [8], 'the independent build was not cancelled');
});

test('a queued job that fails before its own work names the prerequisite step and keeps the job output in the one line', async () => {
  const job = { id: 3, state: 'failed', error: 'Could not prepare Plugin services', lines: ['one', 'two', 'npm ERR! missing'] } as unknown as Job;
  const { sequence, lines } = unit({ wait: async () => job }), launch = sequence.begin('app', 'Desktop');
  launch.enter('admission'); launch.enter('queue'); launch.handOver(job);
  await launch.finished;
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /Desktop launch of app failed at prerequisites \((?:door \d+ ms, )?admission \d+ ms, prerequisites \d+ ms\): Could not prepare Plugin services \| one \| two \| npm ERR! missing/);
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('Stop during the Dev server wait returns only after the Dev server process, a real child, has exited', { timeout: 30_000 }, async t => {
  const { f, stop } = await gated(t, { gateAdmission: false }), waiting = barrier();
  const manifest = path.join(f.workspace, 'projects/unsorted/page/xrb-project.json');
  await fs.writeFile(manifest, JSON.stringify({ name: 'page', kind: 'app', entry: 'dist', target: 'webxr', inputs: ['mouse', 'keyboard'], scripts: { dev: 'dev-stand-in' } }));
  f.panel.ensureDevInstalled = async () => {};
  f.panel.launchBrowser = async () => ({ once() {}, on() {}, exitCode: null, pid: 1 });
  let server!: ReturnType<typeof spawn>;
  t.after(() => { if (server?.pid && alive(server.pid)) server.kill(); });
  (f.panel.runner as unknown as { kill: typeof taskkill }).kill = taskkill;
  f.panel.runner.startDev = async (_request: unknown, current: () => boolean) => {
    // Started here, as the runner starts the Dev server, so the tracker's launch cutoff applies to it as it does in a launch.
    server = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
    (f.panel.runner as unknown as { dev: unknown }).dev = server; (f.panel.runner as unknown as { devTracker: { track(c: unknown): void } }).devTracker.track(server); waiting.open();
    while (current()) await new Promise(r => setTimeout(r, 10));
    throw new Error('The launch was stopped');
  };
  const first = press(f, 'page', 'dev');
  await waiting.opened;
  assert.ok(server.pid && alive(server.pid), 'the Dev server is running before Stop');
  assert.equal((await stop()).status, 200);
  assert.equal(alive(server.pid!), false, 'the Dev server process had exited when Stop answered');
  assert.equal((await settled(f, await first)).reason, 'launch-stopped');
});

test('a press that arrived beside a queued launch is refused, not started as a new Play, when that launch ends meanwhile', async () => {
  const job = { id: 5, state: 'done', lines: [] } as unknown as Job, { sequence } = unit({ wait: async () => job });
  const queued = sequence.begin('app', 'Browser'); queued.handOver(job);
  const overlap = {}, end = sequence.expect(overlap);
  await queued.finished;
  assert.throws(() => sequence.begin('app', 'Browser', overlap), /already being launched/);
  end();
  assert.doesNotThrow(() => sequence.begin('app', 'Browser', {}).settle());
});

test('a press is bound to the queued launch it arrived beside, not to a replacement queued before its lookup resumed', async () => {
  const job = { id: 5, state: 'done', lines: [] } as unknown as Job, { sequence } = unit({ wait: async () => job });
  const first = sequence.begin('app', 'Browser'); first.handOver(job);
  const press = {}; sequence.expect(press);
  await first.finished;
  const replacement = sequence.begin('app', 'Browser', {});
  assert.equal(sequence.holderOf(press), first);
  assert.notEqual(sequence.holderOf(press), replacement);
  sequence.cancelWaiting();
  assert.throws(() => sequence.throwIfCancelled(press), /stopped/);
  replacement.settle();
});

test('a press beside a launch whose job already runs or is cancelling is refused at dispatch, before any wait or body read', () => {
  let queued = true;
  const job = { id: 9, state: 'queued', lines: [] } as unknown as Job, { sequence } = unit({ wait: () => new Promise<Job>(() => {}), isQueued: () => queued });
  sequence.begin('app', 'Browser').handOver(job);
  assert.doesNotThrow(() => sequence.expect({})());
  queued = false;
  assert.throws(() => sequence.expect({}), /already being launched/);
});

test('a Play is read from the decoded project route and its action, as the projects router reads it', () => {
  const seg = (p: string) => ['api', ...p.split('/').filter(Boolean).map(decodeURIComponent)];
  assert.equal(launchPlatformOf('POST', seg('projects/desk/run')), 'Desktop');
  assert.equal(launchPlatformOf('POST', seg('projects/desk/%72un')), 'Desktop');
  assert.equal(launchPlatformOf('POST', seg('projects/archive/example/preview')), 'Browser');
  assert.equal(launchPlatformOf('POST', seg('projects/workspace:archive/example/headset-run')), 'Headset');
  assert.equal(launchPlatformOf('POST', seg('projects/archive/run')), null, 'archive/run is an archived project with no action');
  assert.equal(launchPlatformOf('POST', seg('projects/desk/x/run')), null);
  assert.equal(launchPlatformOf('GET', seg('projects/desk/run')), null);
});

// Stop and the shared plugin scan: a launch stopped while its plugin update runs ends only once that scan ended, even when
// the update's own deadline passed first, and a Stop that cancelled a Play before its door waits for the scan too.
function unitSequence(shared?: () => Promise<void>) {
  const lines: string[] = [];
  const sequence = new LaunchSequence({ hold: () => () => {}, released: () => {}, log: line => lines.push(line),
    jobs: { wait: async () => { throw new Error('unused'); }, cancel: () => {}, activeIds: () => [], isQueued: () => false } });
  // A press that is expected joins the shared scan, as the server's dispatch does when it synchronizes plugin services.
  if (shared) { const expect = sequence.expect.bind(sequence); sequence.expect = (request, ...rest) => { const release = expect(request, ...rest); sequence.joinScan(request, shared()); return release; }; }
  return { sequence, lines };
}

test('a stopped launch waits for the plugin scan its update outlived before it ends as stopped', async () => {
  const { sequence } = unitSequence();
  const launch = sequence.begin('desk', 'Desktop');
  const scan = barrier(), update = barrier();
  let ended = false;
  const joined = launch.join(update.opened.then(() => { throw new HttpError(503, 'Plugin discovery is still running'); }), () => scan.opened).then(() => 'ok', error => { ended = true; return (error as HttpError).details; });
  launch.stop();
  update.open();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(ended, false, 'the stopped launch waits for the scan the update did not wait for');
  scan.open();
  assert.deepEqual(await joined, { reason: 'launch-stopped' });
});

test('a launch that is not stopped reports its update failure as it is', async () => {
  const { sequence } = unitSequence();
  const launch = sequence.begin('desk', 'Desktop');
  await assert.rejects(launch.join(Promise.reject(new HttpError(503, 'late')), () => new Promise(() => {})), /late/);
});

test('Stop that cancelled a Play before its door answers once the shared scan ended', async () => {
  const scan = barrier();
  const { sequence } = unitSequence(() => scan.opened);
  const release = sequence.expect({}, 'Browser', 'page');
  let stopped = false;
  const stopping = sequence.stop().then(() => { stopped = true; });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(stopped, false);
  scan.open(); await stopping;
  release();
});

test('the failure line splits the queue from the prerequisites once the job body began, and keeps its app name on one line', async () => {
  const lines: string[] = [];
  let finishJob!: (job: Job) => void;
  const ports: LaunchSequencePorts = { hold: () => () => {}, released: () => {}, log: line => lines.push(line),
    jobs: { wait: () => new Promise<Job>(resolve => { finishJob = resolve; }), cancel: () => {}, activeIds: () => [], isQueued: () => false } };
  let clock = 0;
  ports.now = () => clock;
  const sequence = new LaunchSequence(ports);
  const launch = sequence.begin('my\napp', 'Browser');
  launch.enter('queue');
  launch.handOver({ id: 1 } as Job);
  clock = 1000; // the body began: 200 ms of the first second was the queue, the rest prerequisites
  launch.enter('admission');
  clock = 1300;
  await launch.captured(async () => { throw new Error('the body failed'); })().catch(() => {});
  finishJob({ id: 1, state: 'failed', queuedMs: 0, startedMs: 200, lines: [], error: 'the body failed' } as unknown as Job);
  await launch.finished;
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /launch of my app failed at admission \(door 0 ms, queue 200 ms, prerequisites 800 ms, admission 300 ms\)/);
});

function sequenceWithClock() {
  const lines: string[] = [], clock = { now: 0 };
  const ports: LaunchSequencePorts = { hold: () => () => {}, released: () => {}, log: line => lines.push(line),
    jobs: { wait: async job => job, cancel: () => {}, activeIds: () => [], isQueued: () => false }, now: () => clock.now };
  return { lines, clock, sequence: new LaunchSequence(ports) };
}

test('a request body that is refused after the lock was taken logs the time the door spent, not "no step finished"', () => {
  const { lines, clock, sequence } = sequenceWithClock();
  const launch = sequence.begin('desk', 'Desktop');
  clock.now = 700; // the body arrived late and was malformed
  launch.fail(new HttpError(400, 'standalone preview mode must be built or dev'));
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /Desktop launch of desk failed at door \(door 700 ms\): standalone preview mode/);
  assert.doesNotMatch(lines[0]!, /no step finished/);
});

test('the whole failure line stays within its limit, keeping the app, each stage time, the cause and the last evidence, whatever the app label and output', () => {
  const { lines, clock, sequence } = sequenceWithClock();
  const launch = sequence.begin(`marker-one/${'long-path/'.repeat(100)}app`, 'Browser');
  for (const [step, at] of [['admission', 110], ['queue', 340], ['prerequisites', 1000], ['body', 1730]] as const) { clock.now = at; launch.enter(step); }
  clock.now = 2500;
  const output = Array.from({ length: 12 }, (_, i) => `output line ${i} ${'y'.repeat(300)}`); output.push('the last line\r\nof evidence');
  (launch as any).evidence = output;
  launch.fail(new Error(`the cause\r\nfirst\nsecond ${'z'.repeat(1000)}`));
  const line = lines[0]!;
  assert.ok(line.length <= 2000, `${line.length} characters`);
  assert.match(line, /^\[panel\] Browser launch of marker-one\/long-path\//, 'the app stays identifiable by its distinctive start');
  assert.equal(lines.length, 1); assert.doesNotMatch(line, /[\r\n]/, 'one physical line');
  assert.match(line, /failed at body \(door 110 ms, admission 230 ms, queue 660 ms, prerequisites 730 ms, body 770 ms\): the cause first second z+/);
  assert.ok(line.endsWith('the last line of evidence'), line.slice(-120));
});

for (const [platform, id] of apps) {
  test(`Stop over HTTP answers only once the plugin scan a ${platform} Play waited in before its door has ended`, { timeout: 30_000 }, async t => {
    const f = await runOperationFixture(t), scan = barrier(), inSync = barrier();
    f.panel.synchronizePluginServices = async () => { inSync.open(); await scan.opened; };
    (f.panel.plugins as any).scanSettled = () => scan.opened;
    const first = press(f, id);
    await inSync.opened;
    let stopped = false;
    const stopping = f.client.request('POST', '/api/run/stop').then(reply => { stopped = true; return reply; });
    await new Promise(r => setTimeout(r, 300));
    assert.equal(stopped, false, 'Stop waits for the scan the cancelled Play was in');
    scan.open();
    assert.equal((await stopping).status, 200);
    assert.equal((await settled(f, await first)).reason, 'launch-stopped');
    assert.equal(f.started.length + f.opened.length, 0);
  });
}

test('a runner Stop that fails still finishes the rest of the shutdown and then reports the failure', async t => {
  const f = await runOperationFixture(t);
  let meshStops = 0;
  (f.panel as any).stopMesh = async () => { meshStops++; return true; };
  let runnerStops = 0;
  f.panel.runner.stop = async () => { runnerStops++; throw new Error('Stop could not confirm the end of the Dev server'); };
  const reply = await f.client.request('POST', '/api/run/stop');
  assert.notEqual(reply.status, 200);
  assert.match(JSON.stringify(reply.json), /could not confirm the end of the Dev server/, 'the reply carries the actual cleanup error');
  assert.ok(meshStops >= 1, 'the mesh child was still stopped');
  f.panel.runner.stop = async () => { runnerStops++; };
  assert.equal((await f.client.request('POST', '/api/run/stop')).status, 200, 'the failed shutdown left no flight behind: the retry runs its own shutdown');
  assert.equal(runnerStops, 2, 'one runner Stop per request, the retry not joined to the failed one');
});

test('the failure line counts a body that fails before its first step as the body, after the queue and prerequisites', async () => {
  const lines: string[] = [];
  let finishJob!: (job: Job) => void, clock = 0;
  const sequence = new LaunchSequence({ hold: () => () => {}, released: () => {}, log: line => lines.push(line), now: () => clock,
    jobs: { wait: () => new Promise<Job>(resolve => { finishJob = resolve; }), cancel: () => {}, activeIds: () => [], isQueued: () => false } });
  const launch = sequence.begin('app', 'Desktop');
  launch.enter('queue'); launch.handOver({ id: 1 } as Job);
  clock = 1000;
  await launch.captured(async () => { clock = 1400; throw new Error('the project lock failed'); })().catch(() => {});
  finishJob({ id: 1, state: 'failed', queuedMs: 0, startedMs: 200, lines: [], error: 'x' } as unknown as Job);
  await launch.finished;
  assert.match(lines[0]!, /failed at body \(door 0 ms, queue 200 ms, prerequisites 800 ms, body 400 ms\)/);
});

test('Stop tells the admitted launch before it waits for a cancelled Play\'s plugin scan', async () => {
  const scan = barrier();
  const { sequence } = unitSequence(() => scan.opened);
  const release = sequence.expect({}, 'Browser', 'page');
  const launch = sequence.begin('desk', 'Desktop');
  let signalled = false; launch.onStop(() => { signalled = true; });
  const stopping = sequence.stop();
  assert.equal(signalled, true, 'the admitted launch was cancelled before the scan ended');
  launch.settle(); scan.open(); await stopping; release();
});

test('a Stop that joins another shutdown waits for the scan of the Play dispatch cancelled', async () => {
  const scan = barrier();
  const { sequence } = unitSequence(() => scan.opened);
  const release = sequence.expect({}, 'Browser', 'page');
  sequence.cancelWaiting();
  let joined = false;
  const joiner = sequence.scansSettled().then(() => { joined = true; });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(joined, false, 'the joining Stop waits for the scan');
  scan.open(); await joiner; release();
});

test('a Stop waits only for the scan of the Play it cancelled, not for a scan another request started', async () => {
  const mine = barrier(), other = barrier();
  const { sequence } = unitSequence();
  const a = {}, b = {};
  // b joined a scan, then left the waiting set (it reached its door or was answered); only a is still waiting when Stop cancels.
  const releaseB = sequence.expect(b, 'Browser', 'page');
  sequence.joinScan(b, other.opened);
  releaseB();
  const releaseA = sequence.expect(a, 'Browser', 'page');
  sequence.joinScan(a, mine.opened);
  sequence.cancelWaiting();
  let joined = false;
  const joiner = sequence.scansSettled().then(() => { joined = true; });
  try {
    await new Promise(r => setTimeout(r, 30));
    assert.equal(joined, false, 'Stop waits for the cancelled Play\'s own scan');
    mine.open();
    // A local deadline: a join that wrongly waits for the other scan fails here instead of hanging, and the finally releases both gates.
    await Promise.race([joiner, new Promise(r => setTimeout(r, 1_000))]);
    assert.equal(joined, true, 'and is done once that scan ended, while the other request\'s scan is still held');
  } finally { mine.open(); other.open(); releaseA(); }
});

test('two Stops over HTTP while the runner\'s cleanup is held run one runner Stop, and both answer only once it ended, with its failure', async t => {
  const f = await runOperationFixture(t);
  const gate = barrier();
  let calls = 0;
  f.panel.runner.stop = async () => { calls++; await gate.opened; throw new Error('Stop could not confirm the end of the Dev server'); };
  try {
    let first = false, second = false;
    const a = f.client.request('POST', '/api/run/stop').then(r => { first = true; return r; });
    // The first Stop is observed inside the held runner shutdown before the second is sent, so the second has a running shutdown to join.
    for (let i = 0; i < 100 && calls === 0; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(calls, 1, 'the first Stop reached the runner shutdown');
    // The second Stop is observed joining the held shutdown (the join is the only caller of scansSettled), not merely given time to arrive.
    let joins = 0;
    const realSettled = (f.panel as any).launches.scansSettled.bind((f.panel as any).launches);
    (f.panel as any).launches.scansSettled = () => { joins++; return realSettled(); };
    const b = f.client.request('POST', '/api/run/stop').then(r => { second = true; return r; });
    for (let i = 0; i < 100 && joins === 0; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(joins, 1, 'the second Stop joined the running shutdown');
    assert.deepEqual([first, second], [false, false], 'neither Stop answers while the cleanup is held');
    assert.equal(calls, 1, 'one runner Stop for both');
    gate.open();
    const [ra, rb] = await Promise.all([a, b]);
    for (const reply of [ra, rb]) { assert.notEqual(reply.status, 200); assert.match(JSON.stringify(reply.json), /Dev server/); }
    assert.equal(calls, 1);
  } finally { gate.open(); f.panel.runner.stop = async () => {}; }
});

test('a joined Stop whose shutdown failed still waits for the cancelled Play\'s scan before it reports the failure', async t => {
  const f = await runOperationFixture(t);
  const scan = barrier();
  let settled = false;
  const joined = (f.panel as any).allSettledThenFail(Promise.reject(new Error('Stop could not confirm the end of the Dev server')), scan.opened).then(() => 'ok', (error: Error) => { settled = true; return error.message; });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(settled, false, 'the failure waits for the scan');
  scan.open();
  assert.match(await joined, /could not confirm the end of the Dev server/);
});

test('Stop reports the runner and mesh failures together, after both ended', async t => {
  const f = await runOperationFixture(t);
  (f.panel as any).stopMesh = async () => false;
  f.panel.runner.stop = async () => { throw new Error('Stop could not confirm the end of the Dev server'); };
  const reply = await f.client.request('POST', '/api/run/stop');
  assert.notEqual(reply.status, 200);
  assert.match(JSON.stringify(reply.json), /Dev server.*mesh child/);
  f.panel.runner.stop = async () => {};
});

// A path the projects router does not route as a launch never reserves the door, cancels a waiting Play or reads as a second Play.
test('an unrouted or malformed launch path over HTTP neither refuses nor cancels a Play that waits at its door', { timeout: 30_000 }, async t => {
  const { f, gate, reads } = await gated(t), first = press(f, 'desk');
  await until('the press to reach admission', () => reads.count === 1);
  try {
    for (const unrouted of ['/api/%70rojects/desk/run', '/api/projects/%E0%A4%A/run', '/api/projects/desk/x/run']) {
      const reply = await Promise.race([f.client.request('POST', unrouted, { mode: 'built' }), new Promise<never>((_, no) => setTimeout(() => no(new Error(`${unrouted} waited at the launch door`)), 3000).unref())]);
      assert.notEqual(reply.json?.details?.reason, 'launch-in-progress', `${unrouted} did not read as a second Play`);
      assert.notEqual(reply.json?.details?.reason, 'launch-stopped', `${unrouted} cancelled nothing`);
    }
  } finally { gate.open(); }
  assert.equal((await settled(f, await first)).status, 200, 'the waiting Play was not cancelled by them');
  assert.equal(f.started.length + f.opened.length, 1);
});

// A Stop that arrives while Desktop hand-correction preparation is held wins over the late result, whether it rejects or succeeds.
for (const outcome of ['rejects', 'succeeds'] as const) {
  test(`an ordinary Stop during Desktop hand-correction preparation that then ${outcome} answers the Play as stopped: no Hands, no host, no failure line, Play free`, { timeout: 30_000 }, async t => {
    const { f, lines } = await gated(t, { gateAdmission: false }), gate = barrier(), atPrepare = barrier();
    const hands = await f.tracker('Desk tracker', 'simulated', .7);
    await f.client.choose('desk', { general: { inputs: ['hand'] }, hands: { presetId: hands } });
    const artifacts = f.panel.correctionArtifacts, prepare = artifacts.prepare.bind(artifacts);
    let held = false;
    artifacts.prepare = async (...args: unknown[]) => { if (!held) { held = true; atPrepare.open(); await gate.opened; if (outcome === 'rejects') throw new Error('correction preparation failed'); } return prepare(...args); };
    const installed: unknown[] = [], setLiveHands = f.panel.runHandsDelivery.setLiveHands.bind(f.panel.runHandsDelivery);
    f.panel.runHandsDelivery.setLiveHands = (live: unknown, ...rest: unknown[]) => { if (live) installed.push(live); return (setLiveHands as any)(live, ...rest); };
    const stopIn = entries(f, 'stopRun');
    const first = press(f, 'desk');
    try {
      await Promise.race([atPrepare.opened, new Promise((_, no) => setTimeout(() => no(new Error('the launch never reached the correction preparation')), 15_000))]);
      const stopping = f.client.request('POST', '/api/run/stop');
      await until('Stop to be inside its handler', () => stopIn.count === 1);
      gate.open();
      await stopping;
    } finally { gate.open(); }
    const reply = await first;
    assert.equal(reply.status, 409);
    assert.equal(reply.json.details?.reason, 'launch-stopped', 'the Play is answered as stopped, not as a preparation failure');
    assert.equal(installed.length, 0, 'a stopped launch never installs Hands');
    assert.equal(f.started.length, 0, 'no host was started');
    assert.deepEqual(lines.filter(line => line.includes('failed')), [], 'a stopped launch writes no failure line');
    assert.equal(f.panel.activeRun ?? null, null);
    const again = await press(f, 'desk');
    assert.ok(again.status === 200 || again.status === 202, `Play is free again (answered ${again.status})`);
    assert.equal(f.started.length, 1, 'the fresh Play starts the host');
  });
}

// Counts the times a Panel Stop entry point is entered, so a test waits for the request it sent to be inside the handler instead of allowing a delay.
function entries(f: { panel: unknown }, name: 'stopRun' | 'stopOwnedRun') {
  const panel = f.panel as any, real = panel[name].bind(panel), seen = { count: 0 };
  panel[name] = (...args: unknown[]) => { seen.count++; return real(...args); };
  return seen;
}

// An ordinary Stop and a measured run's owned Stop, sent while the runner's cleanup is held, run one runner Stop and answer after it.
test('an ordinary Stop and an owned Stop over HTTP share one held runner shutdown', { timeout: 30_000 }, async t => {
  const f = await runOperationFixture(t), gate = barrier(), realState = f.panel.runner.state.bind(f.panel.runner);
  let calls = 0;
  const ordinaryIn = entries(f, 'stopRun'), ownedIn = entries(f, 'stopOwnedRun');
  f.panel.runner.state = () => ({ ...realState(), projectId: 'desk', startedMs: 7, phase: 'running' }) as ReturnType<typeof realState>;
  f.panel.runner.stop = async () => { calls++; await gate.opened; };
  try {
    let ordinary = false, owned = false;
    const a = f.client.request('POST', '/api/run/stop').then(r => { ordinary = true; return r; });
    await until('the first Stop to reach the runner', () => calls === 1);
    const b = f.client.request('POST', '/api/run/stop-owned', { projectId: 'desk', startedMs: 7 }).then(r => { owned = true; return r; });
    await until('the owned Stop to be inside its handler, joined to the held shutdown', () => ownedIn.count === 1 && ordinaryIn.count === 1);
    assert.deepEqual([ordinary, owned], [false, false], 'neither answers while the cleanup is held');
    assert.equal(calls, 1, 'one runner Stop for both');
    gate.open();
    const [ra, rb] = await Promise.all([a, b]);
    assert.equal(ra.status, 200); assert.equal(rb.status, 200); assert.equal(calls, 1);
  } finally { gate.open(); }
});

// A repeated press waits at dispatch beside a queued launch; that launch ends while it waits, and a new press meanwhile is refused (the waiting repeat keeps the door).
test('a repeated press held at dispatch whose queued launch ended meanwhile is refused, and a replacement cannot queue beside it, over HTTP', { timeout: 30_000 }, async t => {
  const { f } = await gated(t, { gateAdmission: false }), held = f.hold(), scan = barrier(), inSync = barrier();
  f.panel.preparationNeeded = async () => true;
  const first = await press(f, 'desk');
  assert.equal(first.status, 202);
  const sync = f.panel.synchronizePluginServices.bind(f.panel);
  let calls = 0;
  f.panel.synchronizePluginServices = async (...args: unknown[]) => { if (calls++ === 0) { inSync.open(); await scan.opened; } return (sync as any)(...args); };
  try {
    const again = press(f, 'desk');
    await inSync.opened;
    assert.equal((await f.client.request('POST', `/api/jobs/${first.json.id}/cancel`)).status, 200);
    await f.done(first.json.id);
    const replacement = await press(f, 'desk');
    assert.equal(replacement.status, 409, 'the waiting repeat keeps the door: a replacement cannot queue beside it');
    scan.open();
    const reply = await again;
    assert.notEqual(reply.status, 202, 'the repeat was not acknowledged as another launch');
    assert.equal(reply.json.details?.reason, 'launch-in-progress');
    held.gate.open(); await f.done(held.job.id);
    f.panel.preparationNeeded = async () => false;
    assert.equal((await settled(f, await press(f, 'desk'))).status, 200, 'the refused repeat left no lock behind');
  } finally { scan.open(); held.gate.open(); }
});

// Both Stops join the shared shutdown, and neither answers before the scan the cancelled Play waited in has ended.
test('an ordinary Stop and an owned Stop over HTTP both wait for the scan of the Play the ordinary Stop cancelled', { timeout: 30_000 }, async t => {
  const f = await runOperationFixture(t), scan = barrier(), inSync = barrier(), realState = f.panel.runner.state.bind(f.panel.runner);
  f.panel.runner.state = () => ({ ...realState(), projectId: 'desk', startedMs: 7, phase: 'running' }) as ReturnType<typeof realState>;
  f.panel.runner.stop = async () => {};
  const ordinaryIn = entries(f, 'stopRun'), ownedIn = entries(f, 'stopOwnedRun');
  f.panel.synchronizePluginServices = async () => { inSync.open(); await scan.opened; };
  (f.panel.plugins as any).scanSettled = () => scan.opened;
  try {
    const play = press(f, 'page');
    await inSync.opened;
    let done = 0;
    // The ordinary Stop is observed inside its handler, with the shutdown flight it owns, before the owned Stop is sent: the owned Stop then joins that flight.
    const a = f.client.request('POST', '/api/run/stop').then(r => { done++; return r; });
    await until('the ordinary Stop to be inside its handler', () => ordinaryIn.count === 1);
    const b = f.client.request('POST', '/api/run/stop-owned', { projectId: 'desk', startedMs: 7 }).then(r => { done++; return r; });
    await until('the owned Stop to be inside its handler', () => ownedIn.count === 1);
    assert.equal(done, 0, 'neither Stop answers while the cancelled Play\'s scan runs');
    scan.open();
    const [ra, rb] = await Promise.all([a, b]);
    assert.equal(ra.status, 200); assert.equal(rb.status, 200);
    assert.equal((await settled(f, await play)).reason, 'launch-stopped');
    assert.equal(f.started.length + f.opened.length, 0);
  } finally { scan.open(); }
});

// Stop while a Browser launch is in the build its prerequisites need: the build is told to end, nothing opens, and Play works again.
test('Stop during the Browser build a queued launch runs ends that build, opens nothing and frees Play', { timeout: 30_000 }, async t => {
  const { f, stop } = await gated(t, { gateAdmission: false }), waiting = barrier(), seen: string[] = [], panel = f.panel as any;
  f.panel.preparationNeeded = async () => true;
  panel.testLaunchOwner = () => ({});
  panel.ensureBrowserBuild = async (_p: unknown, _m: unknown, ctx: { signal?: AbortSignal }) => {
    waiting.open();
    while (!ctx.signal?.aborted) await new Promise(r => setTimeout(r, 10));
    seen.push('aborted'); throw new Error('The launch was stopped');
  };
  const queued = await press(f, 'page');
  assert.equal(queued.status, 202);
  await waiting.opened;
  assert.equal((await stop()).status, 200);
  assert.equal((await f.done(queued.json.id)).state, 'cancelled');
  assert.deepEqual(seen, ['aborted'], 'the build itself was told to end');
  assert.equal(f.opened.length, 0); assert.equal(f.panel.runner.state().phase, 'idle');
  delete panel.ensureBrowserBuild; delete panel.testLaunchOwner; f.panel.preparationNeeded = async () => false;
  assert.equal((await settled(f, await press(f, 'page'))).status, 200, 'the stopped launch left no lock behind');
});

// A cancelled Play sits in a plugin scan that ends at its deadline with an error, while an ordinary Stop whose runner shutdown fails and an owned Stop both wait on it.
test('an ordinary and an owned Stop over HTTP with a failed runner shutdown and a scan that ends at its deadline answer after the scan, with the failure, and log nothing for the stopped Play', { timeout: 30_000 }, async t => {
  const f = await runOperationFixture(t), scan = barrier(), inSync = barrier(), realState = f.panel.runner.state.bind(f.panel.runner), lines: string[] = [];
  (f.panel.launches as any).ports.log = (line: string) => lines.push(line);
  f.panel.runner.state = () => ({ ...realState(), projectId: 'desk', startedMs: 7, phase: 'running' }) as ReturnType<typeof realState>;
  f.panel.runner.stop = async () => { throw new Error('Stop could not confirm the end of the Dev server'); };
  const ordinaryIn = entries(f, 'stopRun'), ownedIn = entries(f, 'stopOwnedRun');
  f.panel.synchronizePluginServices = async () => { inSync.open(); await scan.opened; throw new HttpError(409, 'Plugin service change did not finish within its deadline'); };
  (f.panel.plugins as any).scanSettled = () => scan.opened;
  try {
    const play = press(f, 'page');
    await inSync.opened;
    let done = 0;
    const a = f.client.request('POST', '/api/run/stop').then(r => { done++; return r; });
    await until('the ordinary Stop to be inside its handler', () => ordinaryIn.count === 1);
    const b = f.client.request('POST', '/api/run/stop-owned', { projectId: 'desk', startedMs: 7 }).then(r => { done++; return r; });
    await until('the owned Stop to be inside its handler', () => ownedIn.count === 1);
    await new Promise(r => setTimeout(r, 200));
    assert.equal(done, 0, 'neither Stop answers while the cancelled Play\'s scan runs');
    scan.open();
    const [ra, rb] = await Promise.all([a, b]);
    for (const reply of [ra, rb]) { assert.notEqual(reply.status, 200); assert.match(JSON.stringify(reply.json), /could not confirm the end of the Dev server/); }
    assert.equal((await settled(f, await play)).reason, 'launch-stopped', 'the deadline error did not replace the stop');
    assert.equal(f.started.length + f.opened.length, 0);
    assert.deepEqual(lines.filter(line => /launch of page failed/.test(line)), [], 'a stopped Play writes no failure line');
  } finally { scan.open(); f.panel.runner.stop = async () => {}; }
});



test('the queued-Play keys differ for a named attempt and for the admitted eye marker (route wiring is covered over HTTP)', () => {
  let n = 0; const unique = () => `u${n++}`;
  const play = { runMode: 'built', token: 't', connection: 'c', lane: 'l' };
  assert.equal(browserLaunchKey(play, unique), browserLaunchKey({ ...play }, unique), 'a true repeat matches');
  assert.notEqual(browserLaunchKey({ ...play, attempt: 'attempt-one' }, unique), browserLaunchKey({ ...play, attempt: 'attempt-two' }, unique));
  assert.notEqual(browserLaunchKey({ ...play, attempt: 'attempt-one' }, unique), browserLaunchKey({ ...play, attempt: 'attempt-one' }, unique), 'an attempt id is one-use');
  assert.notEqual(browserLaunchKey({ ...play, attempt: 'attempt-one' }, unique), browserLaunchKey(play, unique), 'a named Play never attaches to an unnamed one');
  const desk = { jobKey: 'k', cameraView: 'v', versionFrom: 'f' };
  assert.equal(desktopLaunchKey(desk, false), desktopLaunchKey({ ...desk }, false));
  assert.notEqual(desktopLaunchKey(desk, true), desktopLaunchKey(desk, false), 'a marked Play never attaches to an unmarked job, or the reverse');
});

// Through the real route: a Desktop Play queued behind another job is matched by the eye marker as admitted (a Debug Tests launch of a test copy), not as asked.
test('a queued Desktop Play is attached only by an identical Play: the admitted eye marker differs, an out-of-scope one is ignored', { timeout: 30_000 }, async t => {
  const f = await runOperationFixture(t), copy = 'pc-test-0123456789ab', gate = barrier();
  const dir = path.join(f.workspace, 'projects/unsorted', copy);
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: copy, kind: 'app', entry: 'dist', inputs: ['mouse', 'keyboard'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  const ordinary = 'ordinary-eye-app', ordinaryDir = path.join(f.workspace, 'projects/unsorted', ordinary);
  await fs.mkdir(path.join(ordinaryDir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(ordinaryDir, 'xrb-project.json'), JSON.stringify({ name: ordinary, kind: 'app', entry: 'dist', inputs: ['mouse', 'keyboard'] }));
  await fs.writeFile(path.join(ordinaryDir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  f.panel.preparationNeeded = async () => true;
  const held = f.panel.jobs.start('web-build', copy, `rebuild: ${copy}`, () => gate.opened);
  const play = (id: string, body: object = {}) => f.client.act(id, 'run', { mode: 'built', ...body });
  try {
    // Out of scope (not a Debug Tests launch): the marker is ignored, so the repeat is the same Play.
    const plain = await play(copy);
    assert.equal(plain.status, 202);
    assert.equal((await play(copy, { videoEyeMarker: true })).json.id, plain.json.id, 'no test owner: the marker is not admitted, so it does not distinguish');
    f.panel.testLaunchOwner = () => ({});
    const refused = await play(copy, { videoEyeMarker: true });
    assert.equal(refused.status, 409, 'an admitted marker beside an unmarked queued Play is another launch');
    assert.equal(refused.json.details?.reason, 'launch-in-progress');
    assert.equal((await play(copy)).json.id, plain.json.id, 'a true repeat still attaches');
    assert.equal((await f.client.request('POST', `/api/jobs/${plain.json.id}/cancel`)).status, 200);
    await f.done(plain.json.id);
    // The reverse: a marked Play queued, then an unmarked one.
    const marked = await play(copy, { videoEyeMarker: true });
    assert.equal(marked.status, 202);
    assert.equal((await play(copy)).status, 409, 'an unmarked Play is not the queued marked one');
    assert.equal((await play(copy, { videoEyeMarker: true })).json.id, marked.json.id);
    assert.equal((await f.client.request('POST', `/api/jobs/${marked.json.id}/cancel`)).status, 200);
    await f.done(marked.json.id);
    // An ordinary app is never a test copy: even with a Debug Tests owner present its marker is ignored, so the repeat is the same Play.
    const ordinaryPlay = await play(ordinary);
    assert.equal(ordinaryPlay.status, 202);
    assert.equal((await play(ordinary, { videoEyeMarker: true })).json.id, ordinaryPlay.json.id, 'the marker of an ordinary app does not distinguish, under a test owner');
    assert.equal((await f.client.request('POST', `/api/jobs/${ordinaryPlay.json.id}/cancel`)).status, 200);
  } finally { gate.open(); await f.done(held.id).catch(() => {}); }
});
