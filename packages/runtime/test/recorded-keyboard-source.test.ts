import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecordedKeyboardState, recordedKeyboardCheckpoint, recordedKeyboardRefusal, recordedKeyboardTextRoute, recordedKeyboardCharText, RECORDED_KEYBOARD_CODES, type RecordedKeyboardEffect } from '../src/recorded-keyboard-source.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
import type { RecordedKeyboard } from '../src/recorded-input.ts';
// Pure-model evidence only: none of these results show native/CEF delivery, typing into a field or app activation.
const mods = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
const neutral = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };
type Key = Extract<RecordedKeyboard, { type: 'key' }>; type Text = Extract<RecordedKeyboard, { type: 'text' }>;
const key = (action: 'down' | 'up', code = 'KeyA', more: Partial<Key> = {}): Key => ({ type: 'key', action, code, key: code === 'KeyA' ? 'a' : code, location: 0, repeat: false, modifiers: mods, transactionId: null, route: 'key', ...more });
const text = (phase: Text['phase'], transactionId: number, inputType = 'insertText', more: Partial<Text> = {}): Text => ({ type: 'text', phase, transactionId, text: 'a', inputType, compositionId: null, route: 'key', ...more });
const ime = (phase: Text['phase'], transactionId: number, inputType: string, value = '') => text(phase, transactionId, inputType, { text: value, compositionId: `ime-${transactionId}` });
const fresh = () => { const s = new RecordedKeyboardState(); s.restore(neutral); return s; };
const kinds = (effects: RecordedKeyboardEffect[]) => effects.map(e => e.type === 'key' ? `${e.input.action}:${e.input.code}` : e.type === 'char' ? `char:${e.text}${e.suppressed ? ':suppressed' : ''}` : e.type === 'ime' ? `ime-${e.action}:${e.text}` : `cancel:${e.reason}`);
/** One ordinary keystroke as the capture observer records it: keydown, beforeinput (start), input (commit), keyup. */
const typed = (s: RecordedKeyboardState, id: number, code: string, value: string, modifiers = mods) => [
  ...s.apply(key('down', code, { key: value, modifiers })), ...s.apply(text('start', id, 'insertText', { text: value })), ...s.apply(text('commit', id, 'insertText', { text: value })), ...s.apply(key('up', code, { key: value, modifiers })),
];

test('delivery-route table: exactly one route per text record, everything else is evidence', () => {
  assert.equal(recordedKeyboardTextRoute(text('start', 1)), 'char');
  assert.equal(recordedKeyboardTextRoute(text('commit', 1)), 'evidence', 'the input commit of a typed key is evidence');
  assert.equal(recordedKeyboardTextRoute(text('start', 1, 'insertParagraph')), 'paragraph');
  assert.equal(recordedKeyboardTextRoute(text('start', 1, 'insertLineBreak')), 'paragraph');
  for (const t of ['deleteContentBackward', 'deleteWordBackward', 'historyUndo', 'formatBold']) assert.equal(recordedKeyboardTextRoute(text('start', 1, t)), 'evidence', `${t} comes from the replayed key's default`);
  assert.equal(recordedKeyboardTextRoute(ime('start', 1, 'compositionstart')), 'evidence');
  assert.equal(recordedKeyboardTextRoute(ime('update', 1, 'compositionupdate', 'に')), 'ime-set');
  assert.equal(recordedKeyboardTextRoute(ime('update', 1, 'insertCompositionText', 'に')), 'evidence');
  assert.equal(recordedKeyboardTextRoute(ime('commit', 1, 'compositionend', '日本')), 'ime-commit');
  assert.equal(recordedKeyboardTextRoute(ime('cancel', 1, 'compositionend')), 'ime-cancel');
  assert.equal(recordedKeyboardTextRoute(text('start', 1, 'insertText', { route: 'text' })), 'commit-text');
  assert.equal(recordedKeyboardTextRoute(text('commit', 1, 'insertText', { route: 'text' })), 'commit-text');
});

test('ordinary typing delivers keys and the recorded committed text once, with Shift capitals, Enter and repeat', () => {
  const s = fresh();
  assert.deepEqual(kinds(typed(s, 1, 'KeyA', 'a')), ['down:KeyA', 'char:a', 'up:KeyA']);
  const shift = { ...mods, shift: true };
  assert.deepEqual(kinds(s.apply(key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: shift }))), ['down:ShiftLeft']);
  const cap = typed(s, 2, 'KeyB', 'B', shift); assert.deepEqual(kinds(cap), ['down:KeyB', 'char:B', 'up:KeyB']);
  assert.equal((cap[1] as any).modifiers.shift, true, 'CHAR carries the current effective modifiers');
  s.apply(key('up', 'ShiftLeft', { key: 'Shift', location: 1 }));
  assert.deepEqual(kinds([...s.apply(key('down', 'Enter', { key: 'Enter' })), ...s.apply(text('start', 3, 'insertParagraph', { text: '' })), ...s.apply(text('commit', 3, 'insertParagraph', { text: '' }))]), ['down:Enter', 'char:\r']);
  s.apply(key('up', 'Enter'));
  // A repeat burst: each repeat keydown is delivered with its own CHAR; the transaction text is never duplicated.
  const burst = [...s.apply(key('down', 'KeyC', { key: 'c' })), ...s.apply(text('start', 4, 'insertText', { text: 'c' })), ...s.apply(text('commit', 4, 'insertText', { text: 'c' })),
    ...s.apply(key('down', 'KeyC', { key: 'c', repeat: true })), ...s.apply(text('start', 5, 'insertText', { text: 'c' })), ...s.apply(text('commit', 5, 'insertText', { text: 'c' })), ...s.apply(key('up', 'KeyC', { key: 'c' }))];
  assert.deepEqual(kinds(burst), ['down:KeyC', 'char:c', 'down:KeyC', 'char:c', 'up:KeyC']);
  // Backspace edits come from the replayed keydown's native default only.
  assert.deepEqual(kinds([...s.apply(key('down', 'Backspace', { key: 'Backspace' })), ...s.apply(text('start', 6, 'deleteContentBackward', { text: '' })), ...s.apply(text('commit', 6, 'deleteContentBackward', { text: '' }))]), ['down:Backspace']);
});

test('a prevented keydown suppresses its CHAR; a blocked keydown delivers no CHAR; duplicates never redispatch', () => {
  const s = fresh();
  s.apply(key('down')); s.keyPrevented();
  assert.deepEqual(kinds(s.apply(text('start', 1))), ['char:a:suppressed']);
  assert.deepEqual(s.apply(text('start', 1)), [], 'a duplicate start is not a second delivery');
  assert.deepEqual(s.apply(text('commit', 1)), []); s.apply(key('up'));
  // Pause while a key is held: its later repeat and CHAR stay blocked until a fresh down.
  s.apply(key('down', 'KeyD')); assert.deepEqual(kinds(s.neutralize('pause')), ['cancel:pause']);
  assert.deepEqual(s.apply(key('down', 'KeyD', { repeat: true })), []);
  assert.deepEqual(s.apply(text('start', 2)), [], 'its keydown was not delivered in this generation');
  s.apply(key('up', 'KeyD')); assert.deepEqual(kinds(typed(s, 3, 'KeyD', 'd')), ['down:KeyD', 'char:d', 'up:KeyD']);
});

test('IME composition: update then commit inserts the committed text once; update then cancel inserts nothing', () => {
  const s = fresh();
  const compose = [s.apply(ime('start', 1, 'compositionstart')), s.apply(ime('update', 1, 'compositionupdate', 'に')), s.apply(ime('update', 1, 'insertCompositionText', 'に')),
    s.apply(ime('update', 1, 'compositionupdate', 'にほ')), s.apply(ime('commit', 1, 'compositionend', '日本'))].flat();
  assert.deepEqual(kinds(compose), ['ime-set:に', 'ime-set:にほ', 'ime-commit:日本']);
  assert.deepEqual(s.apply(ime('commit', 1, 'compositionend', '日本')), [], 'no second commit');
  const cancel = [s.apply(ime('start', 2, 'compositionstart')), s.apply(ime('update', 2, 'compositionupdate', 'x')), s.apply(ime('cancel', 2, 'compositionend'))].flat();
  assert.deepEqual(kinds(cancel), ['ime-set:x', 'ime-cancel:']);
  assert.deepEqual(s.apply(ime('cancel', 3, 'compositionend')), [], 'a cancel without a replay-open composition sends nothing');
  // Keyless committed edit (emoji panel): one commit, regardless of how many records describe it.
  assert.deepEqual(kinds([...s.apply(text('start', 4, 'insertText', { route: 'text', text: '🙂' })), ...s.apply(text('commit', 4, 'insertText', { route: 'text', text: '🙂' }))]), ['ime-commit:🙂']);
});

test('seek into an open composition or a minute-long hold never sends history; neutral then fresh types normally', () => {
  const s = new RecordedKeyboardState();
  // Checkpoint inside an open composition with Shift held: blocked history, no native action.
  s.restore({ known: true, held: ['key:ShiftLeft', 'key:KeyQ'], modifiers: 1, focus: true, capture: null, composition: 'にほ' });
  assert.deepEqual(s.apply(ime('update', 7, 'compositionupdate', 'にほん')), []);
  assert.deepEqual(s.apply(ime('commit', 7, 'compositionend', '日本')), [], 'the historical composition never commits');
  assert.deepEqual(s.apply(key('down', 'KeyQ', { repeat: true, modifiers: { ...mods, shift: true } })), [], 'held key repeat stays blocked');
  const masked = s.apply(key('down', 'KeyW', { key: 'W', modifiers: { ...mods, shift: true } }));
  assert.equal((masked[0] as any).modifiers.shift, false, 'a historically held Shift is masked, never re-pressed');
  s.apply(key('up', 'KeyW')); s.apply(key('up', 'KeyQ')); s.apply(key('up', 'ShiftLeft', { key: 'Shift', location: 1 }));
  assert.deepEqual(kinds(typed(s, 8, 'KeyE', 'e')), ['down:KeyE', 'char:e', 'up:KeyE']);
  // Silent history marks transactions blocked: their live tail delivers nothing.
  const h = fresh();
  for (const r of [key('down', 'KeyZ'), text('start', 9, 'insertText', { text: 'z' })]) assert.deepEqual(h.apply(r, true), []);
  assert.deepEqual(h.apply(text('commit', 9, 'insertText', { text: 'z' })), []); assert.deepEqual(h.apply(key('down', 'KeyZ', { repeat: true })), []);
  // Unknown state stays disarmed until a known checkpoint arrives.
  const u = new RecordedKeyboardState(); u.restore({ known: false });
  assert.deepEqual(typed(u, 1, 'KeyA', 'a'), []);
  u.state({ type: 'state', action: 'checkpoint', state: neutral }); assert.deepEqual(kinds(typed(u, 2, 'KeyA', 'a')), ['down:KeyA', 'char:a', 'up:KeyA']);
  assert.equal(new RecordedKeyboardState().snapshot().known, true);
});

test('silent history blocks every transaction it touches: a composition seeked at any record never types', () => {
  // Reconstructed history is applied to the keyboard model itself, then the live tail (review B2).
  const records: RecordedKeyboard[] = [key('down', 'KeyN', { key: 'Process' }), ime('start', 1, 'compositionstart'), ime('update', 1, 'compositionupdate', 'に'),
    ime('update', 1, 'insertCompositionText', 'に'), ime('update', 1, 'compositionupdate', 'にほ'), key('up', 'KeyN', { key: 'Process' }), ime('commit', 1, 'compositionend', '日本')];
  for (let cut = 2; cut < records.length; cut++) {
    const s = fresh(); const out: RecordedKeyboardEffect[] = [];
    records.forEach((r, i) => { const e = s.apply(r, i < cut); if (i < cut) assert.deepEqual(e, [], 'history sends nothing'); else out.push(...e); });
    assert.deepEqual(kinds(out).filter(k => k.startsWith('ime-')), [], `cut ${cut}`);
  }
  // A key-route start seen only as history is blocked too, so its live commit types nothing.
  const s = fresh(); s.apply(key('down'), true); s.apply(text('start', 1, 'insertText', { route: 'text' }), true);
  assert.deepEqual(s.apply(text('commit', 1, 'insertText', { route: 'text' })), []);
  // A checkpoint that leaves a composition open blocks its later records even when the first live one looks like a start.
  const open = new RecordedKeyboardState(); open.restore({ ...neutral, composition: 'に' } as any);
  assert.deepEqual([...open.apply(ime('start', 1, 'insertCompositionText', 'に')), ...open.apply(ime('update', 1, 'compositionupdate', 'にほ')), ...open.apply(ime('commit', 1, 'compositionend', '日本'))], []);
  // A live checkpoint during a delivered composition is not a restore: the composition still commits once.
  const live = fresh(); live.apply(ime('start', 1, 'compositionstart'));
  live.state({ action: 'checkpoint', state: { ...neutral, composition: 'に' } } as any);
  assert.deepEqual(kinds(live.apply(ime('commit', 1, 'compositionend', '日本'))), ['ime-commit:日本']);
});

test('recorded blur, cancel and gap neutralize and block open transactions; focus re-arms only fresh input', () => {
  const s = fresh();
  s.apply(key('down')); s.apply(ime('start', 1, 'compositionstart')); s.apply(ime('update', 1, 'compositionupdate', 'k'));
  assert.deepEqual(kinds(s.state({ type: 'state', action: 'focus', focused: false })), ['cancel:blur']);
  assert.equal(s.snapshot().composing, false);
  s.state({ type: 'state', action: 'focus', focused: true });
  assert.deepEqual(s.apply(ime('commit', 1, 'compositionend', 'k')), [], 'no commit of a cancelled composition');
  assert.deepEqual(s.apply(key('down', 'KeyA', { repeat: true })), []);
  assert.deepEqual(kinds(s.state({ type: 'state', action: 'cancel', reason: 'lost-focus' })), ['cancel:lost-focus']);
  assert.deepEqual(kinds(s.gap(5, 'source-gap')), ['cancel:gap']); assert.equal(s.snapshot().known, false);
  assert.deepEqual(s.state({ type: 'state', action: 'cancel', reason: 'quiet' }, true), []);
});

test('checkpoint translation: key:<code> labels, modifier bits, focus and composition; foreign state refuses', () => {
  assert.deepEqual(recordedKeyboardCheckpoint({ known: true, held: ['key:ShiftLeft', 'key:KeyA'], modifiers: 1 | 16, focus: true, capture: null, composition: 'x' }),
    { known: true, keys: ['ShiftLeft', 'KeyA'], buttons: 0, captures: [], modifiers: { ...mods, shift: true, capsLock: true }, focused: true, composition: true });
  assert.equal(recordedKeyboardCheckpoint({ known: true, held: [], modifiers: 0, focus: null, capture: null, composition: null }).known, false, 'unknown focus stays unknown');
  assert.equal(recordedKeyboardCheckpoint({ known: false }).known, false);
  for (const bad of [{ ...neutral, held: ['button:0'] }, { ...neutral, held: ['KeyA'] }, { ...neutral, held: ['key:NumLock'] }, { ...neutral, capture: 'cap-1' }])
    assert.throws(() => recordedKeyboardCheckpoint(bad as any), /unrepresentable-checkpoint/);
});

test('whole-clip preflight refuses paste/drop/replacement, clipboard shortcuts, unknown codes, bad CHAR text and NumLock', () => {
  const ctrl = { ...mods, ctrl: true }, meta = { ...mods, meta: true }, shift = { ...mods, shift: true };
  for (const t of ['insertFromPaste', 'insertFromDrop', 'insertReplacementText', 'deleteContentBackward']) assert.equal(recordedKeyboardRefusal(text('start', 1, t, { route: 'text' })), 'unsupported-text-edit');
  for (const [code, m] of [['KeyC', ctrl], ['KeyV', meta], ['KeyX', ctrl], ['Insert', shift], ['Insert', ctrl], ['Delete', shift]] as const)
    assert.equal(recordedKeyboardRefusal(key('down', code, { modifiers: m })), 'clipboard-shortcut', `${code}`);
  assert.equal(recordedKeyboardRefusal(key('up', 'KeyV', { modifiers: ctrl })), null, 'only the down is the shortcut');
  assert.equal(recordedKeyboardRefusal(key('down', 'KeyA', { modifiers: ctrl })), null, 'Ctrl+A is ordinary input');
  assert.equal(recordedKeyboardRefusal(key('down', 'Lang1')), 'unsupported-key-code');
  assert.equal(recordedKeyboardRefusal(key('down', 'NumLock')), 'unsupported-key-code');
  assert.equal(recordedKeyboardRefusal(key('down', 'KeyA', { modifiers: { ...mods, numLock: true } })), 'unrepresentable-modifiers');
  for (const bad of ['', 'x'.repeat(33), '\u0007', '\uD83D']) assert.equal(recordedKeyboardRefusal(text('start', 1, 'insertText', { text: bad })), 'unrepresentable-text', JSON.stringify(bad));
  assert.equal(recordedKeyboardRefusal(text('start', 1, 'insertText', { text: '🙂' })), null);
  assert.equal(recordedKeyboardCharText('x'.repeat(32)), true);
  assert.equal(recordedKeyboardRefusal(ime('commit', 1, 'compositionend', '日本')), null);
  assert.equal(recordedKeyboardRefusal({ type: 'boundary', action: 'blur' }), null);
  assert.equal(new Set(RECORDED_KEYBOARD_CODES).size, RECORDED_KEYBOARD_CODES.length); assert.ok(RECORDED_KEYBOARD_CODES.includes('IntlBackslash') && !RECORDED_KEYBOARD_CODES.includes('NumLock'));
});

// The published keyboard subset and the digital common gap case, bound to the keyboard model (no copied expectations).
// Pure-model evidence: it proves the model's decisions, not native delivery.
for (const trace of recordedInputConformanceV1.cases.filter(c => c.subset === 'keyboard' || c.id === 'idle-and-focus-gap')) {
  test(`shared keyboard conformance on the pure keyboard model: ${trace.id}`, async () => {
    const s = fresh(); let typedText = '', paused = false;
    const consume = (effects: RecordedKeyboardEffect[]) => { for (const e of effects) if (e.type === 'char' && !e.suppressed || e.type === 'ime' && e.action === 'commit') typedText += e.text; };
    const harness = createRecordedInputConformanceHarness({
      dispatch(operation, payload: any) {
        if (operation === 'pause' || operation === 'release') { s.neutralize(operation); paused = operation === 'pause'; }
        else if (operation === 'resume') paused = false;
        else if (operation === 'checkpoint') s.restoreDigital(payload);
        else if (operation === 'boundary') consume(s.apply(payload));
        else if ((operation === 'key' || operation === 'text') && !paused) consume(s.apply(payload));
      }, drive() {}, snapshot() { return { ...s.snapshot(), text: typedText, paused, clicks: 0 }; },
    });
    await harness.run(trace);
  });
}

test('keypress fallback: a delivered keydown without a text record gets its own CHAR before the next key record', () => {
  const s = fresh();
  // Enter on a button / implicit submit and Space scrolling: no beforeinput was recorded.
  assert.deepEqual(kinds([...s.apply(key('down', 'Enter', { key: 'Enter' })), ...s.apply(key('up', 'Enter', { key: 'Enter' }))]), ['down:Enter', 'char:\r', 'up:Enter']);
  assert.deepEqual(kinds([...s.apply(key('down', 'Space', { key: ' ' })), ...s.apply(key('up', 'Space', { key: ' ' }))]), ['down:Space', 'char: ', 'up:Space']);
  assert.deepEqual(kinds([...s.apply(key('down', 'NumpadEnter', { key: 'Enter', location: 3 })), ...s.apply(key('down', 'KeyQ', { key: 'q' }))]), ['down:NumpadEnter', 'char:\r', 'down:KeyQ']);
  s.apply(key('up', 'NumpadEnter', { key: 'Enter', location: 3 }));
  // Any text record claims the keydown: the text route stays authoritative and nothing is typed twice.
  assert.deepEqual(kinds([...s.apply(text('start', 1, 'insertText', { text: 'q' })), ...s.apply(text('commit', 1, 'insertText', { text: 'q' })), ...s.apply(key('up', 'KeyQ', { key: 'q' }))]), ['char:q', 'up:KeyQ']);
  // Ctrl+A, Alt+F and Meta produce no keypress; AltGr (Ctrl+Alt) does; non-printable keys never do.
  const ctrl = { ...mods, ctrl: true }, alt = { ...mods, alt: true }, altGr = { ...mods, ctrl: true, alt: true }, meta = { ...mods, meta: true };
  assert.deepEqual(kinds([...s.apply(key('down', 'KeyA', { modifiers: ctrl })), ...s.apply(key('up', 'KeyA', { modifiers: ctrl }))]), ['down:KeyA', 'up:KeyA']);
  assert.deepEqual(kinds([...s.apply(key('down', 'KeyF', { key: 'f', modifiers: alt })), ...s.apply(key('up', 'KeyF', { key: 'f', modifiers: alt }))]), ['down:KeyF', 'up:KeyF']);
  assert.deepEqual(kinds([...s.apply(key('down', 'KeyS', { key: 's', modifiers: meta })), ...s.apply(key('up', 'KeyS', { key: 's', modifiers: meta }))]), ['down:KeyS', 'up:KeyS']);
  assert.deepEqual(kinds([...s.apply(key('down', 'KeyE', { key: '€', modifiers: altGr })), ...s.apply(key('up', 'KeyE', { key: '€', modifiers: altGr }))]), ['down:KeyE', 'char:€', 'up:KeyE']);
  for (const [code, value] of [['Tab', 'Tab'], ['Escape', 'Escape'], ['ArrowLeft', 'ArrowLeft'], ['KeyA', 'Process'], ['KeyA', 'Dead']])
    assert.deepEqual(kinds([...s.apply(key('down', code, { key: value })), ...s.apply(key('up', code, { key: value }))]), [`down:${code}`, `up:${code}`], `${code}/${value}`);
});

test('keypress fallback: prevented keydown suppresses it; silent, blocked or neutralized keydowns never get one', () => {
  const s = fresh();
  s.apply(key('down', 'Enter', { key: 'Enter' })); s.keyPrevented();
  assert.deepEqual(kinds(s.apply(key('up', 'Enter', { key: 'Enter' }))), ['char:\r:suppressed', 'up:Enter']);
  s.apply(key('down', 'Space', { key: ' ' }), true);
  assert.deepEqual(kinds(s.apply(key('up', 'Space', { key: ' ' }))), [], 'a historical (silent) keydown is never completed');
  s.apply(key('down', 'Enter', { key: 'Enter' })); s.neutralize('pause');
  assert.deepEqual(kinds(s.apply(key('up', 'Enter', { key: 'Enter' }))), [], 'cancellation drops the pending keypress');
  s.apply(key('down', 'Enter', { key: 'Enter' })); s.apply({ type: 'boundary', action: 'blur' });
  assert.deepEqual(kinds(s.apply(key('up', 'Enter', { key: 'Enter' }))), [], 'a recorded blur drops it too');
});
