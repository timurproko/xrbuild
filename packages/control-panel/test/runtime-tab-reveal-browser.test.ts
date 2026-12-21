import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

test('The Runtime title stays in place and the tabs reveal from left to right on collapse', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await motion('no-preference');
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('.settings-section-tabs [data-tab="render"]')`);
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs #settings-tab-general').textContent.trim()`), 'Runtime', 'the camera and launch controls belong to the Runtime tab');
    const result = await evaluate(`(async () => {
      await document.fonts.ready;
      const heading = document.querySelector('.component-settings-card .settings-owner-heading');
      const toggle = heading.querySelector('[data-collapse="settings"]');
      const strip = heading.querySelector('.settings-section-tabs');
      const [runtime, mouse] = strip.querySelectorAll('[role="tab"]');
      const render = strip.querySelector('[data-tab="render"]');
      heading.scrollIntoView({ block: 'center', behavior: 'instant' });
      const origin = label => {
        const range = new Range(); range.selectNodeContents(label);
        const { x, y } = range.getBoundingClientRect(), row = heading.getBoundingClientRect();
        return [x - row.x, y - row.y];
      };
      const stacked = origin(heading.querySelector('h2'));
      toggle.click();
      const folded = origin(runtime);
      const animation = strip.getAnimations()[0];
      if (!animation) return { stacked, folded, phases: [] };

      // Sample actual hit regions at a fixed animation phase, independent of browser scheduling.
      animation.pause();
      const duration = animation.effect.getTiming().duration;
      const visible = tab => {
        const rect = tab.getBoundingClientRect();
        return tab.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      };
      const phases = [0, 0.125, 0.25, 0.5, 0.75, 1].map(fraction => {
        animation.currentTime = fraction * duration;
        return [runtime, mouse, render].map(visible);
      });
      return { stacked, folded, phases };
    })()`);
    assert.deepEqual(result.folded, result.stacked, 'Runtime text starts at the same pixel in either header');
    assert.deepEqual(result.phases[0], [true, false, false], 'the Runtime label is already visible at the start');
    assert.ok(result.phases.some(([runtime, mouse, render]: boolean[]) => runtime && mouse && !render), 'the left tab appears ahead of the right tab');
    assert.deepEqual(result.phases.at(-1), [true, true, true], 'all tabs are visible at the end');

    await motion('reduce');
    assert.deepEqual(await evaluate(`(() => {
      const toggle = document.querySelector('[data-collapse="settings"]');
      toggle.click(); toggle.click();
      const strip = document.querySelector('.settings-section-tabs');
      return { shown: !strip.hidden && strip.getBoundingClientRect().width > 0, animations: strip.getAnimations().length };
    })()`), { shown: true, animations: 0 }, 'reduced motion shows the tab row immediately');
  });
});

test('expanded settings name Hands first and label Runtime after reordering', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const url = `${server.url}?project=launcher`;
    await navigate(url, `!!document.querySelector('.settings-section-tabs [data-tab="hands"]')`);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click();
      document.querySelector('.settings-section-tabs [data-tab="hands"]').focus()`);
    for (let move = 0; move < 2; move++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    }
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].slice(0, 2).map(tab => tab.dataset.tab)`), ['hands', 'general']);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    const headings = () => evaluate(`(() => {
      const card = document.querySelector('.component-settings-card');
      const groups = [...card.querySelectorAll('#settings-sections > [data-settings-section]')].slice(0, 2);
      return { title: card.querySelector('#component-settings-title').textContent,
        sections: groups.map(group => [group.dataset.settingsSection, group.querySelector('h2')?.textContent ?? null]),
        adjustInHeader: !!card.querySelector('.settings-owner-heading [aria-label="Adjust Hands"]') };
    })()`);
    const expected = { title: 'Hands', sections: [['hands', null], ['general', 'Runtime']], adjustInHeader: true };
    assert.deepEqual(await headings(), expected);
    await navigate(url, `!!document.querySelector('.settings-section-tabs [data-tab="hands"]')`);
    assert.deepEqual(await headings(), expected, 'a reload keeps the headings and their order');
    t.diagnostic('Chrome showed Hands as the card title, Runtime as the next section heading, and the Adjust Hands button in the header.');
    if (process.env.XRB_PROOF_DIR) {
      await evaluate(`(async () => { await document.fonts.ready; document.querySelector('.component-settings-card').scrollIntoView({ block: 'center', behavior: 'instant' }); })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      await writeFile(path.join(process.env.XRB_PROOF_DIR, 'expanded-settings.png'), Buffer.from(data, 'base64'));
    }
  });
});
