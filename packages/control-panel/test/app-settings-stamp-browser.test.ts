import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appSettingsDocument, renderingDocument } from '@app/runtime';
import { withBrowser } from './browser-fixture.ts';

test('App setting stamps preserve standards mode and quoted head attributes', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  await withBrowser(async ({ navigate, evaluate }) => {
    const omitted = '<!doctype html><title>Fixture</title><p>Fixture</p>';
    const quoted = '<!-- leading comment with <head> -->\n<!doctype html><html lang="en"><head data-test="a>b"><title>Fixture</title></head><body><p>Fixture</p></body></html>';
    for (const [html, attribute] of [[omitted, null], [quoted, 'a>b']] as const) {
      const page = appSettingsDocument(renderingDocument(html, { quality: 'high', ambientOcclusion: 'off', renderScale: 1 }), { music: false });
      await navigate(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`, `document.querySelector('p')?.textContent === 'Fixture'`);
      assert.deepEqual(await evaluate(`[document.compatMode, document.head.getAttribute('data-test'), globalThis.__APP_SETTINGS__, globalThis.__APP_RENDERING__]`), ['CSS1Compat', attribute, { music: false }, { quality: 'high', ambientOcclusion: 'off', renderScale: 1 }]);
    }
  });
});
