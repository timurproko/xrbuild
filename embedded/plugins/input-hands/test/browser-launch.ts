// Test-process browser ownership and bounded startup; never retry a failed browser.
export const BROWSER_STARTUP_MS = 60000;
export const BROWSER_STDERR_BYTES = 8192;

/** One cold-start allowance through readiness of the initial page. */
export function browserStartupBudget(options: { now?: () => number; timeoutMs?: number } = {}) {
  const now = options.now ?? (() => performance.now()), timeoutMs = options.timeoutMs ?? BROWSER_STARTUP_MS;
  const deadlineMs = now() + timeoutMs;
  return Object.freeze({ deadlineMs, remaining(phase: string) {
    const remaining = Math.ceil(deadlineMs - now());
    if (remaining <= 0) throw new Error(`Browser startup failed: ${phase} exceeded the shared ${timeoutMs} ms deadline`);
    return remaining;
  } });
}

export function browserArguments(profile: string, url: string): string[] {
  return ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    // Like the native host, keep ownership on elevated Windows runners instead of
    // asking Explorer to relaunch the browser under a different token/process.
    '--do-not-de-elevate', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    // Chrome asks Windows 11 22H2 and later for a random local port for each TCP connection. Where Windows' flow-steering
    // port tracker runs, as on hosted Windows Server 2025 runners, about one such connect in 16,384 fails at once with
    // WSAENOBUFS (System log: Tcpip 4231), and Chrome ends that request with net::ERR_NO_BUFFER_SPACE.
    // Chrome reads only its last --disable-features switch: add other features to this one.
    '--disable-features=TcpPortRandomizationWin', url];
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
