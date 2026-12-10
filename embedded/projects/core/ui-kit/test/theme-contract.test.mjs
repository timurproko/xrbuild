import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { uiKitTheme } from '../src/theme.ts';
import { uiKitThemeChoices } from '@app/runtime/ui';

test('UI Kit theme implementation and declarations fulfill the component-settings contract', async () => {
  const kit = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
  assert.deepEqual(uiKitTheme, { defaultTheme: 'accent', accentColor: '#4a7dff' });
  assert.deepEqual(kit.componentLibrary, { parameters: {
    theme: { type: 'choice', label: 'Theme', options: uiKitThemeChoices, default: uiKitTheme.defaultTheme },
    accentColor: { type: 'color', label: 'Color', default: uiKitTheme.accentColor, when: { theme: 'accent' } },
  } });
  assert.deepEqual(kit.componentLibraries, { 'bundled:ui-kit': { props: { theme: 'theme', accentColor: 'accentColor' }, defaults: { theme: uiKitTheme.defaultTheme, accentColor: uiKitTheme.accentColor } } });
  assert.deepEqual(uiKitThemeChoices.map(c => [c.value, c.label]), [['accent', 'Default'], ['default', 'Classic'], ['glass', 'Glass'], ['hardware', 'Hardware']]);
});
