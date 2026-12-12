import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { VolumeTarget } from '../src/interaction/core/targets.ts';

// DOM-free stand-in for the bound canvas: ordinary listeners only, no trusted input.
function canvas() {
  const listeners = new Map<string, ((e: any) => void)[]>();
  return {
    style: {} as Record<string, string>, captured: [] as number[],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    addEventListener(type: string, fn: (e: any) => void) { listeners.set(type, [...listeners.get(type) ?? [], fn]); },
    removeEventListener(type: string, fn: (e: any) => void) { listeners.set(type, (listeners.get(type) ?? []).filter(f => f !== fn)); },
    setPointerCapture(id: number) { this.captured.push(id); },
    fire(type: string) { for (const fn of listeners.get(type) ?? []) fn({ type, pointerId: 1, clientX: 50, clientY: 50 }); },
    /** Delivers an actual Event object (keeps SDK hand provenance, keyed by object identity). */
    dispatchEvent(e: Event) { const at = e as any; at.pointerId ??= 1; for (const fn of listeners.get(e.type) ?? []) fn(at); return true; },
  };
}
const setup = () => {
  const ix = new Interactor(), target = ix.add(new VolumeTarget(new THREE.Object3D(), { radius: .5 })), events: string[] = [], observed: string[] = [];
  target.on(e => events.push(`${e.type}${e.reason ? ':' + e.reason : ''}`));
  const c = canvas();
  ix.bindMouse(c as unknown as HTMLElement, () => new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1)), { observe: type => observed.push(type) });
  return { ix, events, observed, c };
};

test('pointercancel ends a mouse hold as lost, never through the ordinary release activation', () => {
  const { events, observed, c } = setup();
  c.fire('pointerdown'); assert.ok(events.some(e => e.startsWith('start')), 'mouse took the target'); assert.deepEqual(c.captured, [1]);
  c.fire('pointercancel');
  assert.ok(events.some(e => e === 'end:lost'), `cancel ends as lost: ${events}`);
  assert.ok(!events.some(e => e === 'end:release'), 'no release activation');
  assert.deepEqual(observed.slice(-1), ['pointercancel']);
  c.fire('pointerup'); assert.ok(!events.some(e => e === 'end:release'), 'a delayed old up cannot activate');
});

test('after cancellation a fresh down/up gesture activates normally', () => {
  const { events, c } = setup();
  c.fire('pointerdown'); c.fire('pointercancel'); events.length = 0;
  c.fire('pointerdown'); c.fire('pointerup');
  assert.ok(events.some(e => e.startsWith('start')) && events.some(e => e === 'end:release'), `fresh gesture works: ${events}`);
});

test('component pointer: a cancelled press never becomes a click; the next gesture clicks normally', async () => {
  const { ComponentPointer } = await import('../src/component-pointer.ts');
  const pointer = new ComponentPointer(), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial()), seen: string[] = [];
  pointer.add(mesh, { onPointerDown: () => seen.push('down'), onPointerCancel: () => seen.push('cancel'), onClick: () => seen.push('click') });
  const ray = new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1)), event = new Event('pointer');
  pointer.dispatch('pointerdown', ray, event, false); pointer.dispatch('pointercancel', ray, event, false); pointer.dispatch('click', ray, event, false);
  assert.deepEqual(seen, ['down', 'cancel']);
  pointer.dispatch('pointerdown', ray, event, false); pointer.dispatch('pointerup', ray, event, false); pointer.dispatch('click', ray, event, false);
  assert.deepEqual(seen, ['down', 'cancel', 'down', 'click']);
});

test('a mouse-sourced cancel never ends a hand-held capture; the hand still owns its gesture', async () => {
  const { PointerEmulation } = await import('../src/pointer.ts');
  const { KP } = await import('../src/hands.ts');
  const { DEFAULT_DISPLAY } = await import('../src/host.ts');
  const { openHand } = await import('./fixtures.ts');
  const { events, c } = setup();
  const hand = (pinching: boolean) => { const tip: [number, number, number] = [0, 0, 0]; const kp = openHand([0, -0.1, 0]); kp[KP.INDEX_TIP] = tip;
    return { id: 7, handedness: 'right' as const, keypoints: kp, rawKeypoints: kp, pinching, grabbing: false, pinchPoint: tip, coasting: false, lastSeen: 0 } as any; };
  const emulation = new PointerEmulation({ element: c as any, hitTest: () => c as any, mouseEvents: false,
    createEvent: (type, init) => Object.assign(new Event(type), { clientX: 50, clientY: 50, buttons: init.buttons, pointerId: 1 }) });
  emulation.update([hand(false)], [0, 0, .6], DEFAULT_DISPLAY); emulation.update([hand(true)], [0, 0, .6], DEFAULT_DISPLAY);
  assert.ok(events.some(e => e.startsWith('start')), `the hand took the target: ${events}`);
  c.fire('pointercancel'); // a replayed-mouse cleanup cancel (no hand provenance)
  assert.ok(!events.some(e => e.startsWith('end')), `the hand hold survives: ${events}`);
  emulation.update([hand(false)], [0, 0, .6], DEFAULT_DISPLAY);
  assert.ok(events.some(e => e === 'end:release'), `the hand release still activates normally: ${events}`);
});
