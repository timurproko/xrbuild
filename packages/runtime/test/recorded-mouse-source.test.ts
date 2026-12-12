import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecordedMouseState, recordedMouseCheckpoint, recordedMouseMap, recordedMouseModifierBits, recordedMouseModifiers, recordedMouseRefusal, RECORDED_MOUSE_BUTTON_BITS } from '../src/recorded-mouse-source.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
import type { RecordedMouse } from '../src/recorded-input.ts';
// Pure-model evidence only: none of these results show native/CEF delivery or app activation.
const mods = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
const mono = { width: 800, height: 600, scale: 1.5, display: 'mono' as const };
const pointer = (action: RecordedMouse['action'], more: Partial<RecordedMouse> = {}): RecordedMouse => ({ type: 'pointer', action, pointerId: 1, button: ['down','up'].includes(action) ? 0 : -1, buttons: action === 'down' ? 1 : 0, modifiers: mods, x: .5, y: .5, width: 1920, height: 1080, scale: 1, mapping: 'app-surface/1', mode: 'absolute', wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel', captureGeneration: 0, ...more });
const pressed = (effects: ReturnType<RecordedMouseState['apply']>) => effects.filter(e => e.type === 'pointer').map(e => e.type === 'pointer' ? `${e.input.action}:${e.input.buttons}` : '');

test('maps normalized whole-surface coordinates to the current view once, without clamping or eye remap', () => {
  assert.deepEqual(recordedMouseMap({ x: .25, y: .5, mode: 'absolute' }, mono), { cssX: 200, cssY: 300, deviceX: 300, deviceY: 450, inside: true });
  // Different capture viewport does not matter: current size decides.
  assert.deepEqual(recordedMouseMap({ x: .5, y: .5, mode: 'absolute' }, { ...mono, width: 1000, height: 500, scale: 1 }), { cssX: 500, cssY: 250, deviceX: 500, deviceY: 250, inside: true });
  assert.equal(recordedMouseMap({ x: 1/3, y: 0, mode: 'absolute' }, { ...mono, width: 100, scale: 1.25 }).deviceX, 42);
  const outside = recordedMouseMap({ x: -.1, y: 1.2, mode: 'absolute' }, mono);
  assert.deepEqual(outside, { cssX: -80, cssY: 720, deviceX: -120, deviceY: 1080, inside: false });
  assert.equal(recordedMouseMap({ x: 1, y: .5, mode: 'absolute' }, mono).inside, false);
  for (const surface of [null, { ...mono, display: 'stereo' as const }, { ...mono, width: 0 }, { ...mono, scale: NaN }]) assert.throws(() => recordedMouseMap({ x: .5, y: .5, mode: 'absolute' }, surface), /mapping-unavailable/);
  assert.throws(() => recordedMouseMap({ x: 1e300, y: .5, mode: 'absolute' }, mono), /mapping-overflow/);
  assert.throws(() => recordedMouseMap({ x: .5, y: .5, mode: 'relative' as any }, mono), /unsupported-mode/);
});
test('modifier and held-button storage conventions are explicit and lossless', () => {
  assert.deepEqual(recordedMouseModifiers(1 | 4 | 16), { ...mods, shift: true, alt: true, capsLock: true });
  for (let bits = 0; bits <= 31; bits++) assert.equal(recordedMouseModifierBits(recordedMouseModifiers(bits)), bits);
  assert.throws(() => recordedMouseModifiers(32), /invalid-modifiers/);
  assert.throws(() => recordedMouseModifierBits({ ...mods, numLock: true }), /unrepresentable-modifiers/);
  assert.deepEqual(RECORDED_MOUSE_BUTTON_BITS, [1, 4, 2, 8, 16]);
  const all = recordedMouseCheckpoint({ known: true, held: ['button:0','button:1','button:2','button:3','button:4'], modifiers: 2, focus: true, capture: 'cap-1', composition: null });
  assert.deepEqual(all, { known: true, keys: [], buttons: 31, captures: [], modifiers: { ...mods, ctrl: true }, focused: true });
  assert.equal(recordedMouseCheckpoint({ known: true, held: ['button:2'], modifiers: 0, focus: true, capture: null, composition: null }).buttons, 2);
  assert.equal(recordedMouseCheckpoint({ known: false }).known, false);
  assert.equal(recordedMouseCheckpoint({ known: true, held: [], modifiers: 0, focus: null, capture: null, composition: null }).known, false, 'unknown focus stays unknown');
  for (const bad of [{ held: ['KeyA'] }, { held: ['button:5'] }, { composition: 'x' }, { held: [], capture: 'c' }]) assert.throws(() => recordedMouseCheckpoint({ known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null, ...bad }), /checkpoint/);
});
test('whole-clip preflight refuses unrepresentable wheel units, Z, pointers and button snapshots', () => {
  assert.equal(recordedMouseRefusal(pointer('wheel', { wheelX: -3, wheelY: 120 })), null);
  assert.equal(recordedMouseRefusal(pointer('wheel', { wheelY: 1, wheelUnit: 'line' })), 'unsupported-wheel-unit');
  assert.equal(recordedMouseRefusal(pointer('wheel', { wheelY: 1, wheelUnit: 'page' })), 'unsupported-wheel-unit');
  assert.equal(recordedMouseRefusal(pointer('wheel', { wheelZ: 1 })), 'unsupported-wheel-z');
  assert.equal(recordedMouseRefusal(pointer('move', { wheelY: 1 })), 'unsupported-wheel-combination');
  assert.equal(recordedMouseRefusal(pointer('move', { modifiers: { ...mods, numLock: true } })), 'unrepresentable-modifiers');
  assert.equal(recordedMouseRefusal(pointer('move', { pointerId: 2 })), 'unsupported-pointer');
  assert.equal(recordedMouseRefusal(pointer('down', { button: 3, buttons: 1 })), 'unrepresentable-buttons');
  for (let button = 0; button < 5; button++) assert.equal(recordedMouseRefusal(pointer('down', { button, buttons: RECORDED_MOUSE_BUTTON_BITS[button] })), null);
});
test('preflight refuses delivered changed-button moves instead of silently losing chord edges', () => {
  for(const [button,buttons] of [[2,3],[0,2],[4,17],[3,16]])assert.equal(recordedMouseRefusal(pointer('move',{button,buttons})),'unsupported-button-transition');
  assert.equal(recordedMouseRefusal(pointer('move',{button:-1,buttons:3})),null,'ordinary movement while held remains representable');
  assert.equal(recordedMouseRefusal(pointer('down',{button:2,buttons:3})),null,'an explicit normalized down still represents the edge');
  assert.equal(recordedMouseRefusal(pointer('up',{button:0,buttons:2})),null,'an explicit normalized up still represents the edge');
});
test('CapsLock refuses only where the five-button DevTools route would drop it', () => {
  const caps = { ...mods, capsLock: true };
  assert.equal(recordedMouseRefusal(pointer('down', { modifiers: caps })), null, 'left down keeps CapsLock on the CEF route');
  assert.equal(recordedMouseRefusal(pointer('wheel', { modifiers: caps, wheelY: 120 })), null, 'an integral wheel keeps the CEF route');
  assert.equal(recordedMouseRefusal(pointer('down', { modifiers: caps, button: 3, buttons: 8 })), 'unrepresentable-modifiers');
  assert.equal(recordedMouseRefusal(pointer('up', { modifiers: caps, button: 4, buttons: 0 })), 'unrepresentable-modifiers');
  assert.equal(recordedMouseRefusal(pointer('move', { modifiers: caps, buttons: 9 })), 'unrepresentable-modifiers');
  assert.equal(recordedMouseRefusal(pointer('wheel', { modifiers: caps, wheelY: 0.25 })), 'unrepresentable-modifiers');
  assert.equal(recordedMouseRefusal(pointer('wheel', { wheelY: 0.25 })), null, 'without CapsLock the fractional wheel is representable');
});
test('five buttons press and release in order; pause cancels without click and Resume re-arms only after neutral then fresh down', () => {
  const s = new RecordedMouseState(); s.restore({ known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null });
  let buttons = 0;
  for (let button = 0; button < 5; button++) { buttons |= RECORDED_MOUSE_BUTTON_BITS[button]; assert.deepEqual(pressed(s.apply(pointer('down', { button, buttons }))), [`down:${buttons}`]); }
  assert.equal(s.snapshot().buttons, 31); s.capture(1);
  assert.deepEqual(s.neutralize('pause'), [{ type: 'cancel', reason: 'pause' }]);
  assert.equal(s.snapshot().buttons, 0); assert.deepEqual(s.snapshot().captures, []);
  assert.deepEqual(pressed(s.apply(pointer('move', { buttons: 31 }))), ['move:0'], 'held snapshot cannot manufacture a down');
  assert.deepEqual(s.apply(pointer('down', { button: 0, buttons: 31 })), [], 'still physically held: no re-press');
  assert.deepEqual(s.apply(pointer('up', { button: 0, buttons: 30 })), [], 'old up never becomes a click');
  assert.deepEqual(pressed(s.apply(pointer('move', { buttons: 0 }))), ['move:0'], 'neutral snapshot re-arms the rest');
  assert.deepEqual(pressed(s.apply(pointer('down', { button: 2, buttons: 2 }))), ['down:2']);
  assert.deepEqual(pressed(s.apply(pointer('up', { button: 2, buttons: 0 }))), ['up:0']);
});
test('silent reconstruction of a 180-second hold emits nothing and keeps the hold blocked until release', () => {
  const s = new RecordedMouseState();
  s.state({ type: 'state', action: 'checkpoint', state: { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null } }, true);
  assert.deepEqual(s.apply(pointer('down', { modifiers: { ...mods, shift: true } }), true), []);
  for (let t = 0; t < 180; t++) assert.deepEqual(s.apply(pointer('move', { buttons: 1, x: t / 180, modifiers: { ...mods, shift: true } }), true), []);
  assert.deepEqual(s.apply(pointer('wheel', { buttons: 1, wheelY: 50, modifiers: { ...mods, shift: true } }), true), []);
  assert.equal(s.snapshot().buttons, 0); assert.equal(s.snapshot().blockedButtons, 1);
  const move = s.apply(pointer('move', { buttons: 1, modifiers: { ...mods, shift: true } }));
  assert.equal(move[0].type === 'pointer' && move[0].input.buttons, 0); assert.equal(move[0].type === 'pointer' && move[0].modifiers.shift, false, 'held modifier is masked, not reasserted');
  assert.deepEqual(s.apply(pointer('up')), []);
  assert.deepEqual(pressed(s.apply(pointer('down'))), ['down:1']);
});
test('checkpoint state is blocked history; playback checkpoints never cancel or reassert a live hold', () => {
  const s = new RecordedMouseState();
  s.state({ type: 'state', action: 'checkpoint', state: { known: true, held: ['button:0'], modifiers: 2, focus: true, capture: 'cap', composition: null } }, true);
  assert.equal(s.snapshot().buttons, 0); assert.deepEqual(s.snapshot().captures, []); assert.equal(s.snapshot().blockedButtons, 1);
  assert.deepEqual(s.apply(pointer('down')), []);
  assert.deepEqual(pressed(s.apply(pointer('down', { button: 2, buttons: 3 }))), ['down:2']);
  assert.deepEqual(s.state({ type: 'state', action: 'checkpoint', state: { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null } }), []);
  assert.equal(s.snapshot().buttons, 2, 'ordinary checkpoint does not cancel the live press');
});
test('unknown state stays disarmed until neutral evidence; gaps and blur cancel and are ordinary time', () => {
  const s = new RecordedMouseState(); s.restore({ known: false });
  assert.deepEqual(s.apply(pointer('down')), []);
  assert.deepEqual(s.apply(pointer('move', { buttons: 1 })), [], 'held snapshot is not neutral evidence');
  assert.deepEqual(s.apply(pointer('move')), [], 'neutral evidence itself is not replayed');
  assert.equal(s.snapshot().known, true);
  assert.deepEqual(pressed(s.apply(pointer('down'))), ['down:1']);
  assert.deepEqual(s.gap(4, 'source-gap'), [{ type: 'cancel', reason: 'gap' }]); assert.equal(s.snapshot().known, false); assert.equal(s.snapshot().buttons, 0);
  assert.deepEqual(s.apply(pointer('up')), []); assert.deepEqual(pressed(s.apply(pointer('down'))), ['down:1']);
  assert.deepEqual(s.state({ type: 'state', action: 'focus', focused: false }), [{ type: 'cancel', reason: 'blur' }]);
  assert.deepEqual(s.apply(pointer('down')), [], 'unfocused');
  assert.deepEqual(s.state({ type: 'state', action: 'focus', focused: true }), []);
  assert.deepEqual(s.apply(pointer('down')), [], 'down held across blur stays blocked');
  assert.deepEqual(s.state({ type: 'state', action: 'cancel', reason: 'lost-capture' }), [{ type: 'cancel', reason: 'lost-capture' }]);
  assert.deepEqual(s.state({ type: 'state', action: 'cancel', reason: 'quiet' }, true), []);
});
for (const trace of recordedInputConformanceV1.cases.filter(c => ['pointer-cancel-no-click', 'idle-and-focus-gap'].includes(c.id))) {
  test(`shared mouse conformance on the pure mouse model: ${trace.id}`, async () => {
    const mouse = new RecordedMouseState(); let clicks = 0, paused = false;
    mouse.restore({ known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null });
    const harness = createRecordedInputConformanceHarness({
      dispatch(operation, payload: any) {
        if (operation === 'pause' || operation === 'release') { mouse.neutralize(operation); paused = operation === 'pause'; }
        else if (operation === 'resume') paused = false;
        else if (operation === 'capture') mouse.capture(payload);
        else if (operation === 'boundary') mouse.state(payload.action === 'focus' || payload.action === 'blur' ? { type: 'state', action: 'focus', focused: payload.action === 'focus' } : { type: 'state', action: 'cancel', reason: payload.action });
        else if (operation === 'mouse' && !paused) for (const e of mouse.apply(payload)) if (e.type === 'pointer' && e.input.action === 'up' && !e.input.buttons) clicks++;
      }, drive() {}, snapshot() { return { ...mouse.snapshot(), heldKeys: [], paused, clicks }; },
    });
    await harness.run(trace);
  });
}
