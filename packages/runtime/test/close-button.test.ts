import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { closeButtonAvailable, closeButtonLaunchParameters, closeButtonWanted, shellDocument } from '../src/close-button.ts';
import { mountDebugCloseButton } from '../src/debug-close-button.ts';
import type { CloseCursorAppearance } from '../src/debug-close-cursor.ts';
import type { DisplayInfo, HostInfo } from '../src/host.ts';
import { markPointerProvenance } from '../src/pointer-provenance.ts';
import { PanelFrame } from '../src/stereo.ts';

const page = 'https://app.local/index.html';

test('the close X is off by default; a launch choice wins over the built page, which wins over the app option', () => {
  assert.equal(closeButtonWanted(undefined, page, undefined), false);
  assert.equal(closeButtonWanted(true, page, undefined), true, 'the app option');
  assert.equal(closeButtonWanted(true, page, { closeButton: false }), false, 'the built page wins');
  assert.equal(closeButtonWanted(false, page, { closeButton: true }), true);
  assert.equal(closeButtonWanted(false, `${page}?app-close-button=1`, { closeButton: false }), true, 'the run choice wins');
  assert.equal(closeButtonWanted(true, `${page}?app-close-button=0`, { closeButton: true }), false);
  assert.equal(closeButtonWanted(false, `${page}?xrb-close-button=1`, undefined), true, 'the historical namespace is read too');
  assert.equal(closeButtonWanted(false, `${page}?app-close-button=yes`, undefined), false, 'anything else is ignored');
  assert.deepEqual(closeButtonLaunchParameters(undefined), []);
  assert.deepEqual(closeButtonLaunchParameters(true), [['app-close-button', '1']]);
  assert.deepEqual(closeButtonLaunchParameters(false), [['app-close-button', '0']]);
});

test('the close X shows only where closing works: a fullscreen native host with a close request', () => {
  const host = (fields: Partial<HostInfo>) => fields as HostInfo;
  assert.equal(closeButtonAvailable(null), false, 'a browser page cannot close its tab');
  assert.equal(closeButtonAvailable(host({ fullscreen: false, requestClose() {} })), false, 'a window keeps its own close button');
  assert.equal(closeButtonAvailable(host({ fullscreen: true })), false, 'an older host without the close request');
  assert.equal(closeButtonAvailable(host({ fullscreen: true, requestClose() {} })), true);
});

test('a built page carries the app setting once, replaced on a rebuild and left out when unset', () => {
  const html = '<!doctype html><html><head><title>A</title></head><body></body></html>';
  const on = shellDocument(html, { closeButton: true });
  assert.match(on, /<head><!--app-shell--><script>globalThis\.__APP_SHELL__=\{"closeButton":true\};<\/script><!--\/app-shell--><title>/);
  const off = shellDocument(on, { closeButton: false });
  assert.equal(off.match(/__APP_SHELL__/g)?.length, 1);
  assert.match(off, /"closeButton":false/);
  assert.equal(shellDocument(on, undefined), html);
});

function pointerEvent(type: string, { pointerType = 'mouse', hand = false, trusted = true, clientX = 773, clientY = 26, target }: {
  pointerType?: string; hand?: boolean; trusted?: boolean; clientX?: number; clientY?: number; target?: EventTarget;
} = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), { pointerType, clientX, clientY, pointerId: 1, button: 0 });
  Object.defineProperty(event, 'isTrusted', { value: trusted }); // Stand in for a browser-generated event under Node.
  if (target) Object.defineProperty(event, 'target', { value: target });
  if (hand) markPointerProvenance(event, { handId: 1, captured: false, cancelled: false });
  return event;
}

const display: DisplayInfo = { widthM: 1, heightM: .6, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: true };
const outputWindow = () => Object.assign(new EventTarget(), { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, screen: { height: 1080 } });
function fixture(view?: ReturnType<typeof outputWindow>) {
  const attributes = new Map<string, string>(), priorities = new Map<string, string>();
  const children = new Set<object>();
  let closes = 0;
  const styles = () => {
    const values: Record<string, string> = {};
    return Object.assign(values, { setProperty(name: string, value: string, priority: string) { values[name] = value; priorities.set(name, priority); } });
  };
  const svgNode = () => {
    const attrs = new Map<string, string>();
    return { style: styles(), attrs, setAttribute: (key: string, value: string) => attrs.set(key, value) };
  };
  const strokes = svgNode(), glyph = { ...svgNode(), append: (child: unknown) => assert.equal(child, strokes) };
  const paintedText: string[] = [];
  function makeCanvas() {
    const ctx = { beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clearRect() {}, save() {}, restore() {}, stroke() {}, fill() {}, arc() {},
      scale() {}, roundRect() {}, measureText: (s: string) => ({ width: 9 * s.length }), fillText: (s: string) => paintedText.push(s) };
    const canvas = { width: 0, height: 0, style: styles(), getContext: () => ctx, setAttribute() {}, remove: () => children.delete(canvas) };
    return canvas;
  }
  const canvases: ReturnType<typeof makeCanvas>[] = [];
  let active: object | null = null;
  const element = (attrs = new Map<string, string>()) => {
    const childNodes: object[] = [];
    const node = Object.assign(new EventTarget(), { style: styles(), attrs, disabled: false, textContent: '', childNodes,
      append: (...nodes: object[]) => { childNodes.push(...nodes); }, setAttribute: (name: string, value: string) => attrs.set(name, value),
      remove: () => { children.delete(node); if (active && active !== button) active = null; }, focus: () => { active = node; } });
    return node;
  };
  const button = element(attributes);
  let madeButton = false;
  const nodes: ReturnType<typeof element>[] = [];
  const doc = Object.assign(new EventTarget(), { title: '', defaultView: view, createElement: (tag: string) => {
    if (tag === 'canvas') { const canvas = makeCanvas(); canvases.push(canvas); return canvas; }
    if (tag === 'button' && !madeButton) { madeButton = true; return button; }
    const node = element(); nodes.push(node); return node;
  }, createElementNS: (_ns: string, tag: string) => tag === 'svg' ? glyph : strokes, body: { append: (child: object) => children.add(child) } });
  Object.defineProperty(doc, 'activeElement', { get: () => active });
  const host: HostInfo = { fullscreen: true, version: 2, stereo: false, display,
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
    requestClose() { assert.equal(this, host); closes++; } };
  const document = doc as unknown as Document;
  const move = (pointerType = 'mouse', hand = false) => (view ?? doc).dispatchEvent(pointerEvent('pointermove', { pointerType, hand }));
  return { button, glyph, strokes, document, attributes, priorities, host, move, mounted: () => children.has(button), closes: () => closes,
    overlay: () => canvases.find(canvas => children.has(canvas)), children, paintedText,
    modal: () => nodes.find(node => children.has(node) && node.attrs.get('role') === 'dialog'),
    control: (label: string) => nodes.findLast(node => node.textContent === label)!,
    mount: (cursor?: () => CloseCursorAppearance, appName?: string) => mountDebugCloseButton(host, { option: true, href: page, cursor, appName }, document)! };
}

test('debug close is a fixed DOM glyph, revealed only by the mouse and faded after two idle seconds', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(), { dispose } = f.mount();
  try {
    assert.ok(f.mounted());
    assert.match(f.strokes.attrs.get('d') ?? '', /^M.+L.+M.+L.+$/);
    assert.equal(f.button.style.position, 'fixed');
    assert.equal(f.attributes.get('aria-label'), 'Close app');
    const state = () => [f.button.style.opacity, f.button.style.pointerEvents, f.button.disabled, f.attributes.get('aria-hidden')];
    const hidden = ['0', 'none', true, 'true'];
    const visible = ['1', 'auto', false, 'false'];
    assert.deepEqual(state(), hidden);
    f.move('touch'); f.move('pen'); f.move('mouse', true);
    assert.deepEqual(state(), hidden, 'touch, pen and hand-derived mouse events do not reveal it');
    f.move();
    assert.deepEqual(state(), visible);
    t.mock.timers.tick(1500);
    f.move();
    t.mock.timers.tick(1999);
    assert.deepEqual(state(), visible, 'movement restarts the full idle timeout');
    t.mock.timers.tick(1);
    assert.deepEqual(state(), hidden);
    assert.match(f.button.style.transition, /^opacity /);
    f.move();
    assert.deepEqual(state(), visible, 'the mouse can reveal it again');
  } finally { dispose(); }
});

test('debug close glyph has equal painted insets and a fixed hit area with native hover feedback only', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(), { dispose } = f.mount();
  try {
    const { style } = f.button;
    assert.deepEqual([style.width, style.height], ['48px', '48px']);
    assert.equal(f.glyph.attrs.get('viewBox'), '0 0 24 24');
    assert.deepEqual([f.glyph.style.width, f.glyph.style.height], ['24px', '24px']);
    const points = f.strokes.attrs.get('d')!.match(/\d+/g)!.map(Number);
    const stroke = Number(f.strokes.attrs.get('stroke-width')) / 2;
    const topInset = parseFloat(style.top) + (48 - 24) / 2 + Math.min(...points.filter((_, i) => i % 2)) - stroke;
    const rightInset = parseFloat(style.right) + (48 - 24) / 2 + 24 - Math.max(...points.filter((_, i) => !(i % 2))) - stroke;
    assert.equal(topInset, rightInset);
    assert.equal(topInset, 20);
    assert.equal(f.glyph.style.pointerEvents, 'none');
    assert.match(style.transition, /color 120ms/);
    assert.match(f.glyph.style.transition, /transform 120ms/);
    const state = () => [style.color, f.glyph.style.transform];
    const neutral = ['rgba(255,255,255,0.55)', 'scale(1)'];
    const enter = (options?: Parameters<typeof pointerEvent>[1]) => f.button.dispatchEvent(pointerEvent('pointerenter', options));
    enter();
    assert.deepEqual(state(), neutral, 'a hidden button cannot highlight');
    f.move();
    assert.equal(style.cursor, 'default', 'an app already using the system cursor keeps it');
    enter({ pointerType: 'touch' }); enter({ trusted: false }); enter({ hand: true });
    f.button.dispatchEvent(pointerEvent('pointermove'));
    assert.deepEqual(state(), neutral, 'reveal, synthetic input and hands do not highlight');
    enter();
    assert.deepEqual(state(), ['#fff', 'scale(1.15)']);
    assert.equal(style.transform, undefined, 'hover never expands or moves the hit area');
    f.button.dispatchEvent(pointerEvent('pointerleave', { trusted: false }));
    assert.deepEqual(state(), ['#fff', 'scale(1.15)']);
    f.button.dispatchEvent(pointerEvent('pointerleave'));
    assert.deepEqual(state(), neutral);
    enter();
    t.mock.timers.tick(2000);
    assert.deepEqual(state(), neutral, 'an idle fade also clears the hover styling');
  } finally { dispose(); }
});

test('mono close scales its glyph, stroke, hit area and insets in physical pixels, not CSS pixels', () => {
  const view = outputWindow(), f = fixture(view), close = f.mount();
  const expected = (scale: number) => {
    const dpr = view.devicePixelRatio, { style } = f.button;
    const glyph = parseFloat(f.glyph.style.height), stroke = Number(f.strokes.attrs.get('stroke-width')) * glyph / 24;
    const width = parseFloat(style.width), height = parseFloat(style.height);
    const inset = (edge: string, hit: number) => (parseFloat(edge) + (hit - glyph) / 2 + glyph * 3 / 24 - stroke / 2) * dpr;
    assert.deepEqual([width * dpr, height * dpr, glyph * dpr, stroke * dpr], [48, 48, 24, 2].map(n => n * scale));
    assert.deepEqual([inset(style.top, height), inset(style.right, width)], [20 * scale, 20 * scale]);
  };
  try {
    expected(1);
    // Host metadata still says 450px and screen reports the previous monitor; the fullscreen viewport is live.
    Object.assign(view, { innerWidth: 3840, innerHeight: 2160 });
    view.dispatchEvent(new Event('resize'));
    expected(2);
    Object.assign(view, { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 2 });
    close.update(new THREE.Scene(), new PanelFrame(), 0);
    expected(2); // Recovered on a frame even without a resize event.
    Object.assign(view, { innerWidth: 7680, innerHeight: 4320, devicePixelRatio: 1 });
    view.dispatchEvent(new Event('resize'));
    expected(3);
    Object.assign(view, { innerWidth: 1280, innerHeight: 720 });
    view.dispatchEvent(new Event('resize'));
    expected(1);
    Object.assign(view, { innerWidth: 0, innerHeight: 0, devicePixelRatio: 2 });
    view.dispatchEvent(new Event('resize'));
    expected(2); // Fall back to the screen's CSS height when a viewport height isn't reported.
  } finally { close.dispose(); }
});

for (const spansPanel of [false, true]) {
  test(`stereo close and its hit region scale from the full output height (${spansPanel ? 'woven pointer' : 'SBS halves'})`, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const view = outputWindow(), f = fixture(view), scene = new THREE.Scene(), panel = new PanelFrame();
    const eye = { width: 960, height: 1080 };
    const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: view.innerWidth, height: view.innerHeight }) });
    const close = mountDebugCloseButton(f.host, { option: true, href: page,
      stereo: { canvas: canvas as unknown as HTMLCanvasElement, eyeSize: () => eye, spansPanel } }, f.document)!;
    const event = (type: string, clientX: number, clientY: number) => view.dispatchEvent(pointerEvent(type, { target: canvas, clientX, clientY }));
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);
    try {
      for (const [width, height, dpr, scale, eyeDpr] of [[1920, 1080, 1, 1, 1], [3840, 2160, 1, 2, 1], [3840, 2160, 2, 2, 2], [3840, 2160, 2, 2, 1]]) {
        Object.assign(view, { innerWidth: width / dpr, innerHeight: height / dpr, devicePixelRatio: dpr });
        // Exercise both a full-resolution eye and a DPR-2 host whose eye dimensions are in CSS units.
        eye.width = width / (2 * eyeDpr); eye.height = height / eyeDpr;
        event('pointermove', 100, 100);
        close.update(scene, panel, height);
        assert.equal(f.button.style.display, 'none');
        const glyph = scene.getObjectByName('app-debug-close-stereo')!.children[0];
        near(glyph.scale.x / display.widthM * width / 2, 24 * scale);
        near(glyph.scale.y / display.heightM * height, 24 * scale);
        near((.5 - (glyph.position.x + glyph.scale.x * 10 / 24) / display.widthM) * width / 2, 20 * scale);
        near((.5 - (glyph.position.y + glyph.scale.y * 10 / 24) / display.heightM) * height, 20 * scale);
        assert.equal(glyph.position.z, 0);
        const end = 54 * scale;
        for (const edge of spansPanel ? [view.innerWidth] : [view.innerWidth / 2, view.innerWidth]) {
          const x = (inset: number) => edge - (spansPanel ? 2 : 1) * inset / dpr;
          assert.equal(event('pointerdown', x(end + 1), (end - 1) / dpr), true, 'outside the scaled horizontal boundary');
          assert.equal(event('pointerdown', x(end - 1), (end + 1) / dpr), true, 'outside the scaled vertical boundary');
          assert.equal(event('pointerdown', x(end - 1), (end - 1) / dpr), false, 'inside the scaled target');
          event('pointercancel', x(end - 1), (end - 1) / dpr);
        }
      }
    } finally { close.dispose(); }
  });
}
