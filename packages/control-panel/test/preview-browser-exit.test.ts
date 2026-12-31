import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { launchPreviewBrowser, scrubbedBrowserLine } from '../src/preview-browser.ts';

// The reported bug (browser launch refused with "the browser exited before its window appeared"): the scripted browser is Chrome
// as measured on a PC where the panel runs as administrator - it ends with code 13 and one stderr line, before any window.
const refusalLine = '[0101/120000.000:ERROR:chrome_main_delegate.cc(1)] Remote debugging pipe file descriptors are not open. C:\\Users\\someone\\AppData\\x http://127.0.0.1:5181/a';
const screens = JSON.stringify({ executable: 'C:\\Chrome\\chrome.exe', elevated: true, screens: [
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
  const cleanup = lab.scripts.find(script => script.includes('CommandLine')) ?? '';
  assert.ok(cleanup, 'the profile cleanup ran');
  assert.doesNotMatch(cleanup, /chrome\.exe/, 'not limited to one program name');
});

// Source: XR2-1125 part 1, point 4: a Stop answered while the browser was being located left a browser nobody owned.
test('a launch stopped before its browser starts starts none', async () => {
  const lab = scripted();
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() { assert.fail('nothing was started'); }, current: () => false, monitors, execute: lab.execute, start: lab.start }), /The preview was stopped/);
  assert.equal(lab.spawned.length, 0);
});

test('a launch stopped just as its browser starts ends that browser instead of leaving it without an owner', async () => {
  const lab = scripted(null);
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() { throw new Error('The preview was stopped'); }, monitors, execute: lab.execute, start: lab.start }), /The preview was stopped/);
  assert.deepEqual(lab.ended, ['/PID 4321 /T /F']);
});

test('a launch stopped while its window is searched for ends the search and the browser', async () => {
  const lab = scripted(null), aborted = { count: 0 }; let stopped = false;
  setTimeout(() => { stopped = true; }, 50);
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, current: () => !stopped, monitors, execute: lab.execute, start: lab.start, window: searching(aborted) }), /The preview was stopped/);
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
