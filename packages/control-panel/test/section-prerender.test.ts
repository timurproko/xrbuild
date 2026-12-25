import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { changesSections, sectionTargets, SECTION_PRERENDER_LIMIT } from '../ui/features/shell/section-prerender.js';

// These tests guard which sections the menu asks for (never the page in view, within the limit), which writes load them again,
// and that theme.js holds writes and repeating timers while a page is loaded out of sight.
const origin = 'http://127.0.0.1:5181';
const item = (id: string, href: string, current = false) => ({ dataset: { navigation: id }, href, getAttribute: (name: string) => name === 'aria-current' && current ? 'page' : null });
const menu = (...items: ReturnType<typeof item>[]) => ({ querySelectorAll: () => items }) as unknown as ParentNode;

test('a menu on Apps asks for Hands, Cameras and Debug, never the page in view, a tool of another origin or a page with a query', () => {
  const targets = sectionTargets(menu(
    item('projects', `${origin}/`, true), item('hands', `${origin}/hands/`), item('debug', `${origin}/debug/`),
    item('plugins', `${origin}/plugins/`), item('settings', `${origin}/settings/`), item('calibration', `${origin}/calibration/`),
    item('charts', `${origin}/charts/`), item('elsewhere', 'http://127.0.0.1:9999/hands/'),
  ) as never, origin);
  assert.deepEqual(targets.map(target => target.href), [`${origin}/hands/`, `${origin}/debug/`, `${origin}/calibration/`]);
  assert.deepEqual(sectionTargets(menu(item('hands', `${origin}/hands/?preset=x`), item('calibration', 'http://127.0.0.1:9999/calibration/')) as never, origin), []);
});

test('a menu on the Apps document showing Plugins never asks for Apps, which that document switches to in place', () => {
  const items = [item('projects', `${origin}/`), item('plugins', `${origin}/plugins/`, true), item('hands', `${origin}/hands/`), item('calibration', `${origin}/calibration/`)];
  assert.deepEqual(sectionTargets(menu(...items) as never, origin, ['projects']).map(target => target.id), ['hands', 'calibration']);
});

test('from Hands the menu asks for Apps, Debug and Cameras, and never for more than the limit', () => {
  const all = [item('projects', `${origin}/`), item('hands', `${origin}/hands/`), item('debug', `${origin}/debug/`), item('calibration', `${origin}/calibration/`)];
  const without = (id: string) => all.map(entry => entry.dataset.navigation === id ? { ...entry, getAttribute: () => 'page' } : entry);
  assert.deepEqual(sectionTargets(menu(...without('hands')) as never, origin).map(target => target.id), ['projects', 'debug', 'calibration']);
  assert.equal(SECTION_PRERENDER_LIMIT, 4);
  assert.ok(sectionTargets(menu(...all, ...all, ...all) as never, origin).length <= SECTION_PRERENDER_LIMIT);
});

test('only a write that can change what a section shows loads the sections again', () => {
  assert.equal(changesSections({ method: 'PUT', url: '/api/hands/presets/selected' }, origin), true);
  assert.equal(changesSections({ method: 'POST', url: `${origin}/api/run/pause` }, origin), true);
  assert.equal(changesSections({ method: 'GET', url: '/api/hands' }, origin), false);
  // The Hands page posts its session status every second and a log line now and then: neither changes a section.
  assert.equal(changesSections({ method: 'POST', url: '/api/hands/session/status' }, origin), false);
  assert.equal(changesSections({ method: 'POST', url: '/api/activity' }, origin), false);
  assert.equal(changesSections({ method: 'POST', url: '/api/calibration/capture' }, origin), false);
  assert.equal(changesSections({ method: 'POST', url: 'http://127.0.0.1:9999/api/run/pause' }, origin), false);
});

// theme.js is the first script of every page; it runs here against a document that is prerendering or not.
function loadTheme(prerendering: boolean) {
  const listeners = new Map<string, Array<() => void>>();
  const events: Array<{ type: string; detail: unknown }> = [];
  const sent: Array<{ method: string; url: string }> = [];
  const timers = new Map<number, { handler: () => void; delay: number }>();
  let timerId = 100;
  const document = {
    prerendering, documentElement: { dataset: {}, getAttribute: () => null }, head: {}, readyState: 'loading',
    addEventListener: (type: string, listener: () => void) => { listeners.set(type, [...listeners.get(type) ?? [], listener]); },
    dispatchEvent: (event: { type: string; detail: unknown }) => { events.push(event); },
  };
  class WriteEvent { type: string; detail: unknown; constructor(type: string, init?: { detail: unknown }) { this.type = type; this.detail = init?.detail; } }
  const sandbox: Record<string, any> = {
    document, CustomEvent: WriteEvent, Event: WriteEvent, sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null },
    fetch: async (input: string, init?: { method?: string }) => { sent.push({ method: init?.method ?? 'GET', url: String(input) }); return { ok: true }; },
    setInterval: (handler: () => void, delay: number) => { timers.set(++timerId, { handler, delay }); return timerId; },
    clearInterval: (id: number) => { timers.delete(id); },
    addEventListener() {}, dispatchEvent() {},
  };
  sandbox.window = sandbox;
  vm.runInContext(readFileSync(new URL('../ui/design-system/theme.js', import.meta.url), 'utf8'), vm.createContext(sandbox));
  const show = () => { document.prerendering = false; for (const listener of listeners.get('prerenderingchange') ?? []) listener(); };
  return { window: sandbox as { fetch: (input: string, init?: object) => Promise<unknown>; setInterval: (handler: () => void, delay: number) => number; clearInterval: (id: number) => void }, sent, timers, events, show };
}

test('a page loaded out of sight sends its writes and starts its repeating timers only once shown, and reads at once', async () => {
  const page = loadTheme(true);
  await page.window.fetch('/api/hands', {});
  const write = page.window.fetch('/api/hands/presets/selected', { method: 'PUT' });
  const kept = page.window.setInterval(() => {}, 1000), dropped = page.window.setInterval(() => {}, 1000);
  page.window.clearInterval(dropped);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(page.sent, [{ method: 'GET', url: '/api/hands' }], 'the read went out, the write waits');
  assert.equal(page.timers.size, 0, 'no timer runs while hidden');
  assert.ok(kept < 0 && dropped < 0, 'held timers have ids the browser never gives out');
  page.show();
  await write;
  assert.deepEqual(page.sent.map(request => request.method), ['GET', 'PUT']);
  assert.deepEqual([...page.timers.values()].map(timer => timer.delay), [1000], 'only the timer that was not cleared starts');
  page.window.clearInterval(kept);
  assert.equal(page.timers.size, 0, 'a held id still clears the timer it became');
});

test('a page in view sends writes and starts timers at once, and reports each finished write', async () => {
  const page = loadTheme(false);
  await page.window.fetch('/api/run/pause', { method: 'POST' });
  const id = page.window.setInterval(() => {}, 500);
  assert.deepEqual(page.sent, [{ method: 'POST', url: '/api/run/pause' }]);
  assert.ok(id > 0 && page.timers.size === 1);
  assert.deepEqual(JSON.parse(JSON.stringify(page.events.map(event => ({ type: event.type, detail: event.detail })))), [{ type: 'xrb-write', detail: { method: 'POST', url: '/api/run/pause' } }]);
});
