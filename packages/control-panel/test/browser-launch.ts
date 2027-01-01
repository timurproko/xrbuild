// Test-process browser ownership and bounded startup; never retry a failed browser.
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Chrome's startup allowance. node:test counts startup inside each test's own time limit, so a browser test's limit
 * holds this allowance for each Chrome it starts plus the time its own steps need. On loaded hosted runners Chrome has
 * taken over 30 s to load its launch page, which timed out tests whose limit also had to hold their steps.
 */
export const BROWSER_STARTUP_MS = 60000;
export const BROWSER_STDERR_BYTES = 8192;

/** One cold-start allowance shared by port publication, HTTP, WebSocket and initial CDP commands. */
export function browserStartupBudget(options: { now?: () => number; timeoutMs?: number } = {}) {
  const now = options.now ?? (() => performance.now()), timeoutMs = options.timeoutMs ?? BROWSER_STARTUP_MS;
  const deadlineMs = now() + timeoutMs;
  return Object.freeze({ deadlineMs, remaining(phase: string) {
    const remaining = Math.ceil(deadlineMs - now());
    if (remaining <= 0) throw new Error(`Browser startup failed: ${phase} exceeded the shared ${timeoutMs} ms deadline`);
    return remaining;
  } });
}

export function browserArguments(profile: string, { initialUrl = 'about:blank', logToStderr = false, deviceScaleFactor, headed = false, fakeMicrophone = false }: { initialUrl?: string; logToStderr?: boolean; deviceScaleFactor?: number; headed?: boolean; fakeMicrophone?: boolean } = {}): string[] {
  return [...(headed ? [] : ['--headless=new']), '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    // Like the native host, keep ownership on elevated Windows runners instead of
    // asking Explorer to relaunch the browser under a different token/process.
    '--do-not-de-elevate', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    // Chrome asks Windows 11 22H2 and later for a random local port for each TCP connection. Where Windows' flow-steering
    // port tracker runs, as on hosted Windows Server 2025 runners, about one such connect in 16,384 fails at once with
    // WSAENOBUFS (System log: Tcpip 4231). Chrome ends that request with net::ERR_NO_BUFFER_SPACE, and a lost module
    // leaves the page loading. Chrome reads only its last --disable-features switch: add other features to this one.
    '--disable-features=TcpPortRandomizationWin',
    // A panel page's web font request that hung held the page's load event, which the page waits for before it shows its
    // content: the test failed with 'Page not ready'. Every host but the test's own servers fails at once, before any
    // lookup; the fixture answers web font requests itself (browser-fixture.ts). It is a launch rule rather than Fetch
    // interception, which tests use to pause their own requests: interception sees a request before this rule.
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    ...(logToStderr ? ['--enable-logging=stderr'] : []),
    // A real display scale: CDP device-metrics emulation reports the ratio but keeps 1x border snapping.
    ...(deviceScaleFactor ? [`--force-device-scale-factor=${deviceScaleFactor}`] : []),
    // Chrome's own fake microphone, for a page that asks for one; the permission is still the browser's to give.
    ...(fakeMicrophone ? ['--use-fake-device-for-media-stream'] : []), initialUrl];
}

/**
 * A page for the launch tab. A fresh profile's first page request waits for one-time network setup, mostly the cookie
 * store; on loaded hosted Windows runners that wait has passed 10 s. Loading this page first spends it inside the
 * startup deadline instead of the first test navigation's command limit.
 */
export async function serveFirstPage() {
  let markRequested!: () => void;
  const requested = new Promise<void>(resolve => { markRequested = resolve; });
  const server = http.createServer((_request, response) => {
    markRequested();
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end('<!doctype html><title>Browser ready</title>');
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()); });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    requested,
    close() { server.closeAllConnections(); server.close(); },
  };
}

export async function waitForBrowserPort(options: {
  readPort(): Promise<string>;
  state(): { error?: Error; exitCode: number | null; signalCode: string | null };
  stderr(): string;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  deadlineMs?: number;
}): Promise<string> {
  const now = options.now ?? (() => performance.now());
  const wait = options.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? BROWSER_STARTUP_MS, deadline = options.deadlineMs ?? now() + timeoutMs;
  let lastRead = 'DevToolsActivePort not written';
  const fail = (reason: string): never => {
    const stderr = Buffer.from(options.stderr()).subarray(-BROWSER_STDERR_BYTES).toString('utf8');
    throw new Error(`Browser startup failed: ${reason}; ${lastRead}${stderr ? `\nstderr (tail): ${stderr}` : ''}`);
  };
  const inspect = () => {
    const state = options.state();
    if (state.error) fail(state.error.message);
    if (state.exitCode !== null || state.signalCode !== null) fail(`exited before readiness (code ${state.exitCode}, signal ${state.signalCode})`);
  };
  for (;;) {
    inspect();
    let text: string | undefined;
    try { text = await options.readPort(); }
    catch (error) { lastRead = `DevToolsActivePort read failed (${(error as NodeJS.ErrnoException).code ?? 'unknown'})`; }
    inspect();
    if (now() > deadline) fail(`not ready within ${timeoutMs} ms`);
    if (text !== undefined) {
      const [port, endpoint] = text.trim().split(/\r?\n/);
      // Chrome can expose an empty/partial file while publishing the endpoint.
      // Neither a partial line nor an out-of-range port is readiness evidence.
      if (text.length <= 4096 && /^\d+$/.test(port ?? '') && Number(port) > 0 && Number(port) <= 65535
        && /^\/devtools\/browser\/[^\s]+$/.test(endpoint ?? '')) return port;
      lastRead = 'DevToolsActivePort is incomplete or invalid';
    }
    const remaining = deadline - now();
    if (remaining <= 0) fail(`not ready within ${timeoutMs} ms`);
    await wait(Math.min(100, remaining));
  }
}
