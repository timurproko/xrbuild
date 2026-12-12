// The recorder keyboard pipeline end to end, pure: capture-shaped STORAGE records (shapes from
// native/host/src/delivered_observer.h) -> the real recorder normalizer -> the real RecordedKeyboardState. "typed" is
// the text that reaches the app through exactly the planned native effects (unsuppressed CHAR units, ImeCommitText).
// The embedded normalizer is loaded by file, the way the panel host loads the plugin, never as a package import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as api from '@xr-build/plugin-api';
import { RecordedKeyboardState, recordedKeyboardRefusal } from '@app/runtime/core';
import { REPO } from '../src/env.ts';
const { playbackNormalizer }: any = await import(pathToFileURL(path.join(REPO, 'embedded/plugins/hand-recorder/playback-normalize.mjs')).href);

const neutral = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };
const support = { kind: 'keyboard', schema: 'app-keyboard-v1', mode: 'default', enabled: true, available: true, reason: '' };
const kt = { trackId: 'keyboard', kind: 'keyboard', schema: { id: 'app-keyboard-v1', version: 1 }, source: { owner: 'core:fixture', id: 'keyboard', sourceEpoch: 's', trackEpoch: 't' }, capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, units: 'utf16', clock: { domain: 'fixture-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: neutral, bounds: { eventBytes: 65536, stateItems: 256, textBytes: 65536 } };
const bridge = playbackNormalizer(api, { tracks: [kt] }, { stateRecords: 1, kind: 'desktop', supported: [support] });
let seq = 0;
const norm = (data: any) => bridge.event({ trackId: 'keyboard', trackSequence: ++seq, clipSequence: seq, offsetMs: seq, sourceSequence: seq, clocks: { captureMs: null, publishMs: 1000 + seq, arrivalMs: 1000 + seq }, uncertaintyMs: 0, origin: data.type === 'checkpoint' || data.type === 'focus' ? 'boundary' : 'physical', data });

// Capture-shaped storage records.
const down = (code: string, key: string, modifiers = 0, repeat = false) => ({ type: 'down', code, key, layout: 'en-US', location: /Right$/.test(code) ? 2 : /Left$/.test(code) ? 1 : 0, repeat, modifiers });
const up = (code: string, key: string, modifiers = 0) => ({ ...down(code, key, modifiers), type: 'up' });
const tx = (n: number, phase: string, text: string, inputType: string, isComposing = false, route = 'native-default') => ({ type: 'text', transactionId: `tx-${n}`, transactionSequence: n, phase, route, text, inputType, isComposing });
// Observer: keydown -> beforeinput (intent) -> input (commit) -> keyup; one new transaction per keydown.
const keystroke = (n: number, code: string, key: string, text: string, modifiers = 0, repeat = false) => [down(code, key, modifiers, repeat), tx(n, 'intent', text, 'insertText'), tx(n, 'commit', text, 'insertText')];
// Observer composition: keydown(Process) -> compositionstart(new tx) -> compositionupdate -> beforeinput/input insertCompositionText (composing) -> native settle commit/cancel.
const compose = (n: number, updates: string[], end: string) => [
  down('KeyN', 'Process'), tx(n, 'composition', '', 'compositionstart', true),
  ...updates.flatMap(u => [tx(n, 'composition', u, 'compositionupdate', true), tx(n, 'intent', u, 'insertCompositionText', true), tx(n, 'composition', u, 'insertCompositionText', true)]),
  up('KeyN', 'Process'), tx(n, end ? 'commit' : 'cancel', end, 'compositionend', false),
];

function play(records: any[], opts: { restore?: any; silentUntil?: number } = {}) {
  const s = new RecordedKeyboardState(); s.restore((opts.restore ?? neutral) as any);
  let typed = ''; const effects: string[] = [];
  records.forEach((r, i) => {
    const e = norm(r); const silent = opts.silentUntil !== undefined && i < opts.silentUntil;
    assert.equal(recordedKeyboardRefusal(e.data.type === 'state' ? { type: 'boundary', action: 'focus' } : e.data), null, `runtime preflight parity for ${JSON.stringify(r)}`);
    const out: any[] = e.data.type === 'state' ? s.state(e.data, silent) : s.apply(e.data, silent);
    for (const x of out) {
      effects.push(x.type === 'key' ? `${x.input.action}:${x.input.code}` : x.type === 'char' ? `char:${x.text}` : x.type === 'ime' ? `ime-${x.action}:${x.text}` : `cancel`);
      if (x.type === 'char' && !x.suppressed) typed += x.text;
      if (x.type === 'ime' && x.action === 'commit') typed += x.text;
    }
    if (silent) assert.deepEqual(out, [], 'silent history sends nothing');
  });
  return { typed, effects, texts: effects.filter(e => !/^(down|up):/.test(e)) };
}

const cases: [string, any[], string, string[]?][] = [
  ['ordinary typing: key + intent + commit carry the same text once', [...keystroke(1, 'KeyA', 'a', 'a'), up('KeyA', 'a'), ...keystroke(2, 'KeyB', 'b', 'b'), up('KeyB', 'b')], 'ab', ['char:a', 'char:b']],
  ['Shift capital', [down('ShiftLeft', 'Shift', 1), ...keystroke(2, 'KeyA', 'A', 'A', 1), up('KeyA', 'A', 1), up('ShiftLeft', 'Shift')], 'A'],
  ['repeat burst: each repeat keydown its own transaction', [...keystroke(1, 'KeyC', 'c', 'c'), ...keystroke(2, 'KeyC', 'c', 'c', 0, true), ...keystroke(3, 'KeyC', 'c', 'c', 0, true), up('KeyC', 'c')], 'ccc'],
  ['Windows dead key: Dead keydown without text, next key carries the composed char', [down('Quote', 'Dead'), up('Quote', 'Dead'), ...keystroke(3, 'KeyE', 'é', 'é'), up('KeyE', 'é')], 'é'],
  ['Mac-style dead key as composition', [...compose(1, ['´'], 'é')], 'é', ['ime-set:´', 'ime-commit:é']],
  ['AltGr euro (ctrl+alt)', [down('ControlLeft', 'Control', 2), down('AltRight', 'AltGraph', 6), ...keystroke(3, 'KeyE', '€', '€', 6), up('KeyE', '€', 6), up('AltRight', 'AltGraph', 2), up('ControlLeft', 'Control')], '€'],
  ['surrogate pair via key route: one CHAR effect per transaction, both UTF-16 units', [...keystroke(1, 'KeyQ', '😀', '😀'), up('KeyQ', '😀')], '😀', ['char:😀']],
  ['emoji panel (keyless committed edit): intent + commit deliver once', [tx(1, 'intent', '👍🏽', 'insertText', false, 'committed-edit'), tx(1, 'commit', '👍🏽', 'insertText', false, 'committed-edit')], '👍🏽', ['ime-commit:👍🏽']],
  ['multi-code-unit IME commit; updates + insertCompositionText evidence', [...compose(1, ['に', 'にほ', 'にほん'], '日本語')], '日本語', ['ime-set:に', 'ime-set:にほ', 'ime-set:にほん', 'ime-commit:日本語']],
  ['IME commit immediately followed by a key', [...compose(1, ['か'], '可'), ...keystroke(3, 'KeyA', 'a', 'a'), up('KeyA', 'a')], '可a'],
  ['composition cancelled', [...compose(1, ['x'], '')], '', ['ime-set:x', 'ime-cancel:']],
  ['app-prevented beforeinput: observer emits intent then cancel; one CHAR, no retype', [down('KeyA', 'a'), tx(1, 'intent', 'a', 'insertText'), tx(1, 'cancel', '', 'insertText'), up('KeyA', 'a')], 'a', ['char:a']],
  ['Enter in textarea (insertLineBreak) and Backspace (key default only)', [down('Enter', 'Enter'), tx(1, 'intent', '', 'insertLineBreak'), tx(1, 'commit', '', 'insertLineBreak'), up('Enter', 'Enter'), down('Backspace', 'Backspace'), tx(2, 'intent', '', 'deleteContentBackward'), tx(2, 'commit', '', 'deleteContentBackward'), up('Backspace', 'Backspace')], '\r', ['char:\r']],
  ['composition spanning a LIVE checkpoint still commits once', [down('KeyN', 'Process'), tx(1, 'composition', '', 'compositionstart', true), tx(1, 'composition', 'に', 'compositionupdate', true), { type: 'checkpoint', state: { ...neutral, composition: 'に' } }, tx(1, 'composition', 'にほ', 'compositionupdate', true), tx(1, 'commit', '日本', 'compositionend')], '日本'],
];
for (const [name, records, typed, texts] of cases) test(`single route: ${name}`, () => {
  const r = play(records); assert.equal(r.typed, typed, JSON.stringify(r.effects)); if (texts) assert.deepEqual(r.texts, texts);
});

// Reconstruction: silent history then live tail. Never commits or types a transaction begun before P.
for (const [name, records, typed, texts] of cases) test(`single route: ${name}`, () => {
  const r = play(records);
  assert.equal(r.typed, typed);
  if (texts) assert.deepEqual(r.texts, texts);
});
test('seek between keydown and its beforeinput: the CHAR is not typed (its keydown was history)', () => {
  const r = play([...keystroke(1, 'KeyA', 'a', 'a'), up('KeyA', 'a')], { silentUntil: 1 });
  assert.equal(r.typed, ''); assert.deepEqual(r.effects, []);
});
test('seek into the middle of a composition from every cut point: no partial text, no commit', () => {
  const recs = compose(1, ['に', 'にほ'], '日本');
  // Cut 1 leaves compositionstart live: that composition starts in this generation and types (covered by the cases).
  for (let cut = 2; cut < recs.length; cut++) {
    const r = play(recs, { silentUntil: cut });
    assert.equal(r.typed, '', `cut ${cut}`); assert.ok(!r.texts.some(t => t.startsWith('ime-')), `cut ${cut}: ${r.texts}`);
  }
});
test('typing resumes normally after a composition that closed inside silent history', () => {
  const r = play([...compose(1, ['に'], '日'), ...keystroke(3, 'KeyA', 'a', 'a'), up('KeyA', 'a')], { silentUntil: 7 });
  assert.equal(r.typed, 'a');
});
test('seek into a composition with NO history records (checkpoint carries composition): commit is blocked', () => {
  const r = play([tx(1, 'composition', 'にほ', 'compositionupdate', true), tx(1, 'commit', '日本', 'compositionend')], { restore: { ...neutral, composition: 'に' } });
  assert.equal(r.typed, ''); assert.deepEqual(r.texts, []);
});
test('a historically open composition never commits, whatever its first live record (review B1)', () => {
  for (const first of [tx(1, 'intent', 'に', 'insertCompositionText', false), tx(1, 'intent', '', 'deleteCompositionText', false), tx(1, 'composition', 'に', 'compositionupdate', true)]) {
    const r = play([first, tx(1, 'composition', 'にほ', 'compositionupdate', true), tx(1, 'commit', '日本', 'compositionend')], { restore: { ...neutral, composition: 'に' } });
    assert.equal(r.typed, '', JSON.stringify(first)); assert.deepEqual(r.texts, [], JSON.stringify(first));
  }
  // A fresh composition after it closed types normally.
  const r = play([tx(1, 'composition', 'にほ', 'compositionupdate', true), tx(1, 'commit', '日本', 'compositionend'), ...compose(2, ['か'], '可')], { restore: { ...neutral, composition: 'に' } });
  assert.equal(r.typed, '可');
});
test('held Shift + key from checkpoint are blocked, never re-pressed; masked until released', () => {
  const r = play([down('KeyQ', 'Q', 1, true), up('KeyQ', 'q', 1), down('KeyW', 'W', 1), up('ShiftLeft', 'Shift', 0), down('KeyE', 'e')], { restore: { ...neutral, held: ['key:ShiftLeft', 'key:KeyQ'], modifiers: 1 } });
  assert.deepEqual(r.effects, ['down:KeyW', 'down:KeyE']);
});
test('AltGr (Ctrl+Alt) with C/V/X is ordinary typing, not a clipboard shortcut; Ctrl+C still refuses', () => {
  assert.equal(norm(down('KeyC', 'ć', 6)).data.code, 'KeyC');
  assert.throws(() => norm(down('KeyC', 'c', 2)), /clipboard shortcut/);
});
test('normalizer and runtime agree on empty keyless text and evidence-only lone surrogates', () => {
  assert.throws(() => norm(tx(1, 'intent', '', 'insertText', false, 'committed-edit')), /not representable/);
  assert.throws(() => norm(tx(1, 'commit', '', 'insertText', false, 'committed-edit')), /not representable/);
  assert.equal(recordedKeyboardRefusal({ type: 'text', phase: 'update', transactionId: 1, text: '\uD800', inputType: 'deleteContentBackward', compositionId: null, route: 'key' }), 'unrepresentable-text');
});
