// The page the development command shows on the panel address while it prepares the snapshot.
// Loopback only, read only: it serves one page, the design-system files that page needs, and the progress.
import fs from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREPARATION_STEPS, CHECKING_STEP } from '@xr-build/control-panel/dev';

const here = path.dirname(fileURLToPath(import.meta.url));
/** How long a failure stays readable for a page that is watching, before the command exits. */
export const FAILURE_HOLD_MS = 3000;
const WATCHING_MS = 2500;
/** The output a failed page shows and copies: enough to hand the error to someone, bounded for the poll. */
export const LOG_LINES = 400;
/** The step Rebuild's named lines refine. */
const RUNTIME_STEP = PREPARATION_STEPS.indexOf('Preparing application runtime.') + 1;

const GENERIC = /^Command exited with \d+\.?$/;
const ERROR = /\b(error|failed|not found|cannot|unable)\b/i;
/**
 * The reason a preparation failed, from its last output lines: the last error line with its indented continuation
 * (a CMake or compiler message spans several), rather than a generic "Command exited with 1".
 */
export function failureReason(lines, fallback = 'Workspace runtime preparation failed') {
  const text = lines.map(line => String(line).trimEnd()).filter(Boolean);
  for (let at = text.length - 1; at >= 0; at--) {
    const line = text[at];
    // CMake's own status lines (`-- …errors occurred!`) and the generic exit line only repeat that something failed.
    if (GENERIC.test(line.trim()) || line.startsWith('-- ') || /^\s/.test(line) || !ERROR.test(line)) continue;
    let end = at + 1;
    while (end < text.length && /^\s/.test(text[end])) end++;
    const reason = text.slice(at, end).map(part => part.trim()).join(' ');
    return reason.length > 400 ? `${reason.slice(0, 399)}…` : reason;
  }
  return text.findLast(line => !GENERIC.test(line.trim()))?.trim() || text.at(-1)?.trim() || fallback;
}

/** Starts the page on `port`. `ui` is the panel's UI folder (design system). The caller closes it before the panel binds the port. */
export async function startPreparingPage({ port, ui, host = '127.0.0.1', failureHoldMs = FAILURE_HOLD_MS }) {
  const state = { preparing: true, at: 1, total: PREPARATION_STEPS.length, step: CHECKING_STEP, files: 0, failed: null };
  // The output stays in the command; the page receives it only with a failure.
  const output = [];
  let lastPoll = 0, failureRead = () => {};
  const routes = new Map([
    ['/preparing.js', [path.join(here, 'ui/preparing.js'), 'text/javascript; charset=utf-8']],
    ['/design-system/enhancers/preparation-progress.js', [path.join(ui, 'design-system/enhancers/preparation-progress.js'), 'text/javascript; charset=utf-8']],
    ['/design-system/enhancers/job-log.js', [path.join(ui, 'design-system/enhancers/job-log.js'), 'text/javascript; charset=utf-8']],
    ...['design-system/design-system.js', 'design-system/enhancers/scrollbars.js', 'design-system/enhancers/workspace-layout.js', 'design-system/enhancers/range-control.js', 'design-system/enhancers/tab-reorder.js', 'design-system/enhancers/horizontal-drop.js', 'design-system/enhancers/dom-controls.js', 'design-system/enhancers/dropdown.js', 'design-system/enhancers/icons.js', 'design-system/enhancers/floating.js', 'design-system/enhancers/tooltips.js', 'design-system/enhancers/tabs.js', 'design-system/enhancers/panel-motion.js', 'design-system/enhancers/identity-chips.js', 'design-system/enhancers/field-text.js', 'design-system/enhancers/number-steppers.js', 'design-system/enhancers/color-popover.js', 'design-system/enhancers/run-status.js', 'design-system/enhancers/sidebar-splitter.js', 'shared/react-root.js', 'shared/models/job-instance.ts', 'shared/models/preparation-steps.ts']
      .map(name => [`/${name}`, [path.join(ui, name), 'text/javascript; charset=utf-8']]),
    ['/design-system/design-system.css', [path.join(ui, 'design-system/design-system.css'), 'text/css; charset=utf-8']],
    ['/design-system/theme.js', [path.join(ui, 'design-system/theme.js'), 'text/javascript; charset=utf-8']],
  ]);
  const page = path.join(here, 'ui/preparing.html');
  const server = http.createServer((req, res) => {
    const reply = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
    res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try {
      const { port: bound } = server.address();
      if (![`127.0.0.1:${bound}`, `localhost:${bound}`].includes(req.headers.host)) return reply(403, { error: 'Foreign request' });
      // A change (Restart included) is not refused as a failure: `preparing` tells the page to follow the progress instead.
      if (req.method !== 'GET') return reply(503, { error: 'The panel is still being prepared', preparing: true });
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === '/api/preparing') {
        lastPoll = Date.now();
        reply(200, state.failed ? { ...state, log: output.join('\n') } : state);
        if (state.failed) failureRead();
        return;
      }
      const asset = routes.get(url.pathname);
      if (asset) {
        const source = fs.readFileSync(asset[0], 'utf8');
        const body = path.extname(asset[0]) === '.ts' ? stripTypeScriptTypes(source, { mode: 'strip' }) : source;
        return reply(200, body, asset[1]);
      }
      // Every document path gets the page, so a deep link is still there to reload into once the panel answers.
      if (url.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('.html')) return reply(404, { error: 'The panel is still being prepared' });
      lastPoll = Date.now();  // a page that just opened is watching too, before its first poll
      return reply(200, fs.readFileSync(page), 'text/html; charset=utf-8');
    } catch (error) { reply(500, { error: error.message }); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  let closed = null;
  const close = () => closed ??= new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  return {
    port: server.address().port,
    /** Structured phases are emitted by the actual copy/readiness operations, never an estimated file percentage. */
    phase(at, step = PREPARATION_STEPS[at - 1]) {
      if (!Number.isInteger(at) || at < 1 || at > PREPARATION_STEPS.length) throw Error('Invalid preparation phase');
      state.at = at; state.step = step;
    },
    /** Rebuild's existing named steps refine the runtime phase without putting counts in the subtitle. */
    step(line) {
      output.push(String(line)); if (output.length > LOG_LINES) output.shift();
      const match = /^Rebuild:\s*(.+?)[….]*$/.exec(String(line));
      if (state.at === RUNTIME_STEP && match) state.step = match[1].charAt(0).toUpperCase() + match[1].slice(1).replace(/[….]+$/, '') + '.';
    },
    files(count) { state.files = count; },
    /** Publishes the failure and keeps it up until a watching page has read it (never longer than the hold). */
    async fail(message) {
      state.failed = String(message);
      if (Date.now() - lastPoll < WATCHING_MS) {
        let timer;
        await new Promise(resolve => { failureRead = resolve; timer = setTimeout(resolve, failureHoldMs); });
        clearTimeout(timer);
      }
      await close();
    },
    close,
  };
}
