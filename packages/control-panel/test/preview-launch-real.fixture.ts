import assert from 'node:assert/strict';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { endTestBrowser } from '@xr-build/test-runner/browser';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { listMonitors } from '../src/monitors.ts';
import { launchPreviewBrowser, previewPageCapture, previewWindowPlace, requestingProgram } from '../src/preview-browser.ts';
import { identifiedMonitors, type MonitorPlacement } from '../src/run-local-bindings.ts';

// Source: XR2-1125 part 1. launchPreviewBrowser runs unstubbed: real PowerShell, the runner's Chrome in a visible window and its own
// monitor. Run it where a desktop exists (the nightly Host build and tests job, or a PC), with XRB_TEST_BROWSER set to Chrome.
const CHROME = process.env.XRB_TEST_BROWSER ?? '';
const options = { skip: !CHROME, timeout: 120_000 };
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const run = (file: string, args: string[]) => new Promise<string>(resolve => execFile(file, args, { windowsHide: true, encoding: 'utf8' }, (_error, stdout) => resolve(String(stdout))));
const powershell = (script: string) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
const kill = (child: ChildProcess) => child.pid ? run('taskkill.exe', ['/PID', String(child.pid), '/T', '/F']) : Promise.resolve('');

/** Programs whose command line holds `profile`: what a launch must not leave behind. */
async function leftWith(profile: string): Promise<string[]> {
  const out = await powershell(`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${profile.replaceAll("'", "''")}') -and $_.ProcessId -ne $PID } | ForEach-Object { $_.Name }`);
  return out.split(/\r?\n/).filter(Boolean);
}
const profileOf = (args: string[]) => args.find(arg => arg.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length) ?? args[args.indexOf('--profile') + 1];

/** What each start gave: the arguments and the browser, so a test can look for leftovers by the launch's own profile. */
function recording(wrap?: (exe: string, args: string[], options: any) => ChildProcess) {
  const starts: { args: string[]; child: ChildProcess }[] = [];
  const start = ((exe: string, args: string[], opts: any) => { const child = wrap ? wrap(exe, args, opts) : spawn(exe, args, opts); starts.push({ args, child }); return child; }) as typeof spawn;
  return { starts, start };
}

/**
 * Runs `body` as the browser that asked for the preview: a real Chrome holds a connection to this server, which is the
 * connection the launch looks up to learn which browser to start.
 */
async function asRequestingBrowser<T>(t: TestContext, body: (clientPort: number, appUrl: string) => Promise<T>): Promise<T> {
  const folder = await temporaryDirectory(t, { prefix: 'launch-real' });
  let outcome!: { value: T } | { error: unknown }; let finish!: () => void; const done = new Promise<void>(resolve => { finish = resolve; });
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://127.0.0.1');
    if (url.pathname === '/app') { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<title>launch app</title><body style="background:#123;color:#fff"><h1>launch app</h1>'); return; }
    if (url.pathname === '/') { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<script>fetch("/go")</script>'); return; }
    if (url.pathname !== '/go') { response.writeHead(404); response.end(); return; }
    try { outcome = { value: await body(request.socket.remotePort!, `http://127.0.0.1:${(server.address() as { port: number }).port}/app`) }; } catch (error) { outcome = { error }; }
    response.writeHead(200); response.end('done'); finish();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = path.join(folder, 'asker');
  const asker = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, `http://127.0.0.1:${(server.address() as { port: number }).port}/`], { stdio: 'ignore' });
  try { await done; } finally {
    // The folder is removed as soon as the test returns, and taskkill returns while the Chrome it ended may still hold its
    // profile files open, which then refuse deletion (EBUSY on the hosted runner). endTestBrowser returns only once the
    // asker and every process naming its profile have exited. The asker has no debugging connection to be asked to close.
    try { await endTestBrowser(asker, { profile, graceMs: 0 }); }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  }
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
}

/** Both ways a Browser launch is placed: on the primary monitor, and on the one monitor the runner has, chosen by its identity. */
async function placement(which: 'primary' | 'own'): Promise<{ placement: MonitorPlacement; label?: string }> {
  if (which === 'primary') return { placement: { kind: 'primary' } };
  const own = identifiedMonitors(await listMonitors())[0];
  assert.ok(own, 'the runner has a monitor that Windows can tell apart');
  return { placement: { kind: 'bound', targetKey: own.targetKey }, label: own.name };
}

test('the runner\'s token elevation type is printed first', options, async t => {
  const type = (await powershell(`Add-Type -MemberDefinition '[DllImport("advapi32.dll")] public static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t); [DllImport("advapi32.dll")] public static extern bool GetTokenInformation(IntPtr t, int c, out int v, int l, out int r); [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();' -Name Tok -Namespace Xrb; $t = [IntPtr]::Zero; [void][Xrb.Tok]::OpenProcessToken([Xrb.Tok]::GetCurrentProcess(), 8, [ref]$t); $v = 0; $r = 0; [void][Xrb.Tok]::GetTokenInformation($t, 18, [ref]$v, 4, [ref]$r); @{ 1 = 'default'; 2 = 'full'; 3 = 'limited' }[$v]`)).trim();
  console.log(`token elevation type: ${type}`);
  t.diagnostic(`token elevation type: ${type}`);
  assert.ok(['default', 'full', 'limited'].includes(type), type);
  if (type !== 'full') return;
  // Only a full token makes Chrome relaunch itself without administrator rights, which loses the debugging pipe.
  await asRequestingBrowser(t, async (clientPort, appUrl) => {
    const without = recording((exe, args, opts) => spawn(exe, args.filter(arg => arg !== '--do-not-de-elevate'), opts));
    await assert.rejects(launchPreviewBrowser(appUrl, clientPort, { kind: 'primary' }, false, { started() {}, monitors: listMonitors, start: without.start }), { details: { reason: 'preview-window-closed' } });
    const kept = recording();
    const child = await launchPreviewBrowser(appUrl, clientPort, { kind: 'primary' }, false, { started() {}, monitors: listMonitors, start: kept.start });
    await kill(child);
  });
});

for (const [name, which] of [['the primary monitor', 'primary'], ['the runner\'s own monitor', 'own']] as const) {
  test(`a healthy launch on ${name} returns a browser with its own window, and Screenshots capture works`, options, async t => {
    await asRequestingBrowser(t, async (clientPort, appUrl) => {
      const { placement: where, label } = await placement(which);
      const lab = recording();
      const child = await launchPreviewBrowser(appUrl, clientPort, where, false, { started() {}, monitors: listMonitors, label, start: lab.start });
      try {
        const place = await previewWindowPlace(child.pid!);
        assert.ok(place.device, `the browser's window is on a screen: ${JSON.stringify(place)}`);
        const png = await previewPageCapture(child)!();
        assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'a PNG picture of the page');
      } finally { await kill(child); }
    });
  });

  test(`a browser that exits at once on ${name} is refused within 3 seconds and nothing is left running`, options, async t => {
    await asRequestingBrowser(t, async (clientPort, appUrl) => {
      const { placement: where, label } = await placement(which);
      // The same Chrome without the debugging pipe handles: what a relaunched copy gets, and it ends at once.
      const lab = recording((exe, args, opts) => spawn(exe, args, { ...opts, stdio: 'ignore' }));
      let began = 0; const lines: string[] = [];
      await assert.rejects(launchPreviewBrowser(appUrl, clientPort, where, false, { started() { began = Date.now(); }, monitors: listMonitors, label, start: lab.start, log: line => lines.push(line) }),
        (error: any) => error.status === 409 && error.details.reason === 'preview-window-closed' && /exit code \d+/.test(error.message));
      assert.ok(Date.now() - began < 3000, `refused ${Date.now() - began} ms after the browser started`);
      assert.ok(lines.some(line => /exit code \d+ after \d+ ms, elevated (yes|no)/.test(line)), lines.join('\n'));
      await sleep(2500);
      assert.deepEqual(await leftWith(profileOf(lab.starts[0].args)), []);
    });
  });

  test(`a launch stopped before its browser starts leaves no browser on ${name}`, options, async t => {
    await asRequestingBrowser(t, async (clientPort, appUrl) => {
      const { placement: where, label } = await placement(which);
      const none = recording();
      await assert.rejects(launchPreviewBrowser(appUrl, clientPort, where, false, { started() { assert.fail('nothing was started'); }, current: () => false, monitors: listMonitors, label, start: none.start }), /The preview was stopped/);
      assert.equal(none.starts.length, 0, 'no browser was started');
      // Stopped just as the browser exists: its owner refuses it, and the launch must end it.
      const late = recording();
      await assert.rejects(launchPreviewBrowser(appUrl, clientPort, where, false, { started() { throw new Error('The preview was stopped'); }, monitors: listMonitors, label, start: late.start }), /The preview was stopped/);
      assert.equal(late.starts.length, 1);
      await sleep(3000);
      assert.deepEqual(await leftWith(profileOf(late.starts[0].args)), []);
    });
  });
}

// Source: a reported run of Debug Tests > App launch on Browser, whose launches all started XR Build's own Node.js. A
// Debug test reads the browser it was started from while that request is open; its check's launches, asked for later from
// the panel's own process, open in that program.
test('the browser a request came from opens a launch asked for later by another process', options, async t => {
  await asRequestingBrowser(t, async (clientPort, appUrl) => {
    const program = await requestingProgram(clientPort);
    assert.equal(program?.toLowerCase(), path.resolve(CHROME).toLowerCase(), 'the asking Chrome is read from its connection');
    const lab = recording();
    const child = await launchPreviewBrowser(appUrl, { program }, { kind: 'primary' }, false, { started() {}, monitors: listMonitors, start: lab.start });
    try {
      assert.equal(lab.starts.length, 1);
      assert.ok((await previewWindowPlace(child.pid!)).device, 'the started Chrome shows its window on a screen');
    } finally { await kill(child); }
  });
});
