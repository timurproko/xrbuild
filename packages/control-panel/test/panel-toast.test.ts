import assert from 'node:assert/strict';
import test from 'node:test';
import { notifyPanel, setPanelNotifier, type PanelToast } from '../src/plugin-service.ts';

test('core and plugins raise toasts through one validated path', () => {
  const sent: PanelToast[] = [];
  setPanelNotifier(toast => sent.push(toast));
  try {
    notifyPanel({ title: 'SOMA hand mesh', message: 'GPU runtime installed', tone: 'ok', id: 'soma', actions: [{ label: 'Open Hands', href: '/hands/' }, { label: 'Elsewhere', href: 'https://example.invalid' }] });
    notifyPanel({ title: '' });
    notifyPanel({ title: 'x'.repeat(500), tone: 'loud' as never });
    assert.deepEqual(sent[0], { title: 'SOMA hand mesh', message: 'GPU runtime installed', tone: 'ok', id: 'soma', actions: [{ label: 'Open Hands', href: '/hands/' }] }, 'only panel links are allowed as actions');
    assert.equal(sent.length, 2, 'a toast without a title is dropped');
    assert.equal(sent[1].title.length, 120); assert.equal(sent[1].tone, 'info', 'unknown tones fall back to info');
  } finally { setPanelNotifier(null); }
});

test('toasts stay in front of the overlay scrollbars and other top-layer elements', async () => {
  const { readFile } = await import('node:fs/promises');
  const toastSource = await readFile(new URL('../ui/toast.js', import.meta.url), 'utf8');
  const scrollbarSource = await readFile(new URL('../ui/scrollbars.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../ui/design-system.css', import.meta.url), 'utf8');
  assert.match(css, /\.xrb-toasts \{ position: fixed; inset: auto 16px calc\(var\(--xrb-bottom-reserve, 0px\) \+ 12px\) auto;/, 'toasts sit above the status bar');
  assert.match(scrollbarSource, /showPopover\(\);[^\n]*\n[^\n]*\n\s*doc\.dispatchEvent\(new win\.Event\('xrb-layer-open'\)\)/, 'a new scrollbar layer announces itself');
  assert.match(toastSource, /doc\.addEventListener\('xrb-layer-open', show\)/, 'the toasts move back to the front');
  assert.match(toastSource, /if \(!layer\.childElementCount\) layer\.xrbRaise\?\.\(\);/, 'a first toast is raised above every open layer');
});
