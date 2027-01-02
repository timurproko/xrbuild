import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { after } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { browserArguments, browserStartupBudget, serveFirstPage, waitForBrowserPort, BROWSER_STDERR_BYTES } from './browser-launch.ts';
import { collectBrowserFailure, observeBrowserFailure, type BrowserNavigationState } from './browser-failure-diagnostics.ts';
import { BrowserShutdowns } from './browser-shutdown.ts';
import { serveWebFonts } from './web-fonts.ts';
// A panel server the test starts as a child process inherits this, so the nightly's served-module record names the test.
process.env.XRB_SERVED_TEST ||= process.argv[1];
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/**
 * A ready expression: the page's event stream (the one its console listens to) is open. The Apps page opens it only
 * after its first reads, and an event the panel sends before then never reaches the page.
 */
export const EVENTS_OPEN = 'document.xrbConsole?.events?.readyState === EventSource.OPEN';

interface BrowserSession {
  send(method: string, params?: object): Promise<any>;
  on<T>(method: string, listener: (params: T) => void): () => void;
  evaluate(expression: string): Promise<any>;
  navigate(url: string, ready: string, options?: { loading?: boolean }): Promise<void>;
}

/**
 * Opt-in real-browser checks use isolated profiles and task-owned scratch. With `tab`, the session reaches the page through
 * its tab, so commands follow the page the tab shows when a prerendered page replaces it: Chrome turns prerendering off
 * for a page that DevTools attaches to directly. A command sent while the page is replaced, which Chrome refuses or leaves
 * unanswered because its page left the tab, goes to the page that replaced it. That mode has no Network trace, which
 * attaches to the page directly.
 */
export async function withBrowser(run: (browser: BrowserSession) => Promise<void>, { deviceScaleFactor, tab = false, headed = false, fakeMicrophone = false, profile: keptProfile }: { deviceScaleFactor?: number; tab?: boolean; headed?: boolean; fakeMicrophone?: boolean; profile?: string } = {}) {
  // No test context here: the run boundary owns the profile; the file still removes it once the browser has exited. A
  // profile the test passes is the test's own: it stays, and the browser has exited when this returns, so a second
  // session can start on it as the browser does when it is opened again.
  const profile = keptProfile ?? await temporaryDirectory(undefined, { prefix: 'shell-browser' });
  // The previous session's port: read before this browser writes its own, it names a browser that has exited.
  if (keptProfile) await rm(path.join(profile, 'DevToolsActivePort'), { force: true });
  const startup = browserStartupBudget();
  const diagnosticsRoot = process.env.XRB_TEST_BROWSER_FAILURE_DIR;
  const firstPage = await serveFirstPage();
  const processHandle = spawn(process.env.XRB_TEST_BROWSER!, browserArguments(profile, { initialUrl: firstPage.url, logToStderr: Boolean(diagnosticsRoot), deviceScaleFactor, headed, fakeMicrophone }), { stdio: ['ignore', 'ignore', 'pipe'] });
  const trace = diagnosticsRoot ? observeBrowserFailure() : undefined;
  let navigation: BrowserNavigationState | undefined;
  let debugRequest: Parameters<typeof collectBrowserFailure>[1];
  let socket: WebSocket | undefined, launchError: Error | undefined, stderr = Buffer.alloc(0);
  let chromeEvents: ReturnType<typeof recordChromeEvents> | undefined;
  let webFonts: ReturnType<typeof serveWebFonts> | undefined;
  let closing = false;
  processHandle.on('error', error => launchError = error);
  processHandle.stderr?.on('data', chunk => { stderr = Buffer.from(Buffer.concat([stderr, Buffer.from(chunk)]).subarray(-BROWSER_STDERR_BYTES)); });
  const exited = new Promise<void>(resolve => processHandle.once('close', () => resolve()));
  const endBrowser = endingBrowsers.launched(processHandle, exited, {
    profile,
    release() { trace?.close(); chromeEvents?.close(); webFonts?.close(); socket?.close(); firstPage.close(); },
    removeProfile: () => keptProfile ? Promise.resolve() : rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }),
  });
  try {
    const port = await waitForBrowserPort({
      deadlineMs: startup.deadlineMs,
      readPort: () => readFile(path.join(profile, 'DevToolsActivePort'), 'utf8'),
      state: () => ({ error: launchError, exitCode: processHandle.exitCode, signalCode: processHandle.signalCode }),
      stderr: () => stderr.toString('utf8'),
    });
    trace?.mark('debuggingPortMs');
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser startup failed: the launch tab did not request its first page within the startup deadline')), startup.remaining('first page request'));
      firstPage.requested.then(() => { clearTimeout(timer); resolve(); });
      exited.then(() => { clearTimeout(timer); reject(new Error(`Browser startup failed: exited before its first page request\nstderr (tail): ${stderr.toString('utf8')}`)); });
    });
    trace?.mark('targetRequestedMs');
    const response = tab
      ? await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(startup.remaining('debugging endpoint')) })
      : await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(startup.remaining('debugging target creation')) });
    trace?.mark('targetHeadersMs');
    assert.ok(response.ok, `Browser debugging endpoint: HTTP ${response.status}`);
    const target = await response.json() as { webSocketDebuggerUrl: string };
    trace?.mark('firstTargetMs');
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
    trace?.mark('targetConnectedMs');
    let id = 0, started = false;
    // A page command goes to the page the tab shows (tab mode) or to the connected page; `key` and `session` are where it
    // was last sent.
    interface Command { method: string; params: object; page: boolean; key?: number; session?: string; resolve(value: any): void; reject(error: unknown): void }
    const pending = new Map<number, Command>();
    // Tab mode: the tab's page sessions, newest last. A prerendered page becomes the shown one when it is activated.
    const pages = new Map<string, { targetId: string; subtype: string }>();
    // Tab mode: page commands waiting for the tab to show a page. On activation Chrome detaches the leaving page before it
    // reports the prerendered page as shown.
    const unsent = new Set<Command>();
    let tabSession = '';
    const shownPage = () => [...pages].filter(([, page]) => page.subtype !== 'prerender').at(-1)?.[0];
    const dispatch = (command: Command) => {
      if (command.page && tab && !(command.session = shownPage())) { unsent.add(command); return; }
      const previous = command.key, key = command.key = ++id;
      pending.set(key, command);
      trace?.sent(key, command.method, command.params, previous);
      try { socket!.send(JSON.stringify({ id: key, method: command.method, params: command.params, ...(command.session ? { sessionId: command.session } : {}) })); }
      catch (error) { pending.delete(key); command.reject(error); }
    };
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data)), command = pending.get(message.id);
      if (message.method) trace?.event(message.method, message.params);
      else if (typeof message.id === 'number') trace?.replied(message.id);
      if (message.method === 'Target.attachedToTarget' && message.sessionId === tabSession && message.params.targetInfo.type === 'page')
        pages.set(message.params.sessionId, { targetId: message.params.targetInfo.targetId, subtype: message.params.targetInfo.subtype ?? '' });
      if (message.method === 'Target.detachedFromTarget') {
        pages.delete(message.params.sessionId);
        // Chrome never answers a command the page had not answered when its session detached, as the page leaving the tab
        // on a prerender activation does. It goes to the page that replaced it, so the leaving page may have run it too.
        for (const [key, left] of pending) if (left.page && left.session === message.params.sessionId) { pending.delete(key); dispatch(left); }
      }
      if (message.method === 'Target.targetInfoChanged') {
        for (const page of pages.values()) if (page.targetId === message.params.targetInfo.targetId) page.subtype = message.params.targetInfo.subtype ?? '';
      }
      if (unsent.size && shownPage()) for (const waiting of unsent) { unsent.delete(waiting); dispatch(waiting); }
      if (!command) return;
      pending.delete(message.id);
      // A command that reached the page's session after it detached is refused unrun ("Session with given id not found"),
      // whichever of the refusal and the detach arrives first: it goes to the page that replaced it.
      if (message.error?.code === -32001 && command.page && command.session) { pages.delete(command.session); dispatch(command); return; }
      if (message.error) command.reject(message.error); else command.resolve(message.result);
    });
    // Chrome may close the transport before replying to Browser.close.
    socket.addEventListener('close', () => {
      for (const command of [...pending.values(), ...unsent]) {
        if (closing) command.resolve({}); else command.reject(new Error('Browser connection closed'));
      }
      pending.clear(); unsent.clear();
    });
    const issue = (method: string, params: object, timeoutMs: number, page: boolean, session?: string) => new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(entry.key!); unsent.delete(entry); trace?.timedOut(entry.key, method, params, timeoutMs);
        reject(new Error(`Timed out: ${method}`));
      }, timeoutMs);
      const entry: Command = { method, params, page, session,
        resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); } };
      dispatch(entry);
    });
    const request = (method: string, params: object, timeoutMs: number, sessionId?: string) => issue(method, params, timeoutMs, false, sessionId);
    const pageRequest = (method: string, params: object, timeoutMs: number) => issue(method, params, timeoutMs, true);
    debugRequest = pageRequest;
    const send = (method: string, params: object = {}) => {
      try { return pageRequest(method, params, started ? 10000 : startup.remaining(method)); }
      catch (error) { return Promise.reject(error); }
    };
    if (tab) {
      await request('Target.setDiscoverTargets', { discover: true }, startup.remaining('target discovery'));
      const { targetId } = await request('Target.createTarget', { url: 'about:blank', forTab: true }, startup.remaining('tab creation'));
      tabSession = (await request('Target.attachToTarget', { targetId, flatten: true }, startup.remaining('tab attach'))).sessionId;
      await request('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, startup.remaining('page attach'), tabSession);
      while (!shownPage()) await sleep(Math.min(50, startup.remaining('page session')));
    }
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
      const parsed = trace ? URL.parse(url) : null;
      const observed = trace?.navigation(parsed);
      if (trace) navigation = { path: parsed?.pathname ?? '', allowsPending: loading, phase: 'mark previous document' };
      await evaluate('window.__fixturePreviousDocument = true');
      if (navigation) navigation.phase = 'Page.navigate';
      observed?.sent();
      await send('Page.navigate', { url });
      observed?.replied();
      if (navigation) navigation.phase = 'wait for readiness';
      // A ready expression read before the page has drawn finds none of its elements and can throw, which fails at once
      // instead of being read again. Two windows have no [data-page-pending] element: while the parser waits on a script
      // in the head there is no body at all, and a page whose script renders its content (Hands mounts React into an
      // empty #hands-app) is a static shell, marked only by the body's data-page-shell-pending, until its modules run.
      // Each read names what the page still waits for, or nothing once it is ready, so a page that is not ready in time
      // says why in the failure itself, also where no failure trace is kept, such as a local run.
      const settled = loading ? [] : [
        "!document.body && 'a body, in a document still ' + document.readyState",
        "document.body?.hasAttribute('data-page-shell-pending') && 'body[data-page-shell-pending]'",
        "[...document.querySelectorAll('[data-page-pending]')].map(e => e.localName + (e.id ? '#' + e.id : '') + '[data-page-pending]').join(', ')",
      ];
      const waiting = `(() => {
        if (window.__fixturePreviousDocument) return 'the new document, as the previous one is still shown';
        const __fixtureWaiting = [document.body?.classList.contains('workspace-pending') && 'body.workspace-pending', ${settled.join(', ')}].filter(Boolean);
        if (__fixtureWaiting.length) return __fixtureWaiting.join('; ');
        return (${ready}) ? '' : ${JSON.stringify(`the ready condition: ${ready}`)};
      })()`;
      let unmet = '';
      for (let i = 0; i < 100; i++) {
        // The ready expression is read only for its truthiness. It may end on an element, and an element React renders
        // carries its fiber, whose cycles make Chrome refuse to return it by value ("Object reference chain is too long").
        unmet = await evaluate(waiting);
        if (!unmet) {
          if (navigation) navigation.phase = 'ready';
          return;
        }
        await sleep(100);
      }
      assert.fail(`Page not ready: ${url}\nStill waiting for ${unmet}`);
    };
    // A connection delivers its messages in order, so a reply waits behind every event sent before it. A panel page's
    // Network events come to about 1 MB, and on a loaded runner a readiness reply waited behind them past its 10 s
    // limit, so the failure trace listens on a connection of its own.
    chromeEvents = trace && !tab ? recordChromeEvents(target.webSocketDebuggerUrl, trace, startup.remaining('diagnostics connection')) : undefined;
    await send('Page.enable');
    // Chrome keeps 250 Resource Timing entries per page and silently drops later ones. A panel page's module loads and
    // polls come close to that before a test acts, so tests counting requests from Resource Timing missed requests that
    // reached the server on slow runners. The script runs in every frame of the page before the frame's own scripts;
    // in tab mode it reaches only the page shown at start, not a prerendered page that replaces it.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'performance.setResourceTimingBufferSize(100000)' });
    await send('Page.bringToFront');
    await chromeEvents?.enabled;
    const browserUrl = tab ? target.webSocketDebuggerUrl
      : (await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(startup.remaining('browser endpoint')) })).json() as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl;
    webFonts = serveWebFonts(browserUrl, startup.remaining('web font interception'));
    await webFonts.ready;
    startup.remaining('initial CDP readiness');
    started = true;
    await run({ send, on, evaluate, navigate });
    closing = true;
    if (tab) await request('Browser.close', {}, 10000); else await send('Browser.close');
  } catch (error) {
    if (diagnosticsRoot && trace) {
      try {
        // A reply Chrome sent while this process was stalled is read, a few milliseconds after its command's time ran
        // out, before the trace is taken; on Windows one turn of the event loop does not read it yet.
        await new Promise(resolve => setTimeout(resolve, 100));
        await collectBrowserFailure(diagnosticsRoot, socket?.readyState === WebSocket.OPEN ? debugRequest : undefined, navigation,
          trace.snapshot(stderr.toString('utf8'), processHandle.exitCode, processHandle.signalCode));
      } catch (diagnosticsError) { console.error('[browser-fixture] Could not write failure diagnostics:', diagnosticsError); }
    }
    throw error;
  } finally {
    trace?.close();
    // Ending Chrome from outside while it creates a helper leaves that helper suspended for good, so the browser of a
    // failed test is still asked to close and gets to exit by itself; its reply is not awaited.
    if (!closing && socket?.readyState === WebSocket.OPEN) {
      closing = true;
      try { socket.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch { /* the ending below ends it */ }
    }
    const ending = endBrowser();
    if (keptProfile) await ending;
  }
}

/**
 * Feeds the page's Network and Log events to the failure trace. `enabled` settles once Chrome has turned on Network
 * events, or once that has failed or run out of time; a failure is noted in the trace and never fails the test.
 */
function recordChromeEvents(url: string, trace: ReturnType<typeof observeBrowserFailure>, timeoutMs: number) {
  const connection = new WebSocket(url);
  let settle!: (available: boolean) => void;
  const enabled = new Promise<void>(resolve => {
    const timer = setTimeout(() => settle(false), timeoutMs);
    settle = available => {
      settle = () => undefined;
      clearTimeout(timer);
      if (!available) trace.networkUnavailable();
      resolve();
    };
  });
  connection.addEventListener('open', () => {
    connection.send(JSON.stringify({ id: 1, method: 'Network.enable' }));
    connection.send(JSON.stringify({ id: 2, method: 'Log.enable' }));
  }, { once: true });
  connection.addEventListener('message', event => {
    const message = JSON.parse(String(event.data));
    if (message.method) trace.event(message.method, message.params);
    else if (message.id === 1) settle(!message.error);
  });
  connection.addEventListener('close', () => settle(false), { once: true });
  return { enabled, close: () => connection.close() };
}

const endingBrowsers = new BrowserShutdowns();
const BROWSER_EXIT_LIMIT_MS = 300_000;
after(() => endingBrowsers.drain(BROWSER_EXIT_LIMIT_MS));
