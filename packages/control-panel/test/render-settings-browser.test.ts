import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

test('Render shows actual inherited values, matches presets, and restores sparse settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: 45_000 }, async t => {
  const f = await componentSettingsFixture(t, { launcher: { renderingDefaults: { antialias: 'msaa-2', ambientOcclusion: 'half', renderScale: 1 } } });
  await withBrowser(async ({ navigate, evaluate }) => {
    const go = async (id: string) => {
      await navigate(f.server.url, '!!document.querySelector("nav .proj")');
      await evaluate(`{const row=[...document.querySelectorAll('nav .proj')].find(e=>e.textContent.trim()===${JSON.stringify(id)}); row.click()}`);
      await evaluate(`document.querySelector('#settings-tab-render')?.click()`);
    };
    const labels = () => evaluate(`[...document.querySelectorAll('.rendering-settings-group .dropdown-btn .xrb-option-label')].map(e=>e.textContent.trim())`);
    const expect = async (values: string[]) => {
      for (let i = 0; i < 80; i++) { if (JSON.stringify(await labels()) === JSON.stringify(values)) return; await sleep(50); }
      assert.deepEqual(await labels(), values);
    };
    const pick = async (field: string, value: string) => {
      await evaluate(`document.querySelector('[name="rendering.${field}"]').closest('.dropdown').querySelector('button').click()`);
      return evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(value)})?.click()`);
    };
    const persisted = async (check: (m: any) => boolean) => {
      for (let i = 0; i < 80; i++) { if (check((await f.get()).manifest)) return; await sleep(50); }
      assert.fail('Manifest never reached the expected Render state');
    };
    await go('launcher');
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(m => m.rendering === undefined && m.renderingPreset === undefined);
    await pick('ambientOcclusion', 'Off');
    await expect(['Custom', 'Off', 'MSAA 2x', '100%']);
    await persisted(m => m.rendering?.ambientOcclusion === 'off');
    await go('launcher');
    await expect(['Custom', 'Off', 'MSAA 2x', '100%']);
    await evaluate(`document.querySelector('[name="rendering.quality"]').closest('.dropdown').querySelector('button').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o=>o.textContent.trim())`), ['Low', 'Medium', 'High']);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()==='Medium').click()`);
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(m => m.renderingPreset === 'medium' && m.rendering === undefined);
    await pick('quality', 'High');
    await expect(['High', 'Full', 'MSAA 4x', '125%']);
    await persisted(m => m.renderingPreset === 'high' && m.rendering === undefined);
    await evaluate(`document.querySelector('[data-reset-rendering]').click()`);
    await expect(['Medium', 'Half', 'MSAA 2x', '100%']);
    await persisted(m => m.renderingPreset === undefined && m.rendering === undefined);
    await go('plain');
    await expect(['Custom', 'Not reported', 'Not reported', 'Not reported']);
  });
});
