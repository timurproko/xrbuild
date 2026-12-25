import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageChecklistHtml } from '../ui/features/console/package-setup.js';

test('manual checklist prerequisites retain package-specific instructions without promising a future install action', () => {
  const directory = 'config/plugins/platform-headset/signing/com.example.app/';
  const html = packageChecklistHtml({ state: 'setup-required', steps: [{ id: 'signing', label: 'App signing identity', state: 'missing', installable: false,
    detail: `Manually provision ${directory} with android.keystore + secret.json.` }] });
  assert.ok(html.includes(directory), 'the opened checklist must show the expected directory, not only the Setup button tooltip');
  assert.match(html, /Manually provision/);
  assert.match(html, /disabled data-tooltip="Follow the instructions shown for this prerequisite"/);
  assert.doesNotMatch(html, /arrives in a later step|data-package-install=/);
});

test('installable checklist prerequisites retain their explicit Install action', () => {
  const html = packageChecklistHtml({ steps: [{ id: 'tool', label: 'Tool', state: 'missing', installable: true }] });
  assert.match(html, /data-package-install="tool"/);
  assert.doesNotMatch(html, /Follow the instructions shown/);
});
