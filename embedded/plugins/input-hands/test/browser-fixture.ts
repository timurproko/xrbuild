import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { browserArguments, browserStartupBudget, serveWebFonts, waitForBrowserPort, BROWSER_STDERR_BYTES } from './browser-launch.ts';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory, onTeardown, endTestBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

type BrowserTarget = { type: string; url: string; webSocketDebuggerUrl?: string };
type Browser = {
  send(method: string, params?: object): Promise<any>;
  evaluate(expression: string): Promise<any>;
  waitFor(expression: string): Promise<any>;
  waitForEvent(method: string, match: (params: any) => boolean, action: () => Promise<unknown>): Promise<any>;
};
type BrowserEvent = { method: string; params: any };

// Allowance for one step after startup: a reply, a page state or a browser event. A loaded hosted runner has taken
// over 800 ms to finish one small download, so a page state or event gets the same allowance as a reply.
const BROWSER_STEP_MS = 10000;

/** Opt-in real-browser checks use isolated profiles and task-owned scratch. */
export async function withBrowser(t: TestContext, url: string, ready: string, run: (browser: Browser) => Promise<void>) {
  const profile = await temporaryDirectory(t, { prefix: 'shell-browser' });
  const startup = browserStartupBudget();
  // Chrome starts on a blank tab: the real page is navigated to once the font answering is on, so its first request meets it.
  const processHandle = spawn(process.env.XRB_TEST_BROWSER!, browserArguments(profile, 'about:blank'), { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket: WebSocket | undefined, webFonts: ReturnType<typeof serveWebFonts> | undefined, launchError: Error | undefined, stderr = Buffer.alloc(0);
  processHandle.on('error', error => launchError = error);
  processHandle.stderr?.on('data', chunk => { stderr = Buffer.from(Buffer.concat([stderr, Buffer.from(chunk)]).subarray(-BROWSER_STDERR_BYTES)); });
  const exited = new Promise<void>(resolve => processHandle.once('close', () => resolve()));
  let closing = false, ending: Promise<void> | undefined;
  const end = (graceMs?: number) => ending ??= (async () => {
    await endTestBrowser(processHandle, { profile, ...(graceMs === undefined ? {} : { graceMs }) });
    socket?.close();
    webFonts?.close();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([exited, new Promise<void>(resolve => { timer = setTimeout(resolve, 3000); })]); }
    finally { if (timer) clearTimeout(timer); }
  })();
  // Runs before the profile is removed, also for a test stopped at its time limit that never reached its own ending.
  onTeardown(t, () => end(0));
  try {
    const port = await waitForBrowserPort({
      deadlineMs: startup.deadlineMs,
      readPort: () => readFile(path.join(profile, 'DevToolsActivePort'), 'utf8'),
      state: () => ({ error: launchError, exitCode: processHandle.exitCode, signalCode: processHandle.signalCode }),
      stderr: () => stderr.toString('utf8'),
    });
    const targetPhase = `initial browser target for ${url}`;
    let debuggerUrl: string | undefined;
    while (!debuggerUrl) {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(startup.remaining(targetPhase)) });
      assert.ok(response.ok, `Browser debugging endpoint: HTTP ${response.status}`);
      const targets = await response.json() as BrowserTarget[];
      debuggerUrl = targets.find(target => target.type === 'page' && target.url === 'about:blank')?.webSocketDebuggerUrl;
      if (!debuggerUrl) await delay(Math.min(100, startup.remaining(targetPhase)));
    }
    socket = new WebSocket(debuggerUrl);
    await new Promise<void>((resolve, reject) => {
      const clear = () => { clearTimeout(timer); socket!.removeEventListener('open', opened); socket!.removeEventListener('error', failed); socket!.removeEventListener('close', closed); };
      const opened = () => { clear(); resolve(); };
      const failed = () => { clear(); reject(new Error('Browser debugging connection failed')); };
      const closed = () => { clear(); reject(new Error('Browser closed before the debugging connection opened')); };
      const timeout = startup.remaining('debugging connection');
      const timer = setTimeout(() => { clear(); reject(new Error('Browser debugging connection exceeded the startup deadline')); }, timeout);
      socket!.addEventListener('open', opened, { once: true }); socket!.addEventListener('error', failed, { once: true }); socket!.addEventListener('close', closed, { once: true });
    });
    let id = 0, started = false;
    const pending = new Map<number, { resolve: (value: any) => void; reject: (error: unknown) => void }>();
    const listeners = new Set<(event: BrowserEvent) => void>();
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      if (message.method) { for (const listener of listeners) listener(message); return; }
      const entry = pending.get(message.id);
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
      const timeoutMs = started ? BROWSER_STEP_MS : startup.remaining(method);
      const key = ++id, timeout = setTimeout(() => { pending.delete(key); reject(new Error(`Timed out: ${method}`)); }, timeoutMs);
      pending.set(key, { resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } });
      socket!.send(JSON.stringify({ id: key, method, params }));
    });
    const evaluate = async (expression: string) => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    /** Polls until the page's own state makes the expression truthy, and returns its value. */
    const waitFor = async (expression: string) => {
      const deadline = performance.now() + BROWSER_STEP_MS;
      for (;;) {
        const value = await evaluate(expression);
        if (value) return value;
        if (performance.now() >= deadline) throw new Error(`Page state not reached within ${BROWSER_STEP_MS} ms: ${expression}`);
        await delay(20);
      }
    };
    /** Resolves with the first matching event; listening starts before the action, so an event it causes at once is kept. */
    const waitForEvent = async (method: string, match: (params: any) => boolean, action: () => Promise<unknown>) => {
      let listener!: (event: BrowserEvent) => void, timer: ReturnType<typeof setTimeout> | undefined;
      const received = new Promise<any>((resolve, reject) => {
        listener = event => { if (event.method === method && match(event.params)) resolve(event.params); };
        timer = setTimeout(() => reject(new Error(`${method} not received within ${BROWSER_STEP_MS} ms`)), BROWSER_STEP_MS);
      });
      // A timeout while the action is still running is reported by the await below, not as an unhandled rejection.
      received.catch(() => {});
      listeners.add(listener);
      try { await action(); return await received; }
      finally { clearTimeout(timer); listeners.delete(listener); }
    };
    webFonts = serveWebFonts(debuggerUrl!, startup.remaining('web font interception'));
    await webFonts.ready;
    await send('Page.navigate', { url });
    const pagePhase = `page readiness for ${url}`;
    while (!await evaluate(`location.href === ${JSON.stringify(url)} && !document.body?.classList.contains('workspace-pending') && !document.querySelector('[data-page-pending]') && (${ready})`)) {
      await delay(Math.min(100, startup.remaining(pagePhase)));
    }
    startup.remaining(pagePhase);
    started = true;
    await run({ send, evaluate, waitFor, waitForEvent });
    closing = true;
    await send('Browser.close');
  } finally {
    // Ending Chrome from outside while it creates a helper leaves that helper suspended for good, so the browser of a
    // failed test is still asked to close and gets to exit by itself; its reply is not awaited.
    if (!closing && socket?.readyState === WebSocket.OPEN) {
      closing = true;
      try { socket.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch { /* end() ends it */ }
    }
    await end();
  }
}
