import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { launchPreviewBrowser, previewProfileCleanupsSettled, removeOldPreviewProfiles, scrubbedBrowserLine } from '../src/preview-browser.ts';
import { chromiumInstall } from './fixtures/chromium-install.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

// The reported bug (browser launch refused with "the browser exited before its window appeared"): the scripted browser is Chrome
// as measured on a PC where the panel runs as administrator - it ends with code 13 and one stderr line, before any window.
const refusalLine = '[0101/120000.000:ERROR:chrome_main_delegate.cc(1)] Remote debugging pipe file descriptors are not open. C:\\Users\\someone\\AppData\\x http://127.0.0.1:5181/a';
const screens = JSON.stringify({ executable: chromiumInstall(), elevated: true, screens: [
  { device: '\\\\.\\DISPLAY1', primary: true, x: 0, y: 0, width: 1920, height: 1080 }, { device: '\\\\.\\DISPLAY2', primary: false, x: 1920, y: 0, width: 1920, height: 1080 }] });
const targetKey = 'b'.repeat(64);
const monitors = async () => [{ index: 1, device: '\\\\.\\DISPLAY2', name: 'Screen 2', primary: false, width: 1920, height: 1080, targetKey }, { index: 0, device: '\\\\.\\DISPLAY1', name: 'Screen 1', primary: true, width: 1920, height: 1080, targetKey: 'a'.repeat(64) }] as any;

/** `exitsAfter`: the browser ends with code 13 and its error line after that many ms; null keeps it running. */
function scripted(exitsAfter: number | null = 20) {
  const spawned: { args: string[]; stdio: unknown }[] = [], scripts: string[] = [], lines: string[] = [], ended: string[] = [];
  const execute = ((file: string, args: string[], _options: unknown, done: (error: null, out: string) => void) => {
    if (file === 'taskkill.exe') ended.push(args.join(' ')); else scripts.push(args.join(' '));
    done(null, screens);
  }) as any;
  const start = ((_exe: string, args: string[], options: { stdio: unknown }) => {
    spawned.push({ args, stdio: options.stdio });
    const browser = Object.assign(new EventEmitter(), { pid: 4321, exitCode: null as number | null, signalCode: null, stderr: new PassThrough() });
    if (exitsAfter !== null) setTimeout(() => { browser.stderr.write(`${refusalLine}\r\n`); browser.exitCode = 13; browser.emit('exit', 13, null); browser.emit('close', 13, null); }, exitsAfter);
    return browser;
  }) as any;
  return { spawned, scripts, lines, ended, execute, start, log: (line: string) => lines.push(line) };
}

// Source: XR2-1125 part 1. A search for a window that never answers must not outlast the browser it searches for.
const searching = (aborted: { count: number }) => (_pid: number, _device: string, signal?: AbortSignal) => new Promise<never>(() => signal?.addEventListener('abort', () => { aborted.count++; }));

test('a browser that exits on a chosen screen ends the window search and is refused at once with its exit code, lifetime, elevation and last error lines', async () => {
  const lab = scripted(), aborted = { count: 0 }, began = Date.now();
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/hold', 5000, { kind: 'bound', targetKey }, false, { started() {}, monitors, label: 'Screen 2', execute: lab.execute, start: lab.start, log: lab.log, window: searching(aborted) }),
    (error: any) => error.status === 409 && error.details.reason === 'preview-window-closed'
      && /^Screen 2: the browser exited before its window appeared \(exit code 13 after \d\.\d s, run as administrator\), so it was closed\. Try again, or choose another monitor\.$/.test(error.message)
      && /^exit code 13 after \d+ ms, elevated yes: \[0101\/120000\.000:ERROR:chrome_main_delegate\.cc\(1\)\] Remote debugging pipe file descriptors are not open\. <path> <url>$/.test(error.details.log));
  assert.ok(Date.now() - began < 1500, 'refused within about a second of the exit, not after the search limit');
  assert.equal(aborted.count, 1, 'the window search was ended');
  assert.ok(lab.scripts.some(script => script.includes('WindowsBuiltInRole')), 'elevation is read by the locate step');
  assert.equal(lab.lines.filter(line => /runs as administrator/.test(line)).length, 1, 'said once in the run log');
  assert.match(lab.lines.find(line => /^Browser ended before/.test(line)) ?? '', /exit code 13 after \d+ ms, elevated yes/);
});

test('a browser that exits on the primary screen is refused the same way instead of returned as started', async () => {
  const lab = scripted(), aborted = { count: 0 };
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute: lab.execute, start: lab.start, log: lab.log, window: searching(aborted) }),
    (error: any) => error.status === 409 && error.details.reason === 'preview-window-closed'
      && /^The browser preview: the browser exited before its window appeared \(exit code 13 after \d\.\d s, run as administrator\), so it was closed\. Try again\.$/.test(error.message));
  assert.equal(aborted.count, 1);
});

test('the browser is started so that an administrator-run panel keeps it and the pipe', async () => {
  const lab = scripted(null);
  await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute: lab.execute, start: lab.start, log: lab.log, window: async () => ({ device: '\\\\.\\DISPLAY1' }) });
  assert.ok(lab.spawned[0].args.includes('--do-not-de-elevate'));
  assert.ok(lab.spawned[0].args.includes('--remote-debugging-pipe'));
  assert.equal((lab.spawned[0].stdio as string[])[2], 'pipe', 'stderr is read, never ignored');
});

test('a browser that exits later ends whatever runs with its profile, under any program name', async () => {
  const lab = scripted(30);
  await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute: lab.execute, start: lab.start, window: async () => ({ device: '\\\\.\\DISPLAY1' }) });
  await new Promise(resolve => setTimeout(resolve, 80));
  const cleanup = lab.scripts.find(script => script.includes('Stop-Process')) ?? '';
  assert.ok(cleanup, 'the profile cleanup ran');
  assert.doesNotMatch(cleanup, /chrome\.exe/, 'not limited to one program name');
});

// Source: XR2-1125 part 1, point 4: a Stop answered while the browser was being located left a browser nobody owned.
test('a launch stopped before its browser starts starts none', async () => {
  const lab = scripted();
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() { assert.fail('nothing was started'); }, current: () => false, monitors, execute: lab.execute, start: lab.start }), /The launch was stopped/);
  assert.equal(lab.spawned.length, 0);
});

test('a launch stopped just as its browser starts ends that browser instead of leaving it without an owner', async () => {
  const lab = scripted(null);
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() { throw new Error('The launch was stopped'); }, monitors, execute: lab.execute, start: lab.start }), /The launch was stopped/);
  assert.deepEqual(lab.ended, ['/PID 4321 /T /F']);
});

test('a launch stopped while its window is searched for ends the search and the browser', async () => {
  const lab = scripted(null), aborted = { count: 0 }; let stopped = false;
  setTimeout(() => { stopped = true; }, 50);
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, current: () => !stopped, monitors, execute: lab.execute, start: lab.start, window: searching(aborted) }), /The launch was stopped/);
  assert.equal(aborted.count, 1);
  assert.deepEqual(lab.ended, ['/PID 4321 /T /F']);
});

// Source: XR2-1125 part 1, point 6: a program that cannot be started raised an 'error' event nobody listened for.
test('a browser program that cannot be started is a refusal, not an unhandled error event', async () => {
  const lab = scripted();
  const start = (() => {
    const child = Object.assign(new EventEmitter(), { pid: undefined, stderr: null });
    setImmediate(() => child.emit('error', Object.assign(new Error('spawn C:\\Browser\\browser.exe ENOENT'), { code: 'ENOENT' })));
    return child;
  }) as any;
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() { assert.fail('nothing was started'); }, monitors, execute: lab.execute, start }),
    (error: any) => error.status === 409 && error.details.reason === 'preview-browser-start' && /^The browser could not be started: spawn <path> ENOENT$/.test(error.message));
});

test('the log line carries no drive path, user name or URL', () => {
  assert.equal(scrubbedBrowserLine('open C:\\Users\\jo\\x.txt at https://a.b/c?d=1 by jo', 'jo'), 'open <path> at <url> by <user>');
});

// Source: XR2-1048, from XR2-1207: Browser launch removed its preview profile one second after the browser's exit,
// whether or not what ran with it had ended, and dropped a failure unseen, so profiles stayed in a person's temp folder.
const windows = { skip: process.platform !== 'win32' && 'Windows keeps a folder while a process works in it' };
const primaryWindow = async () => ({ device: '\\\\.\\DISPLAY1' });
/** Waits until `check` holds; after `limitMs` it fails, naming what it waited for and `state()`. */
async function waitFor(what: string, check: () => boolean, state: () => unknown = () => '', limitMs = 10_000) {
  for (const until = Date.now() + limitMs; !check();) {
    if (Date.now() > until) assert.fail(`${what} within ${limitMs} ms; ${JSON.stringify(state())}`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
/** The scripted browser, starting the way Chrome does: it makes its profile folder and writes into it. */
function makingProfile(start: any, made?: (profile: string) => void) {
  return ((exe: string, args: string[], options: unknown) => {
    const profile = args.find(arg => arg.startsWith('--user-data-dir='))!.slice('--user-data-dir='.length);
    mkdirSync(path.join(profile, 'Default'), { recursive: true });
    writeFileSync(path.join(profile, 'Default', 'History'), 'x'.repeat(2048));
    made?.(profile);
    return start(exe, args, options);
  }) as any;
}
/**
 * A process that keeps running, with `args` on its command line and `cwd` as its working folder. It is returned once its
 * code runs: Windows opens a new process's working folder after its start is reported.
 */
async function running(args: string[] = [], cwd?: string) {
  const child = spawn(process.execPath, ['-e', 'console.log("up"); setInterval(() => {}, 1000)', '--', ...args], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, ...(cwd ? { cwd } : {}) });
  await new Promise((resolve, reject) => { child.stdout!.once('data', resolve); child.once('error', reject); });
  return child;
}
const stop = (child?: ChildProcess) => !child || child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(resolve => { child.once('exit', resolve); child.kill(); });

test('a preview profile is removed only once what ran with it has exited', { timeout: 20_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'preview-profiles' }), lab = scripted(30);
  let release: (() => void) | undefined;
  const execute = ((file: string, args: string[], options: unknown, done: (error: null, out: string) => void) => {
    if (args.join(' ').includes('Wait-Process')) release = () => done(null, ''); else lab.execute(file, args, options, done);
  }) as any;
  await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute, start: makingProfile(lab.start), log: lab.log, window: primaryWindow, profileRoot: root });
  await waitFor('the wait for what ran with the profile', () => release !== undefined);
  // Longer than the one second the profile used to get: what still runs with it has not ended yet.
  await new Promise(resolve => setTimeout(resolve, 1_500));
  assert.match(readdirSync(root).join(), /^xr-build-preview-[0-9a-f-]{36}$/, 'the profile stays while the wait goes on');
  release!();
  await waitFor('the profile removed', () => readdirSync(root).length === 0, () => ({ left: readdirSync(root), lines: lab.lines }));
  assert.deepEqual(lab.lines.filter(line => /profile/.test(line)), []);
});

test('a preview profile that cannot be removed is reported once and removed at a later launch once nothing holds it', { ...windows, timeout: 30_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'preview-profiles' }), lab = scripted(null);
  let holding: Promise<ChildProcess> | undefined;
  onTeardown(t, async () => stop(await holding));
  const start = makingProfile(lab.start, profile => { holding = running([], path.join(profile, 'Default')); });
  const browser: any = await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute: lab.execute, start, log: lab.log, window: primaryWindow, profileRoot: root });
  const holder = await holding;
  browser.exitCode = 0; browser.emit('exit', 0, null);
  await waitFor('the not-removed line', () => lab.lines.some(line => /not removed/.test(line)), () => ({ left: readdirSync(root), lines: lab.lines }));
  const [left] = readdirSync(root);
  assert.deepEqual(lab.lines.filter(line => /profile/.test(line)), [`Browser profile ${left} not removed (EBUSY); the next Browser launch removes it`]);
  await stop(holder);

  // The next preview's browser keeps running with its own profile, and no running process names another one.
  const next = scripted(null);
  const execute = ((file: string, args: string[], options: unknown, done: (error: null, out: string) => void) => {
    if (args.join(' ').includes('xr-build-preview-')) done(null, '[]'); else next.execute(file, args, options, done);
  }) as any;
  await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute, start: makingProfile(next.start), log: next.log, window: primaryWindow, profileRoot: root });
  await waitFor('the old profile removed', () => !existsSync(path.join(root, left)), () => ({ left: readdirSync(root), lines: next.lines, scripts: next.scripts.length }));
  assert.equal(readdirSync(root).length, 1, 'the running preview keeps its own profile');
  assert.deepEqual(next.lines.filter(line => /profile/.test(line)), []);
});

test('old preview profiles that no running process names are removed, and one a running browser names stays', { ...windows, timeout: 60_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'preview-profiles' });
  const old = path.join(root, `xr-build-preview-${randomUUID()}`), named = path.join(root, `xr-build-preview-${randomUUID()}`), unlike = path.join(root, 'xr-build-preview-notes');
  for (const dir of [old, named, unlike]) { mkdirSync(path.join(dir, 'Default'), { recursive: true }); writeFileSync(path.join(dir, 'Default', 'History'), 'x'); }
  // The real read of the running programs (PowerShell) once took past its 15 s limit on a busy CI runner, and the clean-up
  // then rightly removed nothing. It answers here as it does while a browser runs with the named profile.
  const browser = `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=${named} --no-first-run http://127.0.0.1:1/`;
  const renderer = `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=renderer --user-data-dir="${named}" --lang=en-US`;
  const reads: string[] = [];
  const execute = ((file: string, args: string[], _options: unknown, done: (error: null, out: string) => void) => {
    reads.push(`${file} ${args.join(' ')}`);
    done(null, JSON.stringify([browser, renderer]));
  }) as any;
  assert.deepEqual(await removeOldPreviewProfiles(root, { execute }), { removed: [path.basename(old)], failed: [] });
  assert.deepEqual(reads.map(read => /^powershell\.exe .*Win32_Process/.test(read)), [true], 'the running programs were read once, from Windows');
  assert.deepEqual(readdirSync(root).sort(), [path.basename(named), path.basename(unlike)].sort());
});

test('a browser profile whose process query failed is reported to Stop, and only once', async () => {
  const lab = scripted(null);
  const failing = ((file: string, args: string[], _options: unknown, done: (error: Error | null, out: string) => void) => {
    done(args.join(' ').includes('Stop-Process') ? new Error('the process query timed out') : null, screens);
  }) as any;
  // Stop wins after the browser engine and profile are made, just before the spawn: the profile made for this launch is cleaned up.
  let asked = 0;
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, current: () => asked++ < 1, monitors, execute: failing, start: lab.start, log: lab.log }), /The launch was stopped/);
  const failures = await previewProfileCleanupsSettled();
  assert.equal(failures.length, 1, 'the unconfirmed profile processes are reported');
  assert.match(failures[0]!, /none could be confirmed ended/);
  assert.ok(lab.lines.some(line => line.includes('none could be confirmed ended')));
  assert.deepEqual(await previewProfileCleanupsSettled(), [], 'a failure is reported by one Stop');
});

test('the Stop route reports a browser profile, the Dev server and the mesh child that could not be confirmed ended, all in its one reply', async t => {
  const f = await runOperationFixture(t), lab = scripted(null);
  const failing = ((file: string, args: string[], _options: unknown, done: (error: Error | null, out: string) => void) => {
    done(args.join(' ').includes('Stop-Process') ? new Error('the process query timed out') : null, screens);
  }) as any;
  let asked = 0;
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, current: () => asked++ < 1, monitors, execute: failing, start: lab.start, log: lab.log }), /The launch was stopped/);
  (f.panel as any).stopMesh = async () => false;
  f.panel.runner.stop = async () => { throw new Error('Stop could not confirm the end of the Dev server'); };
  const reply = await f.client.request('POST', '/api/run/stop');
  f.panel.runner.stop = async () => {};
  assert.notEqual(reply.status, 200);
  const text = JSON.stringify(reply.json);
  assert.match(text, /Dev server/); assert.match(text, /none could be confirmed ended/); assert.match(text, /mesh child/);
  assert.deepEqual(await previewProfileCleanupsSettled(), [], 'the one reply consumed the profile failure');
});
