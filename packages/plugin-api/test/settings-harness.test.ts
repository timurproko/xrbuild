import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPluginSettingsHarness, recordingReaderSource, readHandsRecording } from '../testing.ts';

const settings = [
  { key: 'enabled', label: 'Enabled', type: 'boolean', section: 'Tracking' },
  { key: 'profile', label: 'Profile', type: 'select', options: [{ value: 'fast', label: 'Fast' }, { value: 'precise', label: 'Precise' }] },
  { key: 'scale', label: 'Scale', type: 'number', min: 0, max: 10, step: 0.1 },
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'first', label: 'First camera', type: 'text', section: 'Cameras' },
  { key: 'second', label: 'Second camera', type: 'text' },
  { key: 'mirror', label: 'Mirror', type: 'boolean' },
];
const plugin = () => ({ id: 'tracker', enabled: true, settings, values: { enabled: true, profile: 'precise', scale: 1.2, name: '<custom>', first: 'one', second: 'two', mirror: false } });
function form(p: ReturnType<typeof plugin>) {
  const controls = Object.fromEntries(settings.map(s => [s.key, { name: s.key, value: String(p.values[s.key as keyof typeof p.values]), checked: p.values[s.key as keyof typeof p.values] === true, disabled: false }]));
  return { dataset: { pluginSettings: p.id, settingsScope: 'settings' }, elements: { namedItem: (key: string) => controls[key] }, querySelectorAll: () => Object.values(controls), controls };
}
test('plugin settings harness renders actual grouped controls and saves through the real autosaver', async () => {
  const p = plugin(), f = form(p), calls: unknown[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const h = await createPluginSettingsHarness({ plugin: p, request: async (...args) => { calls.push(args); await pending; } });
  try {
    const html = h.render();
    assert.match(html, />Tracking<\/h2>/); assert.match(html, />Cameras<\/h2>/);
    assert.equal([...html.matchAll(/\bname="/g)].length, 7);
    assert.match(html, /data-options="fast\|precise"/); assert.match(html, /Precise/); assert.match(html, /&lt;custom&gt;/);
    f.controls.scale.value = '2.5';
    const saving = h.save(f, f.controls.scale);
    assert.ok(Object.values(f.controls).every(c => c.disabled));
    release(); await saving;
    f.controls.mirror.checked = true;
    await h.save(f, f.controls.mirror);
    assert.deepEqual(calls, [
      ['PUT', '/api/plugins/manage/tracker', { settings: { ...p.values, scale: 2.5, mirror: false } }],
      ['PUT', '/api/plugins/manage/tracker', { settings: { ...p.values, scale: 2.5, mirror: true } }],
    ]);
    assert.equal(p.values.scale, 2.5); assert.equal(p.values.mirror, true);
    assert.equal(h.status.textContent, 'Saved'); assert.equal(h.status.className, 'state ok');
    assert.ok(Object.values(f.controls).every(c => !c.disabled));
  } finally { h.dispose(); }
});
test('the same saver reports failure and always re-enables settings controls', async () => {
  const p = plugin(), f = form(p), h = await createPluginSettingsHarness({ plugin: p, request: async () => { throw new Error('fixture refusal'); } });
  try {
    f.controls.scale.value = '2.5';
    await assert.rejects(h.save(f, f.controls.scale), /fixture refusal/);
    assert.equal(h.status.textContent, 'Save failed'); assert.equal(h.status.className, 'state err');
    assert.ok(Object.values(f.controls).every(c => !c.disabled));
  } finally { h.dispose(); }
});
test('recording reader source question identifies the actual implementation', async () => {
  const file = recordingReaderSource();
  assert.equal((await import(pathToFileURL(file).href)).readHandsRecording, readHandsRecording);
  assert.match(await fs.readFile(file, 'utf8'), /export function readHandsRecording\(/);
});
