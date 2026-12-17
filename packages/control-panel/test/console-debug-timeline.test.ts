// The console's "Run with hand timeline" follows the same Start blocker as Start: the real tab module over stand-in elements
// and a stand-in panel, with toasts replaced at the import boundary.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const file = new URL('../ui/console-debug.js', import.meta.url);
const toast = 'data:text/javascript,' + encodeURIComponent('export const toast = (message) => { (globalThis.toasts ??= []).push(message); };');
const source = (await readFile(file, 'utf8')).replace(/from '(\.\/[^']+)'/g, (_, specifier) => `from '${specifier === './toast.js' ? toast : new URL(specifier, file).href}'`);
const { createConsoleDebug } = await import('data:text/javascript,' + encodeURIComponent(source));
const module = (code: string) => 'data:text/javascript,' + encodeURIComponent(code);

function element() {
  const listeners: Record<string, Array<(event: unknown) => unknown>> = {};
  return { hidden: false, innerHTML: '', textContent: '', dataset: {} as Record<string, string>, replaceChildren() {}, listeners,
    addEventListener(type: string, listener: (event: unknown) => unknown) { (listeners[type] ??= []).push(listener); } };
}
function fixture(blocker: string | null) {
  const routes: Record<string, unknown> = {
    '/api/debug': { available: true, charts: '', cards: module('export const loadCards = async () => ({ mountCards: () => ({ dispose() {} }) });'),
      client: module('export const createDebugClient = () => ({ setPlugins() {}, connect() {}, setPaused() {}, close() {} });'),
      presets: module('export const resolveAppPreset = () => ({ preset: null });') },
    '/api/debug/presets': { document: { presets: [] }, stored: true, revision: 'd1' }, '/api/debug/topics': { plugins: [] },
    '/api/projects/app/portable-run': { platform: 'desktop', values: {}, workingRevision: 'w1', receipt: { revision: 'r1' } },
  };
  globalThis.fetch = (async (url: URL) => {
    const body = routes[url.pathname];
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body ?? {} };
  }) as never;
  const elements = Object.fromEntries(['box', 'profile', 'empty', 'card', 'none', 'warn', 'note', 'timeline'].map(name => [name, element()]));
  const debug = createConsoleDebug({ origin: 'http://127.0.0.1:1', elements });
  const app = { id: 'app', manifest: { kind: 'app', display: 'desktop' } }, started: unknown[] = [];
  debug.configure({ selected: () => app, startTimeline: async (p: unknown) => { started.push(p); }, blocker: () => blocker });
  const click = async () => { for (const listener of elements.timeline.listeners.click ?? []) await listener({ target: { closest: () => ({}) } }); };
  return { debug, timeline: elements.timeline, started, click };
}

test('Run with hand timeline is disabled with the Start blocker\'s reason and sends nothing', async () => {
  const f = fixture('Wall (not available): choose another one in Settings > General to run');
  await f.debug.load();
  assert.equal(f.timeline.hidden, false);
  assert.match(f.timeline.innerHTML, /data-hand-timeline-run disabled data-tooltip="Wall \(not available\): choose another one in Settings &gt; General to run"/);
  await f.click();
  assert.deepEqual(f.started, [], 'a blocked Run starts nothing');
});
test('without a blocker Run with hand timeline starts the app', async () => {
  const f = fixture(null);
  await f.debug.load();
  assert.match(f.timeline.innerHTML, /<button type="button" class="small" data-hand-timeline-run >Run with hand timeline<\/button>/);
  await f.click();
  assert.equal(f.started.length, 1);
});
