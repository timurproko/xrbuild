import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecordedInputClock, RecordedDigitalState } from '../src/recorded-input-source.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
const mods = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
const key = (action: 'up' | 'down', code = 'KeyA', more: object = {}) => ({ type: 'key' as const, action, code, key: 'a', location: 0, repeat: false, modifiers: mods, transactionId: null, route: 'text' as const, ...more });
const pointer = (action: 'down' | 'up' | 'move', buttons = action === 'up' ? 0 : 1) => ({ type: 'pointer' as const, action, pointerId: 1, button: action === 'move' ? -1 : 0, buttons, modifiers: mods, x: .5, y: .5, width: 800, height: 600, scale: 1, mapping: 'canvas', mode: 'absolute' as const, wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel' as const, captureGeneration: 1 });
test('mapped clock clamps a missing due event, excludes processing/Pause wall time, and retains equal-time ties', () => {
  let wall = 1000; const c = new RecordedInputClock(() => wall);
  c.reset(10, 1000, 20); assert.equal(c.position(), 10); c.run(); wall += 100;
  assert.equal(c.position(), 20); assert.equal(c.mapped(20), 1010);
  c.hold(); wall += 60000; assert.equal(c.position(), 20);
  c.next(20); c.run(); wall += 100; assert.equal(c.position(), 20);
  c.next(40); wall += 10; assert.equal(c.position(), 30); wall += 10000; assert.equal(c.position(), 40);
  c.next(null); wall += 100000; assert.equal(c.position(), 1000);
  wall--; assert.throws(() => c.position(), /clock-invalid/);
});
test('empty tails and seek resets have fresh bases, not historical absolute clocks', () => {
  let wall = 5000; const c = new RecordedInputClock(() => wall);
  c.reset(100, 200, null); c.run(); wall += 50; assert.equal(c.position(), 150);
  c.reset(20, 200, 30); assert.equal(c.mapped(10), 5040); assert.equal(c.position(), 20);
  assert.throws(() => c.reset(20, 200, 19)); assert.throws(() => c.next(201));
});
for (const trace of recordedInputConformanceV1.cases.filter(c => ['idle-and-focus-gap','pause-digital-neutral','seek-minute-long-hold','typing-once-including-editable-secure-fixture','pointer-cancel-no-click'].includes(c.id))) {
  test(`shared actual digital-state seam: ${trace.id}`, async () => {
    const digital = new RecordedDigitalState(); let text = '', paused = false;
    const consume = (effects: ReturnType<RecordedDigitalState['apply']>) => { for (const effect of effects) if (effect.type === 'text' && effect.input.phase === 'commit') text += effect.input.text; };
    const harness = createRecordedInputConformanceHarness({
      dispatch(operation, payload: any) {
        if (operation === 'pause' || operation === 'release') { consume(digital.neutralize(operation)); paused = operation === 'pause'; }
        else if (operation === 'resume') paused = false;
        else if (operation === 'checkpoint') digital.restore(payload);
        else if (operation === 'capture') digital.capture(payload);
        else if (!paused) consume(digital.apply(payload));
      }, drive() {}, snapshot() { return { ...digital.snapshot(), text, paused, clicks: 0 }; },
    });
    await harness.run(trace);
  });
}
test('modifiers/held keys and logical capture cancel without synthetic downs or release-to-click', () => {
  const s = new RecordedDigitalState();
  s.apply(key('down', 'ControlLeft', { modifiers: { ...mods, ctrl: true } }));
  s.apply(pointer('down')); s.capture(1);
  assert.deepEqual(s.neutralize('pause'), [{ type: 'cancel', reason: 'pause' }]);
  assert.deepEqual(s.snapshot().modifiers, mods); assert.deepEqual(s.snapshot().captures, []);
  assert.deepEqual(s.apply(key('down', 'ControlLeft', { repeat: true, modifiers: { ...mods, ctrl: true } })), []);
  assert.deepEqual(s.apply(pointer('up')), []);
  const other = s.apply(key('down', 'KeyB', { modifiers: { ...mods, ctrl: true } }));
  assert.equal(other[0].type, 'key'); assert.equal((other[0] as any).modifiers.ctrl, false);
  s.apply(key('up','ControlLeft')); const resumed = s.apply(key('down','ControlLeft', { modifiers: { ...mods, ctrl: true } }));
  assert.equal((resumed[0] as any).modifiers.ctrl, true);
});
test('silent full-state reconstruction does not emit historical text, actions or physical capture', () => {
  const s = new RecordedDigitalState(); s.restore({ known: true, keys: ['KeyA'], buttons: 1, captures: [1], modifiers: mods, focused: true });
  assert.deepEqual(s.apply(key('up'), true), []);
  assert.deepEqual(s.apply(pointer('move'), true), []);
  assert.deepEqual(s.apply({ type: 'text', phase: 'commit', transactionId: 1, text: 'synthetic-only', inputType: 'insertText', compositionId: null, route: 'text' }, true), []);
  assert.deepEqual(s.snapshot().heldKeys, []); assert.deepEqual(s.snapshot().captures, []);
  assert.deepEqual(s.apply({ type: 'text', phase: 'commit', transactionId: 1, text: 'synthetic-only', inputType: 'insertText', compositionId: null, route: 'text' }), []);
  assert.equal(s.apply(key('down')).length, 1);
});
test('composition/default-key routes cannot double commit or commit after cancellation', () => {
  const s = new RecordedDigitalState();
  const text = (phase: 'start' | 'update' | 'commit', id: number, route: 'key' | 'text' = 'text') => ({ type: 'text' as const, phase, transactionId: id, text: 'test', inputType: 'insertText', compositionId: 'fixture-compose', route });
  s.apply(text('start', 1)); s.neutralize('seek'); assert.deepEqual(s.apply(text('commit', 1)), []);
  assert.equal(s.apply(text('start', 2)).length, 1); assert.equal(s.apply(text('commit', 2)).length, 1); assert.deepEqual(s.apply(text('commit', 2)), []);
  s.apply(key('up')); assert.equal((s.apply(key('down', 'KeyA', { transactionId: 3, route: 'key' }))[0] as any).allowDefault, true);
  assert.deepEqual(s.apply(text('commit', 3, 'key')), []);
  assert.throws(() => s.apply(text('commit', 3, 'text')), /transaction-conflict/);
});
test('seek between reconstructed composition/key intent and commit disarms the historical transaction', () => {
  const text = (phase: 'start' | 'update' | 'commit' | 'cancel', transactionId = 1) => ({ type: 'text' as const, phase, transactionId, text: 'synthetic-before-seek', inputType: 'insertCompositionText', compositionId: 'fixture-compose', route: 'text' as const });
  for (const history of [[text('start'), text('update')], [text('update')], [key('down', 'KeyA', { transactionId: 1 }), key('up', 'KeyA', { transactionId: 1 })]]) {
    const s = new RecordedDigitalState(); s.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: mods, focused: true });
    for (const input of history) assert.deepEqual(s.apply(input, true), []);
    s.neutralize('seek'); assert.deepEqual(s.apply(text('commit')), []);
    assert.equal(s.apply(text('start', 2)).length, 1); assert.equal(s.apply(text('commit', 2)).length, 1);
    assert.deepEqual(s.apply(text('commit', 2)), []);
  }
});
test('mouse-only modifier reconstruction masks held state and rearms after recorded neutral evidence', () => {
  const held = { ...mods, ctrl: true, shift: true };
  const s = new RecordedDigitalState(); s.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: mods, focused: true });
  assert.deepEqual(s.apply({ ...pointer('move', 0), modifiers: held }, true), []);
  const masked = s.apply({ ...pointer('down'), modifiers: held })[0] as any;
  assert.equal(masked.modifiers.ctrl, false); assert.equal(masked.modifiers.shift, false);
  const r = new RecordedDigitalState(); r.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: held, focused: true });
  r.apply(pointer('move', 0));
  const fresh = r.apply({ ...pointer('down'), modifiers: held })[0] as any;
  assert.equal(fresh.modifiers.ctrl, true); assert.equal(fresh.modifiers.shift, true);
  const t = new RecordedDigitalState(); t.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: held, focused: true });
  t.apply(pointer('move', 0), true);
  assert.equal((t.apply({ ...pointer('down'), modifiers: held })[0] as any).modifiers.ctrl, true);
});
test('unknown gaps are not neutral state; blur/focus is not Pause; held snapshots cannot fabricate presses', () => {
  const s = new RecordedDigitalState(); s.apply(pointer('move', 1)); assert.equal(s.snapshot().buttons, 0);
  assert.deepEqual(s.apply(pointer('down')), []); s.apply(pointer('up')); assert.equal(s.apply(pointer('down')).length, 1);
  s.apply({ type: 'boundary', action: 'blur' }); assert.equal(s.snapshot().focused, false);
  s.apply({ type: 'boundary', action: 'focus' }); assert.equal(s.snapshot().focused, true);
  s.apply({ type: 'gap', throughSequence: 4, reason: 'missing-source-input' });
  assert.equal(s.snapshot().known, false); assert.deepEqual(s.apply(key('down')), []);
  s.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: mods, focused: true }); assert.equal(s.apply(key('down')).length, 1);
});
test('state and transaction history are bounded instead of retaining a whole clip', () => {
  const s = new RecordedDigitalState();
  for (let i = 0; i < 256; i++) s.apply(key('down', 'Key' + i));
  assert.throws(() => s.apply(key('down', 'Key257')), /input-bound/);
  assert.throws(() => s.restore({ known: true, keys: Array(257).fill('a'), buttons: 0, captures: [], modifiers: mods, focused: true }));
  const t = new RecordedDigitalState();
  for (let i = 1; i < 2000; i++) assert.equal(t.apply({ type: 'text', phase: 'commit', transactionId: i, text: 'fixture', inputType: 'insertText', compositionId: null, route: 'text' }).length, 1);
  assert.equal(t.snapshot().lastCommitted, 1999);
});
