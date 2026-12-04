import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { browserArguments, waitForBrowserPort, startBrowserWithRetry, BrowserStartupTimeout, BROWSER_STDERR_BYTES } from './browser-launch.ts';
import { browserFileVersion, reapBrowser, type BrowserLifetime } from './browser-process.ts';
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function waitForCondition(check: () => Promise<unknown>, label: string, diagnostics?: () => Promise<unknown>) {
  const deadline = performance.now() + 8000;
  do { if (await check()) return; await sleep(50); } while (performance.now() < deadline);
  assert.fail(`Condition timed out: ${label}${diagnostics ? `\n${JSON.stringify(await diagnostics())}` : ''}`);
}
export const until = (evaluate: (expression: string) => Promise<any>, expression: string, diagnostics?: string) =>
  waitForCondition(() => evaluate(expression), expression, diagnostics ? () => evaluate(diagnostics) : undefined);

/** Wait for fonts and two unchanged rendered frames, not an arbitrary screenshot/scroll delay. */
export async function settleLayout(evaluate: (expression: string) => Promise<any>) {
  await evaluate(`(async()=>{await document.fonts.ready;await document.querySelector('#preview')?.contentDocument?.fonts.ready;})()`);
  let previous: string | undefined;
  await waitForCondition(async () => {
    const current = await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>{
      const docs=[document,document.querySelector('#preview')?.contentDocument].filter(Boolean);
      resolve(JSON.stringify(docs.map(doc=>[doc.defaultView.innerWidth,doc.defaultView.innerHeight,doc.defaultView.scrollY,...[doc.documentElement,...doc.querySelectorAll('dialog[open],#preview')].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})])));
    }))`);
    const stable = current === previous; previous = current; return stable;
  }, 'fonts and stable rendered layout');
}

/** Opt-in real-browser checks use isolated profiles and task-owned scratch. */
export async function withBrowser(run: (browser: { send(method: string, params?: object): Promise<any>; evaluate(expression: string): Promise<any>; navigate(url: string, ready: string, options?: { loading?: boolean }): Promise<void> }) => Promise<void>) {
  const artifacts = process.env.XRB_TEST_ROOT ?? path.resolve(import.meta.dirname, '../../../.artifacts');
  await mkdir(artifacts, { recursive: true });
  const started = performance.now(), binary = process.env.XRB_TEST_BROWSER!;
  let attempt = 0, phase = 'binary', phaseStarted = started;
  const log = (event: string, detail: object = {}) => console.log('[browser]', JSON.stringify({ event, at: new Date().toISOString(), attempt, phase, elapsedMs: Math.round(performance.now() - started), phaseMs: Math.round(performance.now() - phaseStarted), ...detail }));
  const enter = (next: string, detail?: object) => { phase = next; phaseStarted = performance.now(); log('phase', detail); };
  log('selected', { binary, image: process.env.ImageVersion, runner: process.env.RUNNER_NAME, region: process.env.RUNNER_REGION });
  log('binary-version', { binary, fileVersion: await browserFileVersion(binary) });
  let profile: string | undefined, processHandle: ReturnType<typeof spawn> | undefined, socket: WebSocket | undefined, lifetime: BrowserLifetime;
  const reap = async () => {
    enter('cleanup'); socket?.close(); socket = undefined;
    if (processHandle && profile) await reapBrowser(processHandle, profile, log, lifetime);
    processHandle = undefined;
    if (profile) { await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); log('profile-removed', { profile }); profile = undefined; }
  };
  try {
    const browser = await startBrowserWithRetry({ reap, log, start: async (number, deadline) => {
    attempt = number;
    profile = await mkdtemp(path.join(artifacts, 'shell-browser-'));
    enter('spawn', { binary, profile, flags: browserArguments(profile) });
    const ownership = lifetime = { startedAt: Date.now() } as BrowserLifetime;
    const child = processHandle = spawn(binary, browserArguments(profile), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    let launchError: Error | undefined, stderr = Buffer.alloc(0);
    child.on('error', error => launchError = error);
    child.once('exit', () => { ownership.exitedAt = Date.now(); });
    child.stderr?.on('data', chunk => { stderr = Buffer.from(Buffer.concat([stderr, Buffer.from(chunk)]).subarray(-BROWSER_STDERR_BYTES)); });
    log('spawned', { pid: child.pid });
    try {
    const budget = (maximum: number) => {
      const remaining = Math.min(maximum, deadline - performance.now());
      if (remaining <= 0) throw new BrowserStartupTimeout(`Browser startup deadline in ${phase}`);
      return Math.max(1, Math.floor(remaining));
    };
    enter('endpoint-file');
    const port = await waitForBrowserPort({
      readPort: () => readFile(path.join(profile!, 'DevToolsActivePort'), 'utf8'),
      state: () => ({ error: launchError, exitCode: child.exitCode, signalCode: child.signalCode }),
      stderr: () => stderr.toString('utf8'), timeoutMs: budget(30000),
    });
    log('endpoint-published', { port }); enter('http-target');
    let target: { webSocketDebuggerUrl: string };
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(budget(5000)) });
      assert.ok(response.ok, `Browser debugging endpoint: HTTP ${response.status}`);
      target = await response.json();
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') throw new BrowserStartupTimeout(`Browser HTTP target timeout; stderr: ${stderr.toString('utf8')}`);
      throw error;
    }
    log('http-ready'); enter('websocket');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      const clear = () => { clearTimeout(timer); socket!.removeEventListener('open', opened); socket!.removeEventListener('error', failed); socket!.removeEventListener('close', closed); };
      const opened = () => { clear(); resolve(); };
      const failed = () => { clear(); reject(new Error('Browser debugging connection failed')); };
      const closed = () => { clear(); reject(new Error('Browser closed before the debugging connection opened')); };
      const timer = setTimeout(() => { clear(); reject(new BrowserStartupTimeout('Browser debugging connection did not open within startup budget')); }, budget(10000));
      socket!.addEventListener('open', opened, { once: true }); socket!.addEventListener('error', failed, { once: true }); socket!.addEventListener('close', closed, { once: true });
    });
    log('websocket-open'); enter('cdp-ready');
    let id = 0, closing = false, inStartup = true;
    const pending = new Map<number, { resolve: (value: any) => void; reject: (error: unknown) => void }>();
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data)), entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) entry.reject(message.error); else entry.resolve(message.result);
    });
    // Chrome may close the transport before replying to Browser.close.
    socket.addEventListener('close', () => {
      for (const entry of pending.values()) {
        if (closing) entry.resolve({}); else entry.reject(new Error('Browser connection closed'));
      }
      pending.clear();
    });
    const send = (method: string, params: object = {}) => new Promise<any>((resolve, reject) => {
      const key = ++id, timeout = setTimeout(() => { pending.delete(key); reject(inStartup ? new BrowserStartupTimeout(`Startup CDP timeout: ${method}`) : new Error(`Timed out: ${method}`)); }, inStartup ? budget(10000) : 10000);
      pending.set(key, { resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } });
      socket!.send(JSON.stringify({ id: key, method, params }));
    });
    const evaluate = async (expression: string) => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const navigate = async (url: string, ready: string, { loading = false } = {}) => {
      await evaluate('window.__fixturePreviousDocument = true');
      await send('Page.navigate', { url });
      for (let i = 0; i < 100; i++) { if (await evaluate(`!window.__fixturePreviousDocument && !document.body?.classList.contains('workspace-pending') && (${loading ? 'true' : "!document.querySelector('[data-page-pending]')"}) && (${ready})`)) return; await sleep(100); }
      assert.fail(`Page not ready: ${url}`);
    };
    log('version', await send('Browser.getVersion'));
    await send('Page.enable');
    await send('Page.bringToFront');
    budget(1); inStartup = false;
    return { send, evaluate, navigate, close: async () => { closing = true; await send('Browser.close'); } };
    } catch (error) {
      log('startup-diagnostics', { pid: child.pid, profile, exitCode: child.exitCode, signalCode: child.signalCode, stderr: stderr.toString('utf8') });
      throw error;
    }
    } });
    enter('callback'); log('callback-entry');
    await run(browser); // Deliberately outside startBrowserWithRetry, even for TimeoutError/assertion failures.
    enter('graceful-close'); await browser.close(); log('graceful-closed');
  } catch (error) {
    log('failed', { error: String(error) }); throw error;
  } finally { await reap(); }
}
