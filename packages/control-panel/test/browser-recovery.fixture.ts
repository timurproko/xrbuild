import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { startBrowserWithRetry, BrowserStartupTimeout, BROWSER_STARTUP_MS } from './browser-launch.ts';
import { reapBrowser, browserProcessAlive, browserTreePids, inspectBrowserVersion, terminateBrowserProcesses, type BrowserLifetime } from './browser-process.ts';
import { withBrowser } from './browser-fixture.ts';

test('file-version diagnostics cannot block startup or cache a rejected probe', async () => {
  assert.deepEqual(await inspectBrowserVersion(async()=> '158.0.0.1'), {fileVersion:'158.0.0.1'});
  assert.deepEqual(await inspectBrowserVersion(async()=> {throw new Error('injected metadata timeout')}), {versionProbeError:'Error: injected metadata timeout'});
  assert.match((await inspectBrowserVersion(async()=> '')).versionProbeError!, /Empty browser file version/);
});

test('tree discovery excludes old orphans and a reused launcher PID generation', () => {
  const rows = [
    {pid:10,parent:1,born:100,profile:true},
    {pid:11,parent:10,born:110,profile:false},
    {pid:12,parent:11,born:120,profile:false},
    {pid:13,parent:10,born:50,profile:false}, // old orphan whose parent PID was reused
    {pid:14,parent:99,born:115,profile:true}, // detached but exact fresh profile
    {pid:15,parent:14,born:120,profile:false},
    {pid:16,parent:10,born:210,profile:false}, // different generation after launcher exit
  ];
  assert.deepEqual(browserTreePids(rows,10,{startedAt:100,exitedAt:200}),[11,12,14,15]);
  assert.deepEqual(browserTreePids(rows.slice(0,-1),10,{startedAt:100}),[10,11,12,14,15]);
  assert.deepEqual(browserTreePids([
    {pid:42,parent:11,born:140,profile:false}, // late child observed only after its parent was reaped
    {pid:43,parent:11,born:170,profile:false}, // reused dead parent's PID
  ],10,{startedAt:100,exitedAt:130},[{pid:11,parent:10,born:110,profile:false,until:150}]),[42]);
});

test('access-denied liveness is never mistaken for a reaped Windows process', () => {
  const denied = () => { throw Object.assign(new Error('exiting or inaccessible'), { code: 'EPERM' }); };
  const gone = () => { throw Object.assign(new Error('gone'), { code: 'ESRCH' }); };
  assert.equal(browserProcessAlive(1, () => true), true);
  assert.equal(browserProcessAlive(1, denied), true);
  assert.equal(browserProcessAlive(1, gone), false);
  assert.throws(() => browserProcessAlive(1, () => { throw new Error('unexpected probe failure'); }), /unexpected probe failure/);
});

test('only startup timeouts recover once, after reap, within the original aggregate budget', async () => {
  for (const phase of ['endpoint-file', 'http-target', 'websocket', 'cdp-ready']) {
    let now = 0, calls = 0;
    const events: string[] = [], deadlines: number[] = [];
    const result = await startBrowserWithRetry({ now: () => now, log: event => { events.push(event); },
      start: async (attempt, deadline) => { deadlines.push(deadline); events.push(`profile-${attempt}`); now += 5000; if (attempt === 1) throw new BrowserStartupTimeout(phase); return 'ready'; },
      reap: async () => { events.push('reaped-and-profile-removed'); now += 1000; },
    });
    // Callback is outside the recovery boundary, including assertion/timeout failures.
    await assert.rejects(async () => { assert.equal(result, 'ready'); calls++; throw new BrowserStartupTimeout('body assertion'); });
    assert.equal(calls, 1);
    assert.deepEqual(deadlines, [15000, BROWSER_STARTUP_MS]);
    assert.deepEqual(events, ['profile-1', 'startup-failed', 'reaped-and-profile-removed', 'startup-retry', 'profile-2']);
  }
});

test('permanent startup stalls, fatal exits, invalid config and failed cleanup remain red', async () => {
  for (const mode of ['exhausted', 'fatal', 'cleanup', 'budget']) {
    let starts = 0, reaps = 0, retries = 0, now = 0;
    await assert.rejects(startBrowserWithRetry({ now: () => now, log: event => { if (event === 'startup-retry') retries++; },
      start: async () => { starts++; throw mode === 'fatal' ? new Error('spawn/config/exit') : new BrowserStartupTimeout('hung HTTP'); },
      reap: async () => { reaps++; if (mode === 'cleanup') throw new Error('tree still alive'); if (mode === 'budget') now = BROWSER_STARTUP_MS; },
    }), /spawn\/config\/exit|hung HTTP|tree still alive/);
    assert.equal(starts, mode === 'exhausted' ? 2 : 1);
    assert.equal(reaps, starts); assert.equal(retries, starts - 1);
  }
});

for (const mode of ['recover', 'exhaust', 'body'] as const) test(`real browser startup recovery boundary: ${mode}`, { skip: !process.env.XRB_TEST_BROWSER, timeout: 40000 }, async () => {
  const originalFetch = globalThis.fetch, originalLog = console.log, events: any[] = [];
  let requests = 0, callbacks = 0;
  console.log = (...args) => {
    if (args[0] === '[browser]') {
      const event = JSON.parse(args[1]); events.push(event);
      originalLog(args[0], JSON.stringify({ ...event, injectedRecoveryTest: mode }));
    } else originalLog(...args);
  };
  globalThis.fetch = async (...args) => {
    if (String(args[0]).includes('/json/new')) {
      requests++;
      if (mode === 'exhaust' || mode === 'recover' && requests === 1) throw new DOMException('Injected hung HTTP target', 'TimeoutError');
    }
    return originalFetch(...args);
  };
  try {
    const run = withBrowser(async ({ evaluate }) => { callbacks++; await evaluate('1+1'); if (mode === 'body') throw new BrowserStartupTimeout('Injected body failure'); });
    if (mode === 'recover') await run; else await assert.rejects(run, /HTTP target timeout|Injected body failure/);
    assert.equal(callbacks, mode === 'exhaust' ? 0 : 1);
    assert.equal(requests, mode === 'body' ? 1 : 2);
    assert.equal(events.filter(e => e.event === 'startup-retry').length, mode === 'body' ? 0 : 1);
    const spawns = events.filter(e => e.event === 'spawned'), profiles = events.filter(e => e.event === 'phase' && e.phase === 'spawn').map(e => e.profile);
    assert.equal(new Set(profiles).size, profiles.length);
    for (let i = 0; i < spawns.length; i++) {
      assert.throws(() => process.kill(spawns[i].pid, 0), { code: 'ESRCH' });
      await assert.rejects(stat(profiles[i]), { code: 'ENOENT' });
      if (i > 0) assert.ok(events.findIndex(e => e.event === 'profile-removed' && e.profile === profiles[i-1]) < events.indexOf(spawns[i]));
    }
  } finally { globalThis.fetch = originalFetch; console.log = originalLog; }
});

test('owned process tree is fully reaped, even if its launcher has exited', { timeout: 20000 }, async () => {
  const root = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await mkdir(root, { recursive: true });
  for (const exitLauncher of [false, true]) {
    const profile = await mkdtemp(path.join(root, 'reap-check-'));
    const lifetime: BrowserLifetime = { startedAt: Date.now() };
    const child = spawn(process.execPath, ['-e', `const {spawn}=require('node:child_process');
      const leaf=spawn(process.execPath,['-e','setInterval(()=>{},1000)','--',process.argv[1]],{stdio:'ignore',windowsHide:true});
      console.log(leaf.pid); ${exitLauncher ? 'leaf.unref();' : 'setInterval(()=>{},1000);'}`, '--', profile], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    child.once('exit', () => { lifetime.exitedAt = Date.now(); });
    let leaf = 0;
    try {
      leaf = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('No leaf PID')), 3000);
        child.stdout.once('data', data => { clearTimeout(timer); resolve(Number(String(data).trim())); });
        child.once('error', reject);
      });
      assert.ok(leaf > 0);
      if (process.platform === 'win32' && !exitLauncher) {
        await terminateBrowserProcesses([{pid:leaf,born:0},{pid:1000000000,born:0}]);
        assert.doesNotThrow(()=>process.kill(leaf,0),'wrong generation must not be killed; a disappeared PID is harmless');
      }
      if (exitLauncher && child.exitCode === null && child.signalCode === null) await new Promise<void>(resolve => child.once('close', () => resolve()));
      await reapBrowser(child, profile, () => {}, lifetime);
      assert.throws(() => process.kill(leaf, 0), { code: 'ESRCH' });
    } finally {
      if (leaf) { try { process.kill(leaf, 'SIGKILL'); } catch {} }
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await rm(profile, { recursive: true, force: true });
    }
  }
});
