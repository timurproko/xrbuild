// One aggregate startup budget, including recovery; test callbacks are never retried.
export const BROWSER_STARTUP_MS = 30000;
export class BrowserStartupTimeout extends Error {}

export async function startBrowserWithRetry<T>(options: {
  start(attempt: number, deadline: number): Promise<T>;
  reap(): Promise<void>;
  log(event: string, detail?: object): void;
  now?: () => number;
}): Promise<T> {
  const now = options.now ?? (() => performance.now()), deadline = now() + BROWSER_STARTUP_MS;
  for (let attempt = 1; attempt <= 2; attempt++) {
    // Reserve half the original allowance for a fresh-profile recovery, not another 30 seconds.
    const attemptDeadline = attempt === 1 ? now() + BROWSER_STARTUP_MS / 2 : deadline;
    try { return await options.start(attempt, attemptDeadline); }
    catch (error) {
      options.log('startup-failed', { attempt, error: String(error) });
      await options.reap(); // A cleanup failure MUST prevent a retry.
      if (!(error instanceof BrowserStartupTimeout) || attempt === 2 || now() >= deadline) throw error;
      options.log('startup-retry', { retry: 1, maxRetries: 1, remainingMs: Math.floor(deadline - now()) });
    }
  }
  throw new Error('Unreachable browser startup state');
}
export const BROWSER_STDERR_BYTES = 8192;

export function browserArguments(profile: string): string[] {
  return ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    // Like the native host, keep ownership on elevated Windows runners instead of
    // asking Explorer to relaunch the browser under a different token/process.
    '--do-not-de-elevate', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'];
}

export async function waitForBrowserPort(options: {
  readPort(): Promise<string>;
  state(): { error?: Error; exitCode: number | null; signalCode: string | null };
  stderr(): string;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}): Promise<string> {
  const now = options.now ?? (() => performance.now());
  const wait = options.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? BROWSER_STARTUP_MS, deadline = now() + timeoutMs;
  let lastRead = 'DevToolsActivePort not written';
  const fail = (reason: string, timeout = false): never => {
    const stderr = Buffer.from(options.stderr()).subarray(-BROWSER_STDERR_BYTES).toString('utf8');
    const Failure = timeout ? BrowserStartupTimeout : Error;
    throw new Failure(`Browser startup failed: ${reason}; ${lastRead}${stderr ? `\nstderr (tail): ${stderr}` : ''}`);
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
    if (now() > deadline) fail(`not ready within ${timeoutMs} ms`, true);
    if (text !== undefined) {
      const [port, endpoint] = text.trim().split(/\r?\n/);
      // Chrome can expose an empty/partial file while publishing the endpoint.
      // Neither a partial line nor an out-of-range port is readiness evidence.
      if (text.length <= 4096 && /^\d+$/.test(port ?? '') && Number(port) > 0 && Number(port) <= 65535
        && /^\/devtools\/browser\/[^\s]+$/.test(endpoint ?? '')) return port;
      lastRead = 'DevToolsActivePort is incomplete or invalid';
    }
    const remaining = deadline - now();
    if (remaining <= 0) fail(`not ready within ${timeoutMs} ms`, true);
    await wait(Math.min(100, remaining));
  }
}
