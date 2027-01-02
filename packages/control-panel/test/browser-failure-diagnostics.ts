import { randomUUID } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { mkdir, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

export interface BrowserNavigationState {
  path: string;
  allowsPending: boolean;
  phase: 'mark previous document' | 'Page.navigate' | 'wait for readiness' | 'ready';
}

type DiagnosticRequest = (method: string, params: object, timeoutMs: number) => Promise<any>;
type BrowserMilestone = 'debuggingPortMs' | 'targetRequestedMs' | 'targetHeadersMs' | 'firstTargetMs' | 'targetConnectedMs';
type HttpEvent = { request: IncomingMessage; response: ServerResponse };
type HttpRequest = { path: string; method: string | null; receivedMs: number; finishedMs: number | null; status: number | null };
/** Chrome's own account of one request, from its Network events: where a request that never reached the server stopped. */
type ChromeRequest = {
  url: string; type: string | null; priority: string | null; initiator: string | null;
  // The page asked for it; the network stack sent its headers; the response headers arrived; the body ended or failed.
  requestedMs: number; sentMs: number | null; responseMs: number | null; finishedMs: number | null; failedMs: number | null;
  status: number | null; fromCache: boolean; connectionId: number | null; connectionReused: boolean | null;
  error: string | null; canceled: boolean | null; blockedReason: string | null;
};
type LogEntry = { ms: number; source: string; level: string; text: string };
type SentCommand = { method: string; expression: string | null; sentMs: number | null };
type TimedOutCommand = SentCommand & { timeoutMs: number; timedOutMs: number; lateReplyMs: number | null };

const HTTP_ROWS = 64, CHROME_ROWS = 256, LOG_ROWS = 32, COMMAND_ROWS = 16, TIMED_OUT_ROWS = 8, STALL_ROWS = 32;
// The test process samples its own event loop this often, and keeps a sample that ran at least STALL_MS late.
const SAMPLE_MS = 100, STALL_MS = 250;
const ADDRESS = /\b(?:https?|wss?|file):\/\/[^\s"'<>]+/gi;
/** Adds a row to a bounded log; a full log gives up its oldest settled row, never one still open. */
function keep<T>(rows: T[], row: T, limit: number, settled: (row: T) => boolean): boolean {
  if (rows.length >= limit) {
    const index = rows.findIndex(settled);
    if (index < 0) return false;
    rows.splice(index, 1);
  }
  rows.push(row);
  return true;
}
/** A request's address without its query: a path on the tested origin, otherwise origin and path. */
function requestAddress(href: string, origin: string | undefined) {
  const parsed = URL.parse(href);
  if (!parsed) return '[unparsed]';
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return parsed.protocol;
  return (parsed.origin === origin ? parsed.pathname : parsed.origin + parsed.pathname).slice(0, 512);
}
/** What a command asked the page to run, without addresses and cut to 200 characters; null for other commands. */
function commandExpression(params: any) {
  const code = params?.expression ?? params?.functionDeclaration;
  return typeof code === 'string' ? code.replace(ADDRESS, '[URL omitted]').replace(/\s+/g, ' ').trim().slice(0, 200) : null;
}

export function observeBrowserFailure(now = () => performance.now()) {
  const started = now();
  const elapsed = () => Math.round((now() - started) * 10) / 10;
  const startup: Partial<Record<BrowserMilestone, number>> = {};
  let firstNavigation: ReturnType<typeof observeNavigation> | undefined;
  let currentNavigation: ReturnType<typeof observeNavigation> | undefined;
  let networkError: string | null = null;
  // DevTools commands by the fixture's key, from sending until Chrome replies or the command's time runs out.
  const inFlight = new Map<number, SentCommand>(), timedOut: TimedOutCommand[] = [], timedOutKeys = new Map<number, TimedOutCommand>();
  let lastReply: (SentCommand & { repliedMs: number }) | null = null;
  // A sample that runs late is time this process read no reply and fired no timer: a command's time can run out
  // across such a stall although Chrome answered it in time.
  const eventLoop = { sampleMs: SAMPLE_MS, longestLateMs: 0, stalls: [] as { endedMs: number; lateMs: number }[], dropped: 0 };
  let sampledAt = now();
  const sampler = setInterval(() => {
    const at = now(), lateMs = Math.round(at - sampledAt - SAMPLE_MS);
    sampledAt = at;
    eventLoop.longestLateMs = Math.max(eventLoop.longestLateMs, lateMs);
    if (lateMs < STALL_MS) return;
    if (eventLoop.stalls.length >= STALL_ROWS) { eventLoop.stalls.shift(); eventLoop.dropped++; }
    eventLoop.stalls.push({ endedMs: elapsed(), lateMs });
  }, SAMPLE_MS);
  sampler.unref();

  function observeNavigation(url: URL | null) {
    const requests: HttpRequest[] = [], documents: HttpRequest[] = [];
    const outstanding = new WeakMap<IncomingMessage, HttpRequest>();
    const chrome = new Map<string, ChromeRequest>(), chromeRows: ChromeRequest[] = [], log: LogEntry[] = [];
    const dropped = { http: 0, chrome: 0, log: 0 };
    const browser = { requestedMs: null as number | null, firstResponseMs: null as number | null, status: null as number | null };
    const beganMs = elapsed();
    let navigateSentMs: number | null = null, navigateRepliedMs: number | null = null;
    let documentRequestId: string | undefined;
    const port = url?.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? Number(url.port || 80) : null;
    return {
      request(req: IncomingMessage) {
        if (port === null || req.socket.localPort !== port || !req.url?.startsWith('/')) return;
        const pathname = req.url.split(/[?#]/, 1)[0].slice(0, 512);
        const row = { path: pathname, method: req.method ?? null, receivedMs: elapsed(), finishedMs: null, status: null };
        outstanding.set(req, row);
        // Keep the first document requests even when their assets and API calls fill the recent log.
        if (pathname === url?.pathname && documents.length < 8) documents.push(row);
        else if (!keep(requests, row, HTTP_ROWS, request => request.finishedMs !== null)) dropped.http++;
      },
      finish(req: IncomingMessage, res: ServerResponse) {
        const row = outstanding.get(req);
        if (row) { row.status = res.statusCode; row.finishedMs = elapsed(); }
      },
      event(method: string | undefined, params: any) {
        this.chromeEvent(method, params);
        if (method === 'Network.requestWillBeSent' && params.type === 'Document' && browser.requestedMs === null) {
          const requested = URL.parse(params.request.url);
          if (url && requested?.origin === url.origin && requested.pathname === url.pathname) {
            documentRequestId = params.requestId;
            browser.requestedMs = elapsed();
          }
        } else if (method === 'Network.responseReceived' && params.type === 'Document'
          && documentRequestId !== undefined && params.requestId === documentRequestId && browser.firstResponseMs === null) {
          browser.firstResponseMs = elapsed();
          browser.status = params.response.status;
        }
      },
      /** Records requests this navigation started, and settles them even after a later navigation began. */
      chromeEvent(method: string | undefined, params: any) {
        if (method === 'Network.requestWillBeSent') {
          if (!this.current() || chrome.has(params.requestId)) return;
          const row: ChromeRequest = {
            url: requestAddress(params.request?.url ?? '', url?.origin), type: params.type ?? null,
            priority: params.request?.initialPriority ?? null, initiator: params.initiator?.type ?? null,
            requestedMs: elapsed(), sentMs: null, responseMs: null, finishedMs: null, failedMs: null, status: null,
            fromCache: false, connectionId: null, connectionReused: null, error: null, canceled: null, blockedReason: null,
          };
          if (keep(chromeRows, row, CHROME_ROWS, request => request.finishedMs !== null || request.failedMs !== null)) chrome.set(params.requestId, row);
          else dropped.chrome++;
          return;
        }
        if (method === 'Log.entryAdded') {
          if (!this.current()) return;
          const entry = params.entry ?? {};
          const text = String(entry.text ?? '').replace(/\b(?:https?|wss?):\/\/[^\s"'<>]+/gi, match => requestAddress(match, url?.origin)).slice(0, 300);
          if (log.length < LOG_ROWS) log.push({ ms: elapsed(), source: String(entry.source ?? ''), level: String(entry.level ?? ''), text });
          else dropped.log++;
          return;
        }
        const row = chrome.get(params?.requestId);
        if (!row) return;
        if (method === 'Network.requestWillBeSentExtraInfo') row.sentMs ??= elapsed();
        else if (method === 'Network.requestServedFromCache') row.fromCache = true;
        else if (method === 'Network.responseReceived') {
          row.responseMs ??= elapsed();
          row.status = params.response?.status ?? null;
          row.fromCache ||= !!params.response?.fromDiskCache || !!params.response?.fromPrefetchCache;
          row.connectionId = params.response?.connectionId ?? null;
          row.connectionReused = params.response?.connectionReused ?? null;
        } else if (method === 'Network.loadingFinished') row.finishedMs = elapsed();
        else if (method === 'Network.loadingFailed') {
          row.failedMs = elapsed();
          row.error = params.errorText ?? null; row.canceled = params.canceled ?? null;
          row.blockedReason = params.blockedReason ?? params.corsErrorStatus?.corsError ?? null;
        }
      },
      current: () => false,
      sent() { navigateSentMs = elapsed(); },
      replied() { navigateRepliedMs = elapsed(); },
      snapshot() {
        return {
          path: url?.pathname ?? null, beganMs, navigateSentMs, navigateRepliedMs, browser: { ...browser },
          http: [...documents, ...requests].sort((a, b) => a.receivedMs - b.receivedMs).map(row => ({ ...row })),
          chrome: chromeRows.map(row => ({ ...row })), log: log.map(entry => ({ ...entry })), dropped: { ...dropped },
        };
      },
    };
  }

  const requestStart = channel('http.server.request.start'), responseFinish = channel('http.server.response.finish');
  const onRequest = (message: unknown) => currentNavigation?.request((message as HttpEvent).request);
  const onResponse = (message: unknown) => {
    const { request, response } = message as HttpEvent;
    currentNavigation?.finish(request, response);
    if (firstNavigation !== currentNavigation) firstNavigation?.finish(request, response);
  };
  requestStart.subscribe(onRequest);
  responseFinish.subscribe(onResponse);
  return {
    mark(name: BrowserMilestone) { startup[name] = elapsed(); },
    navigation(url: URL | null) {
      const navigation = observeNavigation(url);
      navigation.current = () => currentNavigation === navigation;
      currentNavigation = navigation;
      firstNavigation ??= currentNavigation;
      return currentNavigation;
    },
    event(method: string | undefined, params: any) {
      currentNavigation?.event(method, params);
      if (firstNavigation !== currentNavigation) firstNavigation?.chromeEvent(method, params);
    },
    networkUnavailable() { networkError = 'Could not enable Chrome Network events'; },
    /** The fixture sent command `key`; `previous` is its key when it went before to a page that has since left. */
    sent(key: number, method: string, params: object, previous?: number) {
      if (previous !== undefined) inFlight.delete(previous);
      inFlight.set(key, { method, expression: commandExpression(params), sentMs: elapsed() });
    },
    replied(key: number) {
      const command = inFlight.get(key);
      if (command) { inFlight.delete(key); lastReply = { ...command, repliedMs: elapsed() }; }
      else { const late = timedOutKeys.get(key); if (late) late.lateReplyMs ??= elapsed(); }
    },
    /** Command `key` ran out of time; a command that never reached a page has no key. */
    timedOut(key: number | undefined, method: string, params: object, timeoutMs: number) {
      const command = key === undefined ? undefined : inFlight.get(key);
      if (key !== undefined) inFlight.delete(key);
      if (timedOut.length >= TIMED_OUT_ROWS) return;
      const row = { method, expression: commandExpression(params), sentMs: command?.sentMs ?? null, timeoutMs, timedOutMs: elapsed(), lateReplyMs: null };
      timedOut.push(row);
      if (key !== undefined) timedOutKeys.set(key, row);
    },
    snapshot(stderr: string, exitCode: number | null, signalCode: string | null) {
      return {
        clock: 'milliseconds since Chrome launch', capturedMs: elapsed(), startup: { ...startup },
        firstNavigation: firstNavigation?.snapshot() ?? null,
        failedNavigation: currentNavigation && currentNavigation !== firstNavigation ? currentNavigation.snapshot() : null,
        networkError,
        commands: {
          lastReply: lastReply && { ...lastReply }, timedOut: timedOut.map(row => ({ ...row })),
          inFlight: [...inFlight.values()].slice(0, COMMAND_ROWS).map(row => ({ ...row })),
        },
        testEventLoop: { ...eventLoop, stalls: eventLoop.stalls.map(stall => ({ ...stall })) },
        chrome: {
          exitCode, signalCode,
          stderr: stderr.split(/\r?\n/).filter(line => !line.includes('CONSOLE(')).join('\n')
            .replace(ADDRESS, '[URL omitted]'),
        },
      };
    },
    close() { clearInterval(sampler); requestStart.unsubscribe(onRequest); responseFinish.unsubscribe(onResponse); },
  };
}

type BrowserFailureTrace = ReturnType<ReturnType<typeof observeBrowserFailure>['snapshot']>;

// Collect structural state, not the document, URL query, storage, or field values.
const snapshotExpression = `(() => {
  const select = selector => document.querySelector(selector);
  const state = node => node && ({
    tag: node.localName, id: node.id || null, role: node.getAttribute('role'),
    key: node.dataset.surface ?? node.dataset.choice ?? node.dataset.tab ?? node.dataset.view ?? null,
    selected: node.getAttribute('aria-selected'), pressed: node.getAttribute('aria-pressed'),
    checked: node.getAttribute('aria-checked'), disabled: node.matches(':disabled,[aria-disabled="true"]'), hidden: node.hidden,
  });
  const layout = node => {
    const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { ...state(node), left: rect.left, width: rect.width, height: rect.height, scrollHeight: node.scrollHeight,
      heightAnimating: node.hasAttribute('data-ds-height-animating'),
      transition: style.transitionProperty, duration: style.transitionDuration };
  };
  return {
    path: location.pathname,
    readiness: {
      document: document.readyState, visibility: document.visibilityState, fonts: document.fonts.status,
      previousDocument: window.__fixturePreviousDocument === true,
      workspacePending: !!document.body?.classList.contains('workspace-pending'),
      pagePending: !!select('[data-page-pending]'), shellPending: !!select('[data-page-shell-pending]'),
      loadingImages: Array.from(document.images).filter(image => !image.complete).length,
      projectsRendered: !!select('#projects .proj'), settingsRendered: !!select('#component-settings'),
    },
    selection: {
      project: select('#projects .proj.selected')?.dataset.id ?? null,
      focus: state(document.activeElement),
      controls: [...document.querySelectorAll('[role="tab"][aria-selected="true"], [data-choice][aria-pressed="true"], #run-dock button:not([data-run-pause]), [data-settings-key="debug"] [role="switch"]')].slice(0, 24).map(state),
      debugCards: document.querySelectorAll('#run-debug .app-debug-card').length,
    },
    transitions: {
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      layout: [...document.querySelectorAll('.project-workflow-tabs, .ds-tab-indicator, .hands-panel, #debug-sidebar, [data-ds-height-animating]')].slice(0, 24).map(layout),
      animations: document.getAnimations().slice(0, 24).map(animation => ({
        target: animation.effect?.target instanceof Element ? state(animation.effect.target) : null,
        property: animation.transitionProperty ?? animation.animationName ?? null,
        playState: animation.playState, pending: animation.pending,
        progress: animation.effect?.getComputedTiming().progress ?? null,
      })),
    },
  };
})()`;

export async function collectBrowserFailure(root: string, request: DiagnosticRequest | undefined, navigation: BrowserNavigationState | undefined, trace: BrowserFailureTrace) {
  // These deadlines are independent of the test; capture starts only after the original failure.
  const budgetMs = 1500;
  const [snapshot, screenshot] = await Promise.allSettled([
    request?.('Runtime.evaluate', { expression: snapshotExpression, returnByValue: true }, budgetMs).then(reply => {
      if (reply.exceptionDetails || !reply.result?.value) throw new Error('Page state unavailable');
      return reply.result.value;
    }),
    request?.('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, budgetMs).then(reply => {
      if (typeof reply.data !== 'string' || !reply.data) throw new Error('Screenshot unavailable');
      return Buffer.from(reply.data, 'base64');
    }),
  ]);
  const folder = path.join(root, `browser-${randomUUID()}`);
  await mkdir(folder, { recursive: true });
  let image: string | null = null;
  let imageError = screenshot.status === 'rejected' ? String(screenshot.reason) : request ? null : 'No open browser target';
  if (screenshot.status === 'fulfilled' && screenshot.value) {
    try {
      await writeFile(path.join(folder, 'viewport.png'), screenshot.value);
      image = 'viewport.png';
    } catch (error) { imageError = String(error); }
  }
  await writeFile(path.join(folder, 'state.json'), JSON.stringify({
    testFile: process.argv[1] ? path.relative(process.cwd(), process.argv[1]) : null,
    navigation: navigation ?? null,
    trace,
    page: snapshot.status === 'fulfilled' ? snapshot.value ?? null : null,
    screenshot: image,
    captureErrors: {
      page: snapshot.status === 'rejected' ? String(snapshot.reason) : request ? null : 'No open browser target',
      screenshot: imageError,
    },
  }, null, 2));
  console.error(`[browser-fixture] Failure diagnostics: ${path.basename(folder)}/state.json${image ? ' and viewport.png' : ''}`);
}
