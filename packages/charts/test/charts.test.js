import assert from 'node:assert/strict';
import test from 'node:test';
import { graph, bars, meter, tone, themeColors, FALLBACK } from '../src/index.js';
import { FakeDocument } from './fake-dom.js';

const host = (tokens) => { const doc = new FakeDocument(tokens); const el = doc.createElement('div'); doc.body.appendChild(el); return { doc, el }; };
const strokes = (ctx) => ctx.calls.filter(c => c.name === 'stroke').map(c => c.strokeStyle);
const fills = (ctx) => ctx.calls.filter(c => c.name === 'fillRect' && c.fillStyle).map(c => c.fillStyle);

test('tone follows the thresholds in either direction', () => {
  assert.equal(tone(60, 57, 30), 'good');
  assert.equal(tone(40, 57, 30), 'warn');
  assert.equal(tone(20, 57, 30), 'bad');
  assert.equal(tone(10, 17.5, 33.4), 'good');   // lower is better when good < warn
  assert.equal(tone(20, 17.5, 33.4), 'warn');
  assert.equal(tone(50, 17.5, 33.4), 'bad');
  assert.equal(tone(50), null);
  assert.equal(tone(null, 57, 30), null);
  assert.equal(tone(Number.NaN, 57, 30), null);
});

test('graph draws each series and keeps a bounded history', () => {
  const { el } = host();
  const g = graph(el, { series: [{ key: 'a' }, { key: 'b' }], capacity: 4, good: 57, warn: 30 });
  assert.equal(el.children.length, 1);
  assert.equal(el.children[0].tagName, 'CANVAS');
  for (let i = 0; i < 6; i++) g.update({ a: i, b: i * 2 });
  assert.deepEqual(g.history(), { a: [2, 3, 4, 5], b: [4, 6, 8, 10] });
  g.update({ a: null });
  assert.deepEqual(g.history().a, [3, 4, 5, null]);
  const ctx = g.canvas.context;
  assert.ok(ctx.calls.some(c => c.name === 'lineTo'));
  const single = graph(host().el, { capacity: 3 });
  single.update(1); single.update(2);
  assert.deepEqual(single.history(), { value: [1, 2] });
});

test('bars colour each sample by its threshold', () => {
  const { el } = host();
  const b = bars(el, { capacity: 8, good: 17.5, warn: 33.4 });
  b.update([10, 20, 50]);
  assert.deepEqual(fills(b.canvas.context).slice(-3), [FALLBACK.ok, FALLBACK.warn, FALLBACK.err]);
  assert.deepEqual(b.history(), [10, 20, 50]);
});

test('meter shows value against total with its tone', () => {
  const { el } = host();
  const m = meter(el, { label: 'Memory', unit: 'GB', good: 50, warn: 80 });
  m.update({ value: 4, total: 16 });
  assert.equal(m.state().fraction, 0.25);
  assert.match(el.textContent, /Memory/);
  assert.match(el.textContent, /4 GB \/ 16 GB/);
  m.update(null);
  assert.match(el.textContent, /–/);
});

test('meter with showTotal false fills against the total and shows the value alone', () => {
  const { el } = host();
  const m = meter(el, { label: 'CPU', total: 100, showTotal: false, format: (v) => `${Math.round(v)}%` });
  m.update(40);
  assert.equal(m.state().fraction, 0.4);
  assert.match(el.textContent, /40%/);
  assert.doesNotMatch(el.textContent, /100%/);
});

test('primitives render with built-in colours and type outside the panel stylesheet', () => {
  const { el } = host();
  assert.deepEqual(themeColors(el), { ...FALLBACK });
  const g = graph(el, { capacity: 4 });
  g.update(1); g.update(2);
  assert.ok(strokes(g.canvas.context).includes(FALLBACK.accent));
  const detached = { ownerDocument: null };
  assert.deepEqual(themeColors(detached), { ...FALLBACK });
});

test('a theme change applies on the next update', () => {
  const { doc, el } = host({ '--accent': '#111111', '--ok': '#00aa00' });
  const g = graph(el, { capacity: 4 });
  g.update(1); g.update(2);
  assert.ok(strokes(g.canvas.context).includes('#111111'));
  doc.tokens['--accent'] = '#86a4ff';
  g.update(3);
  assert.equal(strokes(g.canvas.context).at(-1), '#86a4ff');
  const m = meter(host({ '--ok': '#00aa00' }).el, { good: 1, warn: 0 });
  m.update({ value: 2, total: 4 });
  assert.equal(m.root.children[1].children[0].style.background, '#00aa00');
});

test('dispose empties the element and leaves nothing behind', () => {
  for (const make of [graph, bars, meter]) {
    const { el } = host();
    const chart = make(el, {});
    chart.update(1);
    chart.dispose();
    assert.equal(el.children.length, 0, make.name);
    assert.equal(el.listenerCount(), 0, make.name);
    chart.update(2); // ignored after dispose
    assert.equal(el.children.length, 0, make.name);
  }
});
