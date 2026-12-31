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

function scripted() {
  const spawned: { args: string[]; stdio: unknown }[] = [], scripts: string[] = [], lines: string[] = [];
  const execute = ((_file: string, args: string[], _options: unknown, done: (error: null, out: string) => void) => { scripts.push(args.join(' ')); done(null, screens); }) as any;
  const start = ((_exe: string, args: string[], options: { stdio: unknown }) => {
    spawned.push({ args, stdio: options.stdio });
    const browser = Object.assign(new EventEmitter(), { pid: 4321, exitCode: null as number | null, signalCode: null, stderr: new PassThrough() });
    setTimeout(() => { browser.stderr.write(`${refusalLine}\r\n`); browser.exitCode = 13; browser.emit('exit', 13, null); browser.emit('close', 13, null); }, 20);
    return browser;
  }) as any;
  return { spawned, scripts, lines, execute, start, log: (line: string) => lines.push(line) };
}

test('a browser that exits before its window appears is refused with its exit code, lifetime, elevation and last error lines', async () => {
  const lab = scripted();
  await assert.rejects(launchPreviewBrowser('http://127.0.0.1:1/hold', 5000, { kind: 'bound', targetKey }, false, { started() {}, monitors, label: 'Screen 2', execute: lab.execute, start: lab.start, window: () => new Promise(resolve => setTimeout(() => resolve({ device: null, reason: 'missing' }), 100)) }),
    (error: any) => error.status === 409 && error.details.reason === 'preview-window-closed'
      && /^exit code 13 after \d+ ms, elevated yes: \[0101\/120000\.000:ERROR:chrome_main_delegate\.cc\(1\)\] Remote debugging pipe file descriptors are not open\. <path> <url>$/.test(error.details.log));
  assert.ok(lab.scripts.some(script => script.includes('WindowsBuiltInRole')), 'elevation is read by the locate step');
});

test('the browser is started so that an administrator-run panel keeps it and the pipe, with its errors readable', async () => {
  const lab = scripted();
  await launchPreviewBrowser('http://127.0.0.1:1/', 5000, { kind: 'primary' }, false, { started() {}, monitors, execute: lab.execute, start: lab.start, log: lab.log });
  assert.ok(lab.spawned[0].args.includes('--do-not-de-elevate'));
  assert.ok(lab.spawned[0].args.includes('--remote-debugging-pipe'));
  assert.equal((lab.spawned[0].stdio as string[])[2], 'pipe', 'stderr is read, never ignored');
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.match(lab.lines[0] ?? '', /exit code 13 after \d+ ms, elevated yes: .*Remote debugging pipe/, 'a primary-screen launch that ends at once is logged too');
  assert.ok(lab.scripts.some(script => script.includes('CommandLine')), 'anything left behind with the launch\'s profile is ended');
});

test('the log line carries no drive path, user name or URL', () => {
  assert.equal(scrubbedBrowserLine('open C:\\Users\\jo\\x.txt at https://a.b/c?d=1 by jo', 'jo'), 'open <path> at <url> by <user>');
});
