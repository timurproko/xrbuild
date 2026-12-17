import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { closeButtonAvailable, closeButtonLaunchParameters, closeButtonWanted, shellDocument } from '../src/close-button.ts';
import { suspendAppUi } from '../src/app-ui-scope.ts';
import { mountDebugCloseButton } from '../src/debug-close-button.ts';
import { SceneCloseConfirmation } from '../src/debug-close-confirmation.ts';
import type { CloseCursorAppearance } from '../src/debug-close-cursor.ts';
import { KP, type Hand } from '../src/hands.ts';
import type { DisplayInfo, HostInfo } from '../src/host.ts';
import { Runtime } from '../src/index.ts';
import { ARROW_TEXTURE_SIZE, ARROW_TIP, POINTER_TIP } from '../src/interaction/core/cursor-drawing.ts';
import { PokeTarget } from '../src/interaction/core/targets.ts';
import { appLaunchUrl } from '../src/launch-context.ts';
import { markPointerProvenance } from '../src/pointer-provenance.ts';
import { PointerEmulation } from '../src/pointer.ts';
import { loadReturnOverlay } from '../src/return-overlay.ts';
import { PanelFrame, nominalEyes } from '../src/stereo.ts';
import type { SceneHand } from '../src/scene-hands.ts';
import { Board } from '../src/ui/board.ts';
import { Button } from '../src/ui/button.ts';
import { Label } from '../src/ui/label.ts';
import { Dialog } from '../src/ui/dialog.ts';
import { GlassEdge } from '../src/ui/glass-edge.ts';
import { accentTheme, glassTheme } from '../src/ui/visual-theme.ts';
import { FakeSocket } from './fixtures.ts';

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
    close.update(new THREE.Scene(), new PanelFrame(), 0, new THREE.PerspectiveCamera(), nominalEyes(), [], { x: 1, y: 1 });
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
    const view = outputWindow(), f = fixture(view), scene = new THREE.Scene(), panel = new PanelFrame(), camera = new THREE.PerspectiveCamera();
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
        close.update(scene, panel, height, camera, nominalEyes(), [], { x: 1, y: 1 });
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

function dispatchKey(target: EventTarget, type: 'keydown' | 'keyup', key: string, trusted = true, repeat = false) {
  const event = Object.assign(new Event(type, { cancelable: true }), { key, code: key, repeat });
  Object.defineProperty(event, 'isTrusted', { value: trusted });
  return target.dispatchEvent(event);
}
function pressKey(target: EventTarget, key: string, trusted = true) {
  const handled = dispatchKey(target, 'keydown', key, trusted);
  dispatchKey(target, 'keyup', key, trusted);
  return handled;
}

test('keyboard ownership cancels app keys at takeover and swallows their physical release', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const keyboard = Object.getOwnPropertyDescriptor(globalThis, 'KeyboardEvent');
  Object.defineProperty(globalThis, 'KeyboardEvent', { configurable: true, value: class extends Event {
    constructor(type: string, init: KeyboardEventInit) { super(type, init); Object.assign(this, { key: init.key, code: init.code, location: init.location }); }
  } });
  t.after(() => { if (keyboard) Object.defineProperty(globalThis, 'KeyboardEvent', keyboard); else Reflect.deleteProperty(globalThis, 'KeyboardEvent'); });
  const f = fixture(), close = f.mount(), seen: string[] = [];
  for (const type of ['keydown', 'keyup']) f.document.addEventListener(type, event => { seen.push(`${type}:${(event as KeyboardEvent).key}`); });
  const key = (type: 'keydown' | 'keyup', code: string, repeat = false, trusted = true) => dispatchKey(f.document, type, code, trusted, repeat);
  try {
    key('keydown', 'ArrowRight');
    f.move(); f.button.dispatchEvent(pointerEvent('click'));
    assert.deepEqual(seen, ['keydown:ArrowRight', 'keyup:ArrowRight'], 'takeover releases the key before the user lets go');
    key('keydown', 'ArrowRight', true); key('keyup', 'ArrowRight');
    assert.deepEqual(seen, ['keydown:ArrowRight', 'keyup:ArrowRight'], 'neither repeat nor real release reaches the app twice');
    pressKey(f.document, 'Escape');
    assert.equal(f.modal(), undefined);
    key('keydown', 'Space'); // Owned by the post-dismissal guard, not by the app.
    const scene = new THREE.Scene(), panel = new PanelFrame(), camera = new THREE.PerspectiveCamera();
    for (const elapsed of [125, 150]) close.update(scene, panel, performance.now() + elapsed, camera, nominalEyes(), [], { x: 1, y: 1 });
    key('keydown', 'Space', true); key('keyup', 'Space', false, false); key('keydown', 'Space', true);
    key('keyup', 'Space');
    assert.deepEqual(seen, ['keydown:ArrowRight', 'keyup:ArrowRight'], 'no repeat, synthetic release or real release leaks from the guard');
    key('keydown', 'Space'); key('keyup', 'Space');
    assert.deepEqual(seen.slice(-2), ['keydown:Space', 'keyup:Space'], 'a new gesture after release reaches the app');
  } finally { close.dispose(); }
});

test('the mono close button opens a named confirmation; only a trusted mouse can confirm once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(), { dispose } = f.mount(undefined, 'Sample App');
  const clickX = (fields?: Parameters<typeof pointerEvent>[1]) => f.button.dispatchEvent(pointerEvent('click', fields));
  const click = (target: EventTarget, fields?: Parameters<typeof pointerEvent>[1]) => {
    for (const type of ['pointerdown', 'pointerup', 'click']) f.document.dispatchEvent(pointerEvent(type, { target, ...fields }));
  };
  try {
    clickX(); f.move(); clickX({ hand: true }); clickX({ trusted: false }); clickX({ pointerType: 'touch' });
    assert.equal(f.modal(), undefined);
    t.mock.timers.tick(2000);
    clickX();
    assert.equal(f.modal(), undefined, 'not clickable while fading');
    f.move(); clickX();
    assert.equal(f.closes(), 0, '× is not a close request');
    assert.equal(f.modal()?.attrs.get('aria-label'), 'Do you really want to close Sample App?');
    assert.equal(f.document.activeElement, f.control('Cancel'));
    const [panel] = f.modal()!.childNodes as { style: Record<string, string> }[];
    assert.equal(f.modal()?.style.fontFamily, glassTheme.typography.family);
    assert.match(panel.style.backdropFilter, /^blur\(/);
    assert.equal(f.control('Confirm').style.background, accentTheme.colors.cap);
    assert.equal(f.control('Cancel').style.background, accentTheme.colors.capDark);
    t.mock.timers.tick(4000);
    assert.equal(f.button.style.opacity, '1', '× stays visible while waiting');
    const reachesApp = t.mock.fn();
    for (const type of ['pointerdown', 'click', 'keydown', 'wheel']) f.document.addEventListener(type, reachesApp);
    const confirm = f.control('Confirm');
    click(confirm, { hand: true }); click(confirm, { trusted: false }); click(confirm, { pointerType: 'pen' });
    f.document.dispatchEvent(new Event('wheel', { cancelable: true }));
    assert.equal(pressKey(f.document, 'Tab'), false);
    assert.equal(f.document.activeElement, confirm);
    pressKey(f.document, 'Enter');
    assert.equal(f.closes(), 0, 'focus and keyboard cannot confirm');
    assert.equal(reachesApp.mock.callCount(), 0);
    click(confirm); click(confirm); clickX();
    assert.equal(f.modal(), undefined);
    assert.equal(f.closes(), 1);
  } finally { dispose(); }
});

function poking(tip: THREE.Vector3): SceneHand {
  const p = tip.toArray(), points = Array.from({ length: 21 }, () => tip.clone());
  const hand: Hand = { id: 8, handedness: 'right', keypoints: points.map(point => point.toArray()), rawKeypoints: [],
    pinching: false, grabbing: false, pinchStrength: 0, coasting: false, tip: p, pinchPoint: p, lastSeen: 0 };
  return { hand, points, tip, pinchPoint: tip, palm: { position: tip, quaternion: new THREE.Quaternion() } };
}

test('a stationary hand cannot press Confirm while the close sheet arrives or after it settles', () => {
  const f = fixture(), previous = globalThis.document;
  Object.assign(globalThis, { document: f.document });
  const panel = new PanelFrame(), camera = new THREE.PerspectiveCamera(), eyes = nominalEyes(), visible = { x: 1, y: 1 };
  const proofDisplay = { ...display, widthM: .55, heightM: .336 };
  const choices: string[] = [], reference = new SceneCloseConfirmation('Close?', proofDisplay, () => {});
  const confirmation = new SceneCloseConfirmation('Close?', proofDisplay, choice => choices.push(choice));
  try {
    reference.update(panel, camera, true, eyes, [], 0, true, visible);
    const point = (z: number) => reference.buttons.confirm.localToWorld(new THREE.Vector3(0, 0, z));
    // The original repro closes at 272 ms when this exact panel-space tip stays still.
    const stationary = poking(new THREE.Vector3(.051585, -.0213014, .0451));
    for (let time = 0; time <= 1000; time += 16) confirmation.update(panel, camera, true, eyes, [stationary], time, false, visible);
    assert.equal(confirmation.dialog.reveal, 1);
    assert.deepEqual(choices, [], 'sheet motion and a fingertip already in the press zone cannot confirm');
    confirmation.update(panel, camera, true, eyes, [poking(point(.027))], 1024, false, visible);
    confirmation.update(panel, camera, true, eyes, [poking(point(.013))], 1040, false, visible);
    assert.deepEqual(choices, ['confirm'], 'after retreat, a fresh poke confirms');
  } finally { confirmation.dispose(); reference.dispose(); Object.assign(globalThis, { document: previous }); }
});

test('Cancel, Escape, and a native backdrop click dismiss without closing; titles fall back gracefully', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(), control = f.mount(), { dispose } = control;
  const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene(), panel = new PanelFrame();
  const settle = () => {
    for (const ms of [125, 150]) control.update(scene, panel, performance.now() + ms, camera, nominalEyes(), [], { x: 1, y: 1 });
  };
  const open = () => { f.move(); f.button.dispatchEvent(pointerEvent('click')); };
  const click = (target: EventTarget, fields?: Parameters<typeof pointerEvent>[1]) => {
    for (const type of ['pointerdown', 'pointerup', 'click']) f.document.dispatchEvent(pointerEvent(type, { target, ...fields }));
  };
  try {
    f.button.focus(); open();
    assert.equal(f.modal()?.attrs.get('aria-label'), 'Do you really want to close this app?');
    click(f.control('Cancel'));
    assert.equal(f.modal(), undefined);
    assert.equal(f.document.activeElement, f.button, 'focus returns to the previous control');
    settle();
    f.document.title = '  Sample Viewer  '; open();
    assert.equal(f.modal()?.attrs.get('aria-label'), 'Do you really want to close Sample Viewer?');
    pressKey(f.document, 'Escape', false);
    assert.ok(f.modal(), 'synthetic Escape cannot dismiss');
    pressKey(f.document, 'Escape');
    assert.equal(f.modal(), undefined);
    settle();
    open(); click(f.modal()!, { hand: true });
    assert.ok(f.modal(), 'a hand does not dismiss the backdrop');
    const behind = t.mock.fn();
    for (const type of ['pointerdown', 'pointerup', 'click']) f.document.addEventListener(type, behind);
    click(f.modal()!);
    assert.equal(f.modal(), undefined);
    click(f.button);
    assert.equal(behind.mock.callCount(), 0, 'backdrop and compatibility clicks never reach the app');
    settle();
    t.mock.timers.tick(2000);
    assert.equal(f.button.style.opacity, '0', 'idle fades again after dismissal');
    assert.equal(f.closes(), 0);
  } finally { dispose(); }
});

test('hand pointer hit-testing passes through the close button to the app', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(), { dispose } = f.mount();
  const g = globalThis as Record<string, unknown>, previous = g.document;
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 450 }) });
  const seen: string[] = [], dispatchedToButton = t.mock.method(f.button, 'dispatchEvent');
  for (const type of ['pointermove', 'pointerdown', 'pointerup', 'click']) canvas.addEventListener(type, () => seen.push(type));
  g.document = { elementFromPoint: () => f.button, elementsFromPoint: () => [f.button, canvas] };
  try {
    f.move();
    const hand = { id: 1, pinching: true, keypoints: Array.from({ length: KP.PINKY_TIP + 1 }, () => [0, 0, 0]) } as Hand;
    const emulation = new PointerEmulation({ element: canvas, mouseEvents: false, createEvent: type => new Event(type) });
    emulation.update([hand], [0, 0, .5], display);
    hand.pinching = false;
    emulation.update([hand], [0, 0, .5], display);
    assert.deepEqual(seen, ['pointermove', 'pointerdown', 'pointermove', 'pointerup', 'click']);
    assert.equal(dispatchedToButton.mock.callCount(), 0);
    assert.equal(f.button.style.color, 'rgba(255,255,255,0.55)');
    assert.equal(f.closes(), 0);
  } finally {
    dispose();
    if (previous === undefined) delete g.document; else g.document = previous;
  }
});

test('native hover composites the app cursor above × without changing the host cursor or suppressing scene updates', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const g = globalThis as Record<string, unknown>, original = { document: g.document, __APP_HOST__: g.__APP_HOST__, WebSocket: g.WebSocket };
  const nativeStyles: string[] = [];
  Object.assign(g, { document: f.document, __APP_HOST__: { ...f.host, setCursorStyle: (style: string) => nativeStyles.push(style) }, WebSocket: FakeSocket });
  const renderer = {
    domElement: { style: {}, ownerDocument: f.document, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let runtime: Runtime | undefined;
  try {
    runtime = new Runtime(renderer, { closeButton: true, cursor: 'ring', pointer: false, rendering: { passes: false } });
    assert.deepEqual(nativeStyles, ['ring']);
    assert.equal(renderer.domElement.style.cursor, 'none');
    f.move();
    f.button.dispatchEvent(pointerEvent('pointerenter', { trusted: false }));
    assert.equal(f.overlay(), undefined, 'synthetic input does not mount a cursor');
    const scene = new THREE.Scene(); scene.add(runtime.cursorObject);
    runtime.cursorObject.visible = true;
    const updateSceneCursor = t.mock.method(runtime.cursorObject, 'update');
    f.button.dispatchEvent(pointerEvent('pointerenter'));
    assert.equal(runtime.cursorObject.visible, true, 'enter does not suppress the scene cursor');
    const layer = f.overlay()!;
    assert.ok(layer);
    assert.deepEqual([...f.children], [f.button, layer], 'the cursor canvas paints after the close button');
    assert.equal(layer.style.zIndex, f.button.style.zIndex);
    assert.equal(layer.style['pointer-events'], 'none');
    assert.equal(layer.style.display, 'block');
    assert.equal(f.button.style.cursor, 'none');
    assert.deepEqual(nativeStyles, ['ring'], 'enter did not change the host cursor');
    assert.equal(runtime.effectiveCursorStyle, 'ring');
    runtime.setCursorStyle('arrow');
    runtime.render(scene, new THREE.PerspectiveCamera());
    assert.equal(updateSceneCursor.mock.callCount(), 1);
    assert.equal(layer.style.display, 'block');
    f.button.dispatchEvent(pointerEvent('pointerleave'));
    assert.equal(layer.style.display, 'none');
    assert.deepEqual(nativeStyles, ['ring', 'arrow'], 'only the explicit app setting changed the native style');
    f.button.dispatchEvent(pointerEvent('pointerenter'));
    t.mock.timers.tick(2000);
    assert.equal(layer.style.display, 'none');
    assert.deepEqual(nativeStyles, ['ring', 'arrow'], 'neither hover nor idle changes the native style');
  } finally {
    runtime?.dispose();
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete g[key]; else g[key] = value;
    }
  }
  assert.equal(f.mounted(), false);
  assert.equal(f.overlay(), undefined);
});

test('the overlay arrow tips and ring centre map exactly to native pointer coordinates', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  let appearance: CloseCursorAppearance = { style: 'arrow', scale: 2 };
  const { dispose, updateCursor } = f.mount(() => appearance);
  try {
    f.move();
    const x = 777.25, y = 31.5;
    f.button.dispatchEvent(pointerEvent('pointerenter', { clientX: x, clientY: y }));
    const layer = f.overlay()!;
    const number = (key: string) => parseFloat(layer.style[key]);
    for (const [style, tip] of [['arrow', ARROW_TIP], ['pointer', POINTER_TIP], ['ring-dot', [128, 128]]] as const) {
      appearance = { style, scale: 2 };
      updateCursor();
      assert.ok(Math.abs(number('left') + number('width') * tip[0] / ARROW_TEXTURE_SIZE - x) < 1e-8, style);
      assert.ok(Math.abs(number('top') + number('height') * tip[1] / ARROW_TEXTURE_SIZE - y) < 1e-8, style);
    }
    appearance = { style: 'system', scale: 1 };
    updateCursor();
    assert.equal(layer.style.display, 'none', 'the already selected system cursor needs no overlay');
    assert.equal(f.button.style.cursor, 'default');
  } finally { dispose(); }
});

for (const spansPanel of [true, false]) {
  test(`foreground Kit confirmation and scoped input (${spansPanel ? 'woven panel' : 'SBS halves'})`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture(), g = globalThis as Record<string, unknown>;
    const original = { document: g.document, __APP_HOST__: g.__APP_HOST__, WebSocket: g.WebSocket };
    const eye = f.host.eye;
    let closes = 0, clock = performance.now();
    t.mock.method(performance, 'now', () => clock);
    const nativeStyles: string[] = [];
    Object.assign(g, { document: f.document, __APP_HOST__: { ...f.host, stereo: true, display: { ...display, pointerSpansPanel: spansPanel },
      requestClose: () => { closes++; }, setCursorStyle: (style: string) => nativeStyles.push(style) }, WebSocket: FakeSocket });
    const canvas = Object.assign(new EventTarget(), { style: {}, ownerDocument: f.document,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 2 * eye.width, height: eye.height }) });
    const frames: { x: number; cursor: number; glyph?: THREE.Vector3; modal?: THREE.Vector3; kit?: boolean; custom?: boolean; hidden?: boolean; world?: boolean }[] = [];
    let x = 0, runtime: Runtime | undefined;
    let kit: Label | undefined, custom: THREE.Group | undefined, hidden: Label | undefined;
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    const renderer = {
      domElement: canvas, xr: { isPresenting: false, enabled: false, getSession: () => null },
      setPixelRatio() {}, setSize() {}, setScissorTest() {}, setScissor() {}, setViewport(value: number) { x = value; },
      render(scene: THREE.Scene, camera: THREE.Camera) {
        scene.updateMatrixWorld(true);
        const stroke = scene.getObjectByName('app-debug-close-stereo')?.children[0];
        const dialog = scene.getObjectByName('app-debug-close-confirmation-dialog') as Dialog | undefined;
        frames.push({ x, cursor: runtime!.cursorObject.getWorldPosition(new THREE.Vector3()).project(camera).x,
          glyph: stroke?.localToWorld(new THREE.Vector3(10 / 24, 10 / 24, 0)).project(camera),
          modal: dialog?.closeButton.parent?.localToWorld(new THREE.Vector3(0, 0, .006)).project(camera),
          kit: kit?.visible, custom: custom?.visible, hidden: hidden?.visible, world: surface.visible });
      },
    } as unknown as THREE.WebGLRenderer;
    try {
      runtime = new Runtime(renderer, { closeButton: true, cursor: 'arrow', pointer: false, rendering: { passes: false },
        mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 } });
      runtime.currentEyes = { left: [-.0315, 0, .6], right: [.0315, 0, .6] };
      runtime.bindMouse();
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
      kit = new Label('App Kit panel'); hidden = new Label('Already hidden'); hidden.visible = false;
      custom = new THREE.Group(); runtime.registerUiLayer(custom);
      surface.position.z = .04; surface.userData.cursorSurface = true;
      scene.add(runtime.cursorObject, surface, kit, hidden, custom);
      assert.equal(f.button.style.display, 'none', 'no mono button lands in one eye');
      const coords = { target: canvas, clientX: 2 * eye.width - (spansPanel ? 60 : 30), clientY: 30 };
      const docEvent = (type: string, fields: Parameters<typeof pointerEvent>[1] = {}) =>
        f.document.dispatchEvent(pointerEvent(type, { ...coords, ...fields }));
      canvas.dispatchEvent(pointerEvent('pointermove', coords));
      runtime.render(scene, camera);
      const ordinary = frames.splice(0);
      assert.notEqual(ordinary[0].cursor, ordinary[1].cursor, 'raised scene surface gives the cursor its usual disparity');
      assert.ok(ordinary.every(frame => !frame.glyph));
      docEvent('pointermove', { hand: true });
      runtime.render(scene, camera);
      assert.ok(frames.splice(0).every(frame => !frame.glyph), 'a hand does not reveal the close glyph');
      docEvent('pointermove');
      runtime.render(scene, camera);
      assert.deepEqual(frames.map(frame => frame.x), [0, eye.width]);
      assert.deepEqual(frames.map(frame => frame.cursor), ordinary.map(frame => frame.cursor), 'no 2D cursor or change in disparity');
      const [left, right] = frames.map(frame => frame.glyph!);
      assert.ok(left && right && left.distanceTo(right) < 1e-10, 'both eyes project the glyph to the same eye-local position');
      for (const point of [left, right]) {
        const top = (1 - point.y) * eye.height / 2, rightInset = (1 - point.x) * eye.width / 2;
        assert.ok(Math.abs(top - rightInset) < 1e-8, 'equal painted insets within each eye');
      }
      assert.equal(f.overlay(), undefined, 'there is no DOM cursor canvas in stereo');
      for (const type of ['pointerdown', 'pointerup', 'click']) docEvent(type, { hand: true });
      assert.equal(closes, 0);
      for (const type of ['pointerdown', 'pointerup', 'click']) docEvent(type, { clientX: 0 });
      assert.equal(closes, 0, 'outside the target no close is issued');
      const hitX = spansPanel ? coords.clientX : eye.width - 30; // SBS also accepts the left eye’s copy.
      const appPointer = t.mock.fn();
      for (const type of ['pointerdown', 'pointerup', 'click']) f.document.addEventListener(type, appPointer);
      for (const type of ['pointerdown', 'pointerup', 'click']) docEvent(type, { clientX: hitX });
      assert.equal(appPointer.mock.callCount(), 0, '× owns the complete click');
      assert.equal(closes, 0, '× opens confirmation in stereo too');
      assert.ok(f.modal());
      assert.equal(f.modal()?.style.opacity, '0', 'the DOM dialog never paints over one eye');
      assert.equal(f.document.activeElement, f.control('Cancel'));
      const ray = new THREE.Ray(new THREE.Vector3(0, 0, .6), new THREE.Vector3(0, 0, -1));
      const target = runtime.interaction.add(new PokeTarget(surface, { inside: (x, y) => Math.abs(x) < .15 && Math.abs(y) < .15, top: 0, travel: .01 }));
      const appSelect = t.mock.fn(); target.on(event => { if (event.type === 'start') appSelect(); });
      assert.equal(runtime.interaction.pointerDown(ray), false, 'scene targets behind the modal cannot take input');
      const foreground = () => (runtime as unknown as { debugCloseButton: { foreground: SceneCloseConfirmation } }).debugCloseButton.foreground;
      frames.length = 0;
      t.mock.timers.tick(4000);
      const animate = () => { for (let i = 0; i < 4; i++) { clock += 100; runtime!.render(scene, camera); } };
      animate();
      const [a, b] = frames.filter(frame => frame.modal).slice(-2);
      assert.ok(a.modal && b.modal && Math.abs(a.modal.x - b.modal.x) > .001, 'the real glass has nonzero disparity');
      assert.ok(a.glyph && b.glyph && a.glyph.distanceTo(b.glyph) < 1e-9, 'the × is still screen-plane');
      assert.ok(frames.every(frame => frame.world && !frame.kit && !frame.custom && !frame.hidden), 'only app UI is hidden in both eye passes');
      const { dialog, buttons } = foreground();
      assert.ok(dialog instanceof Dialog && buttons.cancel instanceof Button && buttons.confirm instanceof Button);
      assert.ok(dialog.closeButton.parent!.children.some(node => node instanceof GlassEdge));
      const [pane] = dialog.closeButton.parent!.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[];
      assert.ok(pane.material.userData.eyeFrostTransmission > .9);
      assert.equal(pane.material.color.getHexString(), 'e4f5ff');
      const actionPoint = (choice: 'confirm' | 'cancel') => foreground().buttons[choice].localToWorld(new THREE.Vector3(0, 0, .017));
      const click = (p: THREE.Vector3) => {
        const ex = spansPanel ? 0 : -.0315, k = .6 / (.6 - p.z);
        const gx = ex + (p.x - ex) * k, gy = p.y * k;
        return { clientX: (gx / display.widthM + .5) * eye.width * (spansPanel ? 2 : 1), clientY: (.5 - gy / display.heightM) * eye.height };
      };
      const misses = t.mock.fn(); f.document.addEventListener('pointermove', misses);
      docEvent('pointermove', click(actionPoint('cancel')));
      runtime.render(scene, camera);
      assert.ok(buttons.cancel.mouseOver, `the scene cursor ray hovers the actual Kit button (${foreground().interaction.pointer?.target?.object.name ?? '(pane or none)'})`);
      assert.equal(misses.mock.callCount(), 0, 'app does not receive modal pointer movement');
      assert.ok(runtime.cursorObject.position.z > 0, 'the cursor is on the raised panel/button');
      const cancel = actionPoint('cancel');
      docEvent('pointerdown', spansPanel ? { clientX: 1, clientY: 1 } : click(cancel));
      if (spansPanel) {
        const size = buttons.cancel.getWorldScale(new THREE.Vector3());
        const modal = foreground();
        const h = (z: number) => poking(cancel.clone().add(new THREE.Vector3(0, 0, z * size.z)));
        for (const z of [.010, .016, -.004]) modal.update(runtime.view.panel, camera, true, runtime.currentEyes, [h(z)], clock, false, { x: 1, y: 1 });
        assert.equal(buttons.cancel.clicks, 1, 'direct hand poke takes the real Cancel button');
        const handHeld = modal.releaseBarrier();
        assert.equal(handHeld([h(-.004)]), true, 'the dismissing fingertip still owns its press after the dialog is retired');
        assert.equal(handHeld([h(.030)]), false, 'lifting the fingertip rearms app input');
        await Promise.resolve();
      } else {
        for (const type of ['pointerup', 'click']) docEvent(type, click(cancel));
      }
      assert.ok(f.modal(), 'Cancel starts the Kit closing animation without revealing the app UI');
      assert.equal(foreground().dialog.isOpen, false);
      assert.equal(runtime.interaction.pointerDown(ray), false, 'the app is blocked during the exit animation');
      animate();
      assert.equal(f.modal(), undefined, 'Cancel dismisses in either input route after the animation');
      if (spansPanel) {
        clock += 150; runtime.render(scene, camera); clock += 30; runtime.render(scene, camera);
        assert.equal(runtime.interaction.pointerDown(ray), false, 'the app remains blocked while an owned pointer is still held');
        for (const type of ['pointerup', 'click']) docEvent(type, { clientX: 1, clientY: 1 });
      }
      // A late second click/press from the same gesture cannot reach the app.
      docEvent('click', click(cancel));
      assert.equal(runtime.interaction.pointerDown(ray), false, 'the app is still guarded after Cancel');
      assert.equal(appPointer.mock.callCount(), 0);
      assert.equal(appSelect.mock.callCount(), 0);
      clock += 150; runtime.render(scene, camera); clock += 30; runtime.render(scene, camera);
      assert.equal(closes, 0);
      frames.length = 0; runtime.render(scene, camera);
      assert.ok(frames.every(frame => frame.kit && frame.custom && !frame.hidden), 'Cancel restores the same visible panels without showing a hidden one');
      assert.equal(runtime.interaction.pointerDown(ray), true, 'dismissing the modal restores scene interaction');
      runtime.interaction.remove(target);
      for (const type of ['pointerdown', 'pointerup', 'click']) docEvent(type, { clientX: hitX });
      animate();
      if (spansPanel) {
        const point = actionPoint('confirm');
        const origin = new THREE.Vector3(0, 0, .6);
        const aim = new THREE.Ray(origin, point.clone().sub(origin).normalize());
        const ix = foreground().interaction;
        assert.ok(ix.rayDown(-4, aim, {}, 'hand-ray'));
        ix.rayDown(-5, aim, {}, 'hand-ray');
        await Promise.resolve();
      } else {
        for (const type of ['pointerdown', 'pointerup', 'click']) docEvent(type, click(actionPoint('confirm')));
      }
      assert.equal(closes, 1);
      frames.length = 0; runtime.render(scene, camera);
      assert.ok(frames.every(frame => !frame.kit && !frame.custom), 'Confirm never shows app UI while the host is closing');
      assert.deepEqual(nativeStyles, ['arrow'], 'hover and click did not change the app cursor style');
      runtime.dispose(); runtime = undefined;
      assert.equal(scene.getObjectByName('app-debug-close-stereo'), undefined);
      assert.equal(scene.getObjectByName('app-debug-close-confirmation-stereo'), undefined);
      surface.geometry.dispose(); surface.material.dispose();
    } finally {
      runtime?.dispose(); kit?.dispose(); hidden?.dispose();
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete g[key]; else g[key] = value;
      }
    }
  });
}

test('host modal suspends complete Kit composites, including sibling hand icons, raw text and page dots', () => {
  const f = fixture(), g = globalThis as Record<string, unknown>, old = g.document;
  g.document = f.document;
  const world = new THREE.Scene(), visibleWorld = new THREE.Mesh(); world.add(visibleWorld);
  const order = <T extends THREE.Object3D>(node: T, z: number) => { node.renderOrder = z; return node; };
  const boards = [.12, .24, .18, .32].map(width => new Board({ width, height: .08 }));
  const labels = ['Pinch and grab', 'Step indicator', 'Info', 'Drug'].map(text => new Label(text));
  const hint = order(new THREE.Group(), 40), icon = order(new THREE.Group(), 40);
  const animatedHand = new THREE.Mesh(); animatedHand.rotation.y = .3; icon.add(animatedHand);
  hint.add(order(boards[0], 40), order(labels[0], 40), icon);
  const bar = order(new THREE.Group(), 50), dot = new THREE.Mesh();
  bar.add(order(boards[1], 50), order(labels[1], 50), dot);
  const card = new THREE.Group(), pane = order(new THREE.Group(), 60), copy = order(new THREE.Group(), 61);
  const textTexture = new THREE.Mesh(); copy.add(textTexture); pane.add(order(boards[2], 60));
  card.add(pane, order(labels[2], 61), copy);
  const hidden = new THREE.Mesh(); hidden.visible = false; card.add(order(hidden, 61));
  const caption = new THREE.Group(), subtitle = new THREE.Mesh(new THREE.BoxGeometry(.054, .017, .0015),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  caption.add(subtitle, labels[3]);
  const graph = new THREE.Group(), map = new THREE.CanvasTexture(f.document.createElement('canvas'));
  const axes = new THREE.Mesh(new THREE.PlaneGeometry(.32, .08), new THREE.MeshBasicMaterial({ map }));
  const trace = new THREE.Mesh(new THREE.PlaneGeometry(.17, .05), new THREE.MeshBasicMaterial({ map }));
  graph.add(boards[3], order(axes, 4), order(trace, 5));
  world.add(hint, bar, card, caption, graph);
  const visible = (object: THREE.Object3D): boolean => object.visible && (!object.parent || visible(object.parent));
  try {
    const restore = suspendAppUi([], null);
    try {
      for (const piece of [hint, animatedHand, bar, dot, card, textTexture, caption, subtitle, graph, axes, trace]) {
        assert.equal(visible(piece), false);
      }
      assert.equal(visible(visibleWorld), true, 'the containing scene and ordinary 3D meshes are never hidden');
    } finally { restore(); }
    for (const piece of [animatedHand, dot, textTexture, subtitle, axes, trace]) assert.equal(visible(piece), true);
    assert.equal(visible(hidden), false);
    assert.equal(animatedHand.rotation.y, .3, 'the same rig and pose are retained');
  } finally {
    for (const node of [...boards, ...labels]) node.dispose();
    for (const piece of [subtitle, axes, trace]) { piece.geometry.dispose(); piece.material.dispose(); }
    map.dispose();
    if (old === undefined) delete g.document; else g.document = old;
  }
});

test('debug close disposal removes the overlay, the idle timer and all listeners', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const removeMove = t.mock.method(f.document, 'removeEventListener'), removeButtonListeners = t.mock.method(f.button, 'removeEventListener');
  const attributes = t.mock.method(f.button, 'setAttribute');
  const { dispose } = f.mount();
  f.move();
  dispose();
  const writes = attributes.mock.callCount();
  assert.equal(f.mounted(), false);
  assert.equal(removeMove.mock.calls[0].arguments[0], 'pointermove');
  assert.deepEqual(removeButtonListeners.mock.calls.map(call => call.arguments[0]), ['pointerenter', 'pointerleave', 'click']);
  f.move();
  t.mock.timers.tick(5000);
  assert.equal(attributes.mock.callCount(), writes, 'neither mouse movement nor the old timer can update the button');
  assert.equal(f.closes(), 0);
});

test('debug close keeps its fullscreen, setting, icon and launcher guards; a launcher still mounts a 3D poke target', async t => {
  const f = fixture();
  const launcher = 'https://app.local/launcher/';
  const href = appLaunchUrl(page, { returnUrl: launcher, projection: 'orthographic' });
  const disabled = { option: true, href: `${page}?app-close-button=0` };
  assert.equal(mountDebugCloseButton(f.host, disabled, f.document), null);
  assert.equal(mountDebugCloseButton({ ...f.host, fullscreen: false }, { option: true, href: page }, f.document), null);
  assert.equal(mountDebugCloseButton(null, { option: true, href: page }, f.document), null);
  assert.equal(mountDebugCloseButton(f.host, { option: true, icon: true, href: page }, f.document), null);
  assert.equal(mountDebugCloseButton(f.host, { option: true, href }, f.document), null);
  assert.equal(f.mounted(), false);

  const globals = globalThis as Record<string, unknown>;
  const previous = { document: globals.document, location: globals.location, requestAnimationFrame: globals.requestAnimationFrame };
  const assign = t.mock.fn<(href: string) => void>();
  const cover = { style: {} };
  Object.assign(globals, { document: { createElement: () => cover, documentElement: { append() {} } },
    location: { assign }, requestAnimationFrame: (fn: () => void) => fn() });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const add = t.mock.fn((target: PokeTarget) => target), remove = t.mock.fn();
    const control = await loadReturnOverlay({ add, remove } as never, href);
    assert.ok(control);
    assert.ok(add.mock.calls[0].arguments[0] instanceof PokeTarget);
    const scene = new THREE.Scene();
    control.attach(scene, { toWorld: new THREE.Matrix4() } as PanelFrame, { widthM: 1, heightM: .6 } as DisplayInfo, 'orthographic');
    assert.equal(scene.children.length, 1);
    control.leave(); control.leave();
    t.mock.timers.tick(160);
    assert.equal(assign.mock.callCount(), 1);
    const target = new URL(assign.mock.calls[0].arguments[0]);
    assert.equal(target.pathname, '/launcher/');
    assert.equal(target.searchParams.get('app-resume'), '1');
    assert.equal(target.searchParams.get('app-camera'), 'orthographic');
    assert.equal(f.closes(), 0);
    control.dispose();
    assert.equal(scene.children.length, 0);
    assert.equal(remove.mock.callCount(), 1);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globals[key]; else globals[key] = value;
    }
  }
});
