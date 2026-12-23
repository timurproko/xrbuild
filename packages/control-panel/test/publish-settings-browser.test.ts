import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Publish shows the same Settings card as Run and Build, keeps the selected tab and expansion, and never moves Run fields to its top row', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
    // What each surface shows of Settings: its tabs, the section values that come from the Run platform, the one presets icon.
    const card = () => evaluate(`(()=>{const c=document.querySelector('.component-settings-card');return {
      tabs:[...c.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t=>t.dataset.tab), collapsed:c.hasAttribute('data-collapsed'),
      selected:c.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab, presets:c.querySelectorAll('.settings-owner-heading [data-presets-button]').length,
      app:c.nextElementSibling.matches('.app-settings-card') && !!c.nextElementSibling.querySelector('[data-settings-library]')?.getClientRects().length,
      display:c.querySelector('[name="display"]')?.value ?? null, topRun:['display','inputs','fullscreen','perspective'].filter(n=>document.querySelector('#settings [name="'+n+'"]')) };})()`);
    await until(`!!document.querySelector('.component-settings-card [data-presets-button]')`);
    const run = await card() as any;
    assert.equal(run.app, true, 'the App card follows Settings and exposes library controls');
    assert.equal(run.tabs.includes('app'), false);
    for (const [surface, collapsed] of [['display', true], ['build', false]] as const) {
      await evaluate(`(()=>{const card=document.querySelector('.component-settings-card');if(card.hasAttribute('data-collapsed')!==${collapsed})card.querySelector('[data-collapse]').click();card.querySelector('[data-tab="mouse"]').click();})()`);
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected')==='true' && !!document.querySelector('.component-settings-card [data-presets-button]')`);
      assert.deepEqual(await card(), { ...run, collapsed, selected: 'mouse' }, `Publish after ${surface}: the same Settings, tab and expansion`);
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected')==='true' && !!document.querySelector('.component-settings-card [data-presets-button]')`);
      assert.deepEqual(await card(), { ...run, collapsed, selected: 'mouse' }, `${surface}: the same Settings, tab and expansion`);
    }
    assert.deepEqual(run.topRun, [], 'Run fields are in General, never in a top row');
  });
});
