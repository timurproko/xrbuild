import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { validShortcut, shortcutFromEvent, installShortcutCapture } from '../ui/shortcut.js';
import { validateSettings, effectiveSettings, type PluginSetting } from '../src/plugin-manager.ts';
import { DebugTools } from '../src/debug-tools.ts';
import { REPO } from '../src/env.ts';
import { debugScratchRoot } from './helpers/debug-scratch.ts';

test('debug scratch uses the core artifact root rather than the package cwd', () => {
  assert.equal(debugScratchRoot({}), path.join(REPO, '.artifacts'));
  assert.equal(debugScratchRoot({ XRB_TEST_ROOT: path.join(REPO, '..', 'external-tests') }), path.resolve(REPO, '..', 'external-tests'));
});

const fields: PluginSetting[] = [{ key: 'shortcut', label: 'Shortcut', type: 'shortcut', default: 'Ctrl+KeyD' }];
test('shortcut grammar accepts exact modifiers and rejects bare keys, Escape and unsupported keys', () => {
  for (const value of ['Ctrl+KeyD', 'Alt+Digit1', 'Ctrl+Alt+Shift+F24', 'F1', 'Shift+F12', 'Ctrl+Space', 'Alt+ArrowUp', 'Ctrl+Backquote', 'Ctrl+Numpad1']) {
    assert.equal(validShortcut(value), true, value);
    assert.deepEqual(validateSettings(fields, { shortcut: value }), { shortcut: value });
  }
  for (const value of ['Escape', 'Ctrl+Escape', 'KeyD', 'Shift+KeyD', 'Meta+KeyD', 'Ctrl+D', 'F25', 'Ctrl+Ctrl+KeyD']) {
    assert.equal(validShortcut(value), false, value);
    assert.throws(() => validateSettings(fields, { shortcut: value }));
    assert.equal(effectiveSettings(fields, { shortcut: value }).shortcut, 'Ctrl+KeyD');
  }
  assert.equal(shortcutFromEvent({ code: 'KeyD', ctrlKey: true }), 'Ctrl+KeyD');
  assert.equal(shortcutFromEvent({ code: 'KeyD', ctrlKey: true, metaKey: true }), null);
});
test('key capture keeps the previous shortcut on rejection and emits changes only for valid combinations', () => {
  const handlers: Record<string, Function> = {}, changes: string[] = [];
  installShortcutCapture({ addEventListener(type: string, fn: Function) { handlers[type] = fn; } });
  let reason = '';
  const input = { value: 'F2', matches: () => true, setCustomValidity(v: string) { reason = v; }, reportValidity() {}, dispatchEvent(e: Event) { changes.push(e.type); } };
  const press = (key: string, code: string, ctrlKey = false) => handlers.keydown({ target: input, key, code, ctrlKey, preventDefault() {}, stopPropagation() {} });
  press('Escape', 'Escape'); assert.equal(input.value, 'F2'); assert.match(reason, /reserved/); assert.deepEqual(changes, []);
  press('d', 'KeyD', true); assert.equal(input.value, 'Ctrl+KeyD'); assert.equal(reason, ''); assert.deepEqual(changes, ['input', 'change']);
});
test('launch resolution freezes the chosen preset, None omits it, and the shortcut is read afresh', async () => {
  const parent = debugScratchRoot(); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'overlay-settings-'));
  const tools = new DebugTools(REPO, root);
  try {
    const config = await tools.resolve('cameras', 'http://127.0.0.1:1234');
    assert.deepEqual(config?.preset.cards, ['core.frame', 'core.cameras']);
    assert.equal(config?.shortcut, 'Ctrl+KeyD'); assert.equal(config?.module, 'http://127.0.0.1:1234/debug/tools/cards.mjs');
    assert.equal(await tools.resolve('none', 'http://127.0.0.1'), undefined);
    const dir = path.join(root, 'config/plugins/debug'); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ shortcut: 'Alt+F3' }));
    assert.equal((await tools.status()).shortcut, 'Alt+F3');
    assert.equal((await tools.resolve('deleted', 'http://127.0.0.1'))?.shortcut, 'Alt+F3');
    assert.deepEqual(config?.preset.cards, ['core.frame', 'core.cameras'], 'an earlier snapshot does not change');
  } finally { await tools.close(); await fs.rm(root, { recursive: true, force: true }); }
});
