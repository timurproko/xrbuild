import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// The settings request extends Runtime's existing fold reveal to Application without changing Runtime.
test('Runtime and Application keep the leading label steady and share the collapse reveal', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { launcher: {
    appSettings: [
      { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
      { id: 'music', label: 'Music', type: 'toggle', default: true },
    ],
    appSettingSections: [{ label: 'Sound', settings: ['music'] }],
  } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    const motion = (value: string) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    await motion('no-preference');
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    const groups = [['settings', 'Other'], ['app', 'App']] as const;
    const results = [];
    for (const [key, label] of groups) {
      const result = await evaluate(`(async () => {
      await document.fonts.ready;
      const toggle = document.querySelector('[data-collapse="${key}"]');
      const heading = toggle.closest('[data-collapse-heading]');
      const strip = heading.querySelector('[role="tablist"]');
      const tabs = [...strip.querySelectorAll('[role="tab"]')];
      const [first, next] = tabs, last = tabs.at(-1);
      heading.scrollIntoView({ block: 'center', behavior: 'instant' });
      const origin = label => {
        const range = new Range(); range.selectNodeContents(label);
        const { x, y } = range.getBoundingClientRect(), row = heading.getBoundingClientRect();
        return [x - row.x, y - row.y];
      };
      const stacked = origin(heading.querySelector('h2'));
      toggle.click();
      const folded = origin(first);
      const animation = strip.getAnimations().find(a => a.effect.getKeyframes().some(frame => frame.clipPath));
      if (!animation) return { label: first.textContent.trim(), stacked, folded, phases: [] };

      // Sample actual hit regions at a fixed animation phase, independent of browser scheduling.
      animation.pause();
      const { duration, easing } = animation.effect.getTiming();
      const visible = tab => {
        const rect = tab.getBoundingClientRect();
        return tab.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      };
      const phases = [0, 0.125, 0.25, 0.5, 0.75, 1].map(fraction => {
        animation.currentTime = fraction * duration;
        return [first, next, last].map(visible);
      });
      toggle.click();
      return { label: first.textContent.trim(), stacked, folded, phases, duration, easing, expanded: strip.hidden, cancelled: animation.playState === 'idle' };
    })()`);
      assert.equal(result.label, label);
      assert.deepEqual(result.folded, result.stacked, `${label} text starts at the same pixel in either header`);
      assert.deepEqual(result.phases[0], [true, false, false], `${label} is the only visible tab at the start`);
      assert.ok(result.phases.some(([first, next, last]: boolean[]) => first && next && !last), `${label}: the left tab appears ahead of the right tab`);
      assert.deepEqual(result.phases.at(-1), [true, true, true], `${label}: all tabs are visible at the end`);
      assert.equal(result.expanded && result.cancelled, true, `${label}: expanding cancels the tab wipe`);
      results.push({ duration: result.duration, easing: result.easing });
    }
    assert.deepEqual(results[1], results[0], 'the two reveals use the same timing');

    await motion('reduce');
    for (const [key, label] of groups) {
      assert.deepEqual(await evaluate(`(() => {
        const toggle = document.querySelector('[data-collapse="${key}"]');
        toggle.click();
        const strip = toggle.closest('[data-collapse-heading]').querySelector('[role="tablist"]');
        return { shown: !strip.hidden && strip.getBoundingClientRect().width > 0, animations: strip.getAnimations().length };
      })()`), { shown: true, animations: 0 }, `${label}: reduced motion shows the tab row immediately`);
    }
  });
});

test('expanded settings name Hands first and label Runtime after reordering', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const url = `${server.url}?project=launcher`;
    await navigate(url, `!!document.querySelector('.settings-section-tabs [data-tab="hands"]')`);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click();
      document.querySelector('.settings-section-tabs [data-tab="hands"]').focus()`);
    for (let move = 0; move < 3; move++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    }
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].slice(0, 3).map(tab => tab.dataset.tab)`), ['hands', 'main', 'general']);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    const headings = () => evaluate(`(() => {
      const card = document.querySelector('.component-settings-card');
      const groups = [...card.querySelectorAll('#settings-sections > [data-settings-section]')].slice(0, 2);
      return { title: card.querySelector('#component-settings-title').textContent,
        sections: groups.map(group => [group.dataset.settingsSection, group.querySelector('h2')?.textContent ?? null]),
        adjustInHeader: !!card.querySelector('.settings-owner-heading [aria-label="Adjust Hands"]') };
    })()`);
    const expected = { title: 'Hands', sections: [['hands', null], ['main', 'Other']], adjustInHeader: true };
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
