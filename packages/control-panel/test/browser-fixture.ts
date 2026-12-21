import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { browserArguments, browserStartupBudget, serveFirstPage, waitForBrowserPort, BROWSER_STDERR_BYTES } from './browser-launch.ts';
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface BrowserSession {
  send(method: string, params?: object): Promise<any>;
  on<T>(method: string, listener: (params: T) => void): () => void;
  evaluate(expression: string): Promise<any>;
  navigate(url: string, ready: string, options?: { loading?: boolean }): Promise<void>;
}

/** Opt-in real-browser checks use isolated profiles and task-owned scratch. */
export async function withBrowser(run: (browser: BrowserSession) => Promise<void>) {
  // No test context here: the run boundary owns the profile; it is still removed below once the browser has exited.
  const profile = await temporaryDirectory(undefined, { prefix: 'shell-browser' });
  const startup = browserStartupBudget();
  const firstPage = await serveFirstPage();
  const processHandle = spawn(process.env.XRB_TEST_BROWSER!, browserArguments(profile, { initialUrl: firstPage.url }), { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket: WebSocket | undefined, launchError: Error | undefined, stderr = Buffer.alloc(0);
  processHandle.on('error', error => launchError = error);
  processHandle.stderr?.on('data', chunk => { stderr = Buffer.from(Buffer.concat([stderr, Buffer.from(chunk)]).subarray(-BROWSER_STDERR_BYTES)); });
  const exited = new Promise<void>(resolve => processHandle.once('close', () => resolve()));
  try {
    const port = await waitForBrowserPort({
      deadlineMs: startup.deadlineMs,
      readPort: () => readFile(path.join(profile, 'DevToolsActivePort'), 'utf8'),
      state: () => ({ error: launchError, exitCode: processHandle.exitCode, signalCode: processHandle.signalCode }),
      stderr: () => stderr.toString('utf8'),
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser startup failed: the launch tab did not request its first page within the startup deadline')), startup.remaining('first page request'));
      firstPage.requested.then(() => { clearTimeout(timer); resolve(); });
      exited.then(() => { clearTimeout(timer); reject(new Error(`Browser startup failed: exited before its first page request\nstderr (tail): ${stderr.toString('utf8')}`)); });
    });
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(startup.remaining('debugging target creation')) });
    assert.ok(response.ok, `Browser debugging endpoint: HTTP ${response.status}`);
    const target = await response.json() as { webSocketDebuggerUrl: string };
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      const clear = () => { clearTimeout(timer); socket!.removeEventListener('open', opened); socket!.removeEventListener('error', failed); socket!.removeEventListener('close', closed); };
      const opened = () => { clear(); resolve(); };
      const failed = () => { clear(); reject(new Error('Browser debugging connection failed')); };
      const closed = () => { clear(); reject(new Error('Browser closed before the debugging connection opened')); };
      const timeout = startup.remaining('debugging connection');
      const timer = setTimeout(() => { clear(); reject(new Error('Browser debugging connection exceeded the startup deadline')); }, timeout);
      socket!.addEventListener('open', opened, { once: true }); socket!.addEventListener('error', failed, { once: true }); socket!.addEventListener('close', closed, { once: true });
    });
    let id = 0, closing = false, started = false;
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
      const timeoutMs = started ? 10000 : startup.remaining(method);
      const key = ++id, timeout = setTimeout(() => { pending.delete(key); reject(new Error(`Timed out: ${method}`)); }, timeoutMs);
      pending.set(key, { resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } });
      socket!.send(JSON.stringify({ id: key, method, params }));
    });
    const on = <T>(method: string, listener: (params: T) => void) => {
      const connection = socket!;
      const receive = (event: MessageEvent) => {
        const message = JSON.parse(String(event.data));
        if (message.method === method) listener(message.params as T);
      };
      connection.addEventListener('message', receive);
      return () => connection.removeEventListener('message', receive);
    };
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
    await send('Page.enable');
    await send('Page.bringToFront');
    startup.remaining('initial CDP readiness');
    started = true;
    await run({ send, on, evaluate, navigate });
    closing = true;
    await send('Browser.close');
  } finally {
    socket?.close(); processHandle.kill(); firstPage.close();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([exited, new Promise<void>(resolve => { timer = setTimeout(resolve, 3000); })]); }
    finally { if (timer) clearTimeout(timer); }
    await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}
