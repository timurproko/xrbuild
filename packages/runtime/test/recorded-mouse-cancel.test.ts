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
