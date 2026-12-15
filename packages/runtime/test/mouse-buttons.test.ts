import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createApp, mouseButtonsOf, type MouseButtonEvent } from '../src/index.ts';
import { MouseButtonTracker, suppressContextMenu } from '../src/mouse-buttons.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { VolumeTarget } from '../src/interaction/core/targets.ts';

test('button masks become named presses and releases, chords included', () => {
  assert.deepEqual(mouseButtonsOf(1 | 2 | 4), ['left', 'middle', 'right']);
  const tracker = new MouseButtonTracker();
  assert.deepEqual(tracker.update(2), [{ type: 'down', button: 'right' }]);
  // The left button pressed while right is held arrives as a chord: one press, right stays held.
  assert.deepEqual(tracker.update(3), [{ type: 'down', button: 'left' }]);
  assert.deepEqual(tracker.held, ['left', 'right']);
  assert.deepEqual(tracker.update(1), [{ type: 'up', button: 'right' }]);
  assert.deepEqual(tracker.update(4), [{ type: 'up', button: 'left' }, { type: 'down', button: 'middle' }]);
  assert.deepEqual(tracker.update(4), []);
  assert.deepEqual(tracker.update(0), [{ type: 'up', button: 'middle' }]);
});

test('the context menu is prevented on the app document until disposed', () => {
  const listeners = new Map<string, (event: Event) => void>();
  const doc = { addEventListener: (type: string, fn: (event: Event) => void) => listeners.set(type, fn), removeEventListener: (type: string) => listeners.delete(type) };
  const restore = suppressContextMenu(doc as unknown as EventTarget);
  let prevented = false;
  listeners.get('contextmenu')!({ preventDefault: () => { prevented = true; } } as Event);
  assert.equal(prevented, true);
  restore();
  assert.equal(listeners.has('contextmenu'), false);
  assert.doesNotThrow(() => suppressContextMenu(undefined)());
});

function canvas() {
  const listeners = new Map<string, ((e: any) => void)[]>();
  return {
    style: {} as Record<string, string>,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    addEventListener(type: string, fn: (e: any) => void) { listeners.set(type, [...listeners.get(type) ?? [], fn]); },
    removeEventListener(type: string, fn: (e: any) => void) { listeners.set(type, (listeners.get(type) ?? []).filter(f => f !== fn)); },
    setPointerCapture() {},
    fire(type: string, init: Record<string, number>) { for (const fn of listeners.get(type) ?? []) fn({ type, pointerId: 1, clientX: 50, clientY: 50, ...init }); },
  };
}

test('interaction targets answer the left button only; a right or middle press never takes or releases them', () => {
  const ix = new Interactor(), target = ix.add(new VolumeTarget(new THREE.Object3D(), { radius: .5 })), events: string[] = [];
  target.on(e => events.push(`${e.type}${e.reason ? ':' + e.reason : ''}`));
  const c = canvas();
  ix.bindMouse(c as unknown as HTMLElement, () => new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1)));
  c.fire('pointerdown', { button: 2, buttons: 2 }); c.fire('pointerup', { button: 2, buttons: 0 });
  c.fire('pointerdown', { button: 1, buttons: 4 }); c.fire('pointerup', { button: 1, buttons: 0 });
  assert.deepEqual(events.filter(e => e.startsWith('start') || e.startsWith('end')), []);
  // Left takes; a right press and release meanwhile (chord moves) keep the hold; the left release ends it.
  c.fire('pointerdown', { button: 0, buttons: 1 });
  c.fire('pointermove', { button: 2, buttons: 3 }); c.fire('pointermove', { button: 2, buttons: 1 });
  assert.ok(events.some(e => e.startsWith('start')) && !events.some(e => e.startsWith('end')), `${events}`);
  c.fire('pointerup', { button: 0, buttons: 0 });
  assert.ok(events.includes('end:release'), `${events}`);
  // Left released while right stays held arrives as a move: the target is released then.
  events.length = 0;
  c.fire('pointerdown', { button: 0, buttons: 1 }); c.fire('pointermove', { button: 2, buttons: 3 }); c.fire('pointermove', { button: 0, buttons: 2 });
  assert.ok(events.includes('end:release'), `${events}`);
});

test('apps hear each mouse button by name through runtime.onMouseButton, and the context menu stays closed', () => {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  const original = { width: g.innerWidth, height: g.innerHeight };
  const listeners = new Map<string, (event: PointerEvent) => void>(), documentListeners = new Map<string, (event: Event) => void>();
  const element = {
    style: {},
    ownerDocument: { addEventListener: (type: string, fn: (event: Event) => void) => documentListeners.set(type, fn), removeEventListener: (type: string) => documentListeners.delete(type) },
    addEventListener: (type: string, listener: (event: PointerEvent) => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 800 }),
    setPointerCapture() {},
  };
  const renderer = {
    domElement: element,
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  Object.assign(g, { innerWidth: 1600, innerHeight: 800 });
  try {
    const app = createApp(renderer, { runtime: { pointer: false }, autoStart: false });
    app.runtime.render(app.scene, app.camera);
    const heard: Array<Pick<MouseButtonEvent, 'type' | 'button' | 'buttons' | 'u' | 'v'>> = [];
    const off = app.runtime.onMouseButton(({ type, button, buttons, u, v }) => heard.push({ type, button, buttons: [...buttons], u, v }));
    const fire = (type: string, button: number, buttons: number) => listeners.get(type)?.({ type, pointerId: 1, clientX: 400, clientY: 600, button, buttons } as PointerEvent);
    fire('pointerdown', 2, 2); fire('pointermove', 0, 3); fire('pointerup', 2, 1); fire('pointerup', 0, 0);
    fire('pointerdown', 1, 4); fire('pointercancel', 1, 0);
    assert.deepEqual(heard, [
      { type: 'down', button: 'right', buttons: ['right'], u: 0.25, v: 0.75 },
      { type: 'down', button: 'left', buttons: ['left', 'right'], u: 0.25, v: 0.75 },
      { type: 'up', button: 'right', buttons: ['left'], u: 0.25, v: 0.75 },
      { type: 'up', button: 'left', buttons: [], u: 0.25, v: 0.75 },
      { type: 'down', button: 'middle', buttons: ['middle'], u: 0.25, v: 0.75 },
      { type: 'up', button: 'middle', buttons: [], u: 0.25, v: 0.75 },
    ]);
    let prevented = false;
    documentListeners.get('contextmenu')!({ preventDefault: () => { prevented = true; } } as Event);
    assert.equal(prevented, true);
    off();
    fire('pointerdown', 2, 2);
    assert.equal(heard.length, 6, 'unsubscribed');
    app.dispose();
    assert.equal(documentListeners.has('contextmenu'), false, 'disposal restores the context menu');
  } finally {
    if (original.width === undefined) delete g.innerWidth; else g.innerWidth = original.width;
    if (original.height === undefined) delete g.innerHeight; else g.innerHeight = original.height;
  }
});

test('a left press arriving as a chord move presses and releases interaction targets (right held first)', () => {
  const ix = new Interactor(), target = ix.add(new VolumeTarget(new THREE.Object3D(), { radius: .5 })), events: string[] = [];
  target.on(e => events.push(`${e.type}${e.reason ? ':' + e.reason : ''}`));
  const c = canvas();
  ix.bindMouse(c as unknown as HTMLElement, () => new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1)));
  c.fire('pointerdown', { button: 2, buttons: 2 });
  c.fire('pointermove', { button: 0, buttons: 3 });
  assert.ok(events.some(e => e.startsWith('start')), `chorded left press takes the target: ${events}`);
  c.fire('pointermove', { button: 0, buttons: 2 });
  assert.ok(events.includes('end:release'), `chorded left release ends it: ${events}`);
  c.fire('pointerup', { button: 2, buttons: 0 });
  assert.equal(events.filter(e => e.startsWith('start')).length, 1);
});

function appFixture() {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  const original = { width: g.innerWidth, height: g.innerHeight };
  Object.assign(g, { innerWidth: 100, innerHeight: 100 });
  const listeners = new Map<string, ((event: any) => void)[]>(), doc = new EventTarget();
  const element = {
    style: {}, ownerDocument: doc,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    addEventListener(type: string, fn: (e: any) => void) { listeners.set(type, [...listeners.get(type) ?? [], fn]); },
    removeEventListener(type: string, fn: (e: any) => void) { listeners.set(type, (listeners.get(type) ?? []).filter(f => f !== fn)); },
    setPointerCapture() {},
    fire(type: string, init: Record<string, unknown>) { for (const fn of listeners.get(type) ?? []) fn({ type, pointerId: 1, pointerType: 'mouse', clientX: 50, clientY: 50, ...init }); },
  };
  const renderer = {
    domElement: element, xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const app = createApp(renderer, { runtime: { pointer: false }, autoStart: false });
  app.runtime.render(app.scene, app.camera);
  const heard: string[] = [];
  app.runtime.onMouseButton(e => heard.push(`${e.type}:${e.button}`));
  return { element, doc, app, heard, dispose() {
    app.dispose();
    if (original.width === undefined) delete g.innerWidth; else g.innerWidth = original.width;
    if (original.height === undefined) delete g.innerHeight; else g.innerHeight = original.height;
  } };
}
const outsideEvent = (type: string, init: Record<string, unknown>) => Object.assign(new Event(type), { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 50, ...init });

test('a right button released off the canvas is still reported, so no button stays held', () => {
  const f = appFixture();
  try {
    f.element.fire('pointerdown', { button: 2, buttons: 2 });
    f.element.fire('pointerleave', { button: -1, buttons: 2 });
    assert.deepEqual(f.app.runtime.mouseButtonsHeld, ['right']);
    f.doc.dispatchEvent(outsideEvent('pointerup', { button: 2, buttons: 0 }));
    assert.deepEqual(f.app.runtime.mouseButtonsHeld, []);
    assert.deepEqual(f.heard, ['down:right', 'up:right']);
    // A cancel off the canvas releases everything held too; with nothing held the document is ignored.
    f.element.fire('pointerdown', { button: 1, buttons: 4 });
    f.doc.dispatchEvent(outsideEvent('pointercancel', { button: -1, buttons: 4 }));
    f.doc.dispatchEvent(outsideEvent('pointerup', { button: 1, buttons: 0 }));
    assert.deepEqual(f.heard, ['down:right', 'up:right', 'down:middle', 'up:middle']);
  } finally { f.dispose(); }
});

test('touch and pen pointers report no mouse buttons', () => {
  const f = appFixture();
  try {
    for (const pointerType of ['touch', 'pen']) {
      f.element.fire('pointerdown', { pointerType, button: 0, buttons: 1 });
      f.element.fire('pointerup', { pointerType, button: 0, buttons: 0 });
    }
    assert.deepEqual(f.heard, []);
    f.element.fire('pointerdown', { button: 0, buttons: 1 }); f.element.fire('pointerup', { button: 0, buttons: 0 });
    assert.deepEqual(f.heard, ['down:left', 'up:left']);
  } finally { f.dispose(); }
});
