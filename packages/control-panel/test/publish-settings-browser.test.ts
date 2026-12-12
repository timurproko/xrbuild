import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Publish has no settings card and returning to Run or Build restores the selected tab and expansion', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  f.server.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '', deployedSlug: 'launcher' }), publish: async () => { throw new Error('No publishing in UI fixture'); } } as any }], problems: [] } as any;
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(expression);
    };
    await navigate(f.server.url, `!!document.querySelector('button.proj')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('.settings-section-tabs [data-tab="mouse"]') && !!document.querySelector('[data-surface="publish"]')`);
    for (const [surface, collapsed] of [['display', true], ['build', false]] as const) {
      await evaluate(`(()=>{const card=document.querySelector('.component-settings-card');if(card.hasAttribute('data-collapsed')!==${collapsed})card.querySelector('[data-collapse]').click();card.querySelector('[data-tab="mouse"]').click();})()`);
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected')==='true' && !document.querySelector('.component-settings-card')`);
      assert.equal(await evaluate(`!!document.querySelector('#component-settings,#component-settings-title,.settings-section-tabs,[data-controller-presets]')`), false, 'no tabs, header, presets icon or empty settings card on Publish');
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected')==='true' && !!document.querySelector('.component-settings-card')`);
      assert.equal(await evaluate(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed')`), collapsed);
      assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]').dataset.tab`), 'mouse', 'Publish never replaces the remembered settings tab');
    }
  });
});
