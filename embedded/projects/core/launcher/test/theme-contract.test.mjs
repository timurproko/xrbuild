import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { uiKitTheme } from '../src/theme.ts';

test('Launcher binds its actual default to the component-settings declaration contract', async () => {
  const launcher = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
  assert.deepEqual(uiKitTheme, { defaultTheme: 'accent' });
  assert.deepEqual(launcher.componentLibraries, { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: uiKitTheme.defaultTheme } } });
});
