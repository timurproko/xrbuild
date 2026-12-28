import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsRead } from './run-settings.client.ts';

// The requested settings behavior keeps the first section's title and uses a pointing cursor on tabs.
test('Application follows reordered tabs and settings tabs use a pointing cursor', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { launcher: {
    appSettings: [
      { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
      { id: 'music', label: 'Music', type: 'toggle', default: true },
    ],
    appSettingSections: [{ label: 'Sound', settings: ['music'] }],
  } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const until = async (expression: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(expression);
    };
    // Each panel redraw remounts the settings form; the first paint from the preloaded platform previews is followed by
    // the authoritative one. Keyboard and drag checks start once the form has stayed the same for a while.
    const settled = async () => {
      for (let i = 0; i < 20; i++) {
        await evaluate(`void (window.__settingsForm = document.querySelector('#component-settings'))`);
        await sleep(500);
        if (await evaluate(`window.__settingsForm === document.querySelector('#component-settings') && window.__settingsForm.isConnected`)) return;
      }
      assert.fail('the settings form kept remounting');
    };
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`document.body?.hasAttribute('data-panel-loaded') && ${runSettingsRead('launcher')} && !!document.querySelector('.app-settings-card [name="appSettings.music"]')`);
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    await until(`!!document.querySelector('.app-section-tabs [data-tab="own-sound"]')`);
    await settled();
    await evaluate(`document.querySelector('.app-section-tabs [data-tab="own-sound"]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 1 });
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.app-section-tabs [role="tab"]')].map(tab => tab.textContent)`), ['Sound', 'App', 'UI Kit', 'AI']);
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    const cursors = await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"], .app-section-tabs [role="tab"]')].map(tab => [tab.textContent.trim(), getComputedStyle(tab).cursor])`);
    assert.ok(cursors.length >= 5);
    assert.deepEqual(cursors.map(([, cursor]: [string, string]) => cursor), cursors.map(() => 'pointer'));
    await settled();
    const dragging = await evaluate(`(async () => {
      const tab = document.querySelector('.app-section-tabs [data-tab="own-sound"]');
      const dataTransfer = new DataTransfer();
      tab.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const cursor = getComputedStyle(tab).cursor;
      tab.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
      return { connected: tab.isConnected, cursor, afterDrag: getComputedStyle(tab).cursor };
    })()`);
    assert.deepEqual(dragging, { connected: true, cursor: 'grabbing', afterDrag: 'pointer' });
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#app-settings-title').textContent`), 'Sound');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#app-sections > [data-app-section]')].map(section => [section.dataset.appSection, [...section.querySelectorAll(':scope > h3')].filter(heading => getComputedStyle(heading).display !== 'none').map(heading => heading.textContent)])`), [['own-sound', []], ['general', ['App']], ['library-bundled-ui-kit', ['UI Kit']], ['ai', ['AI']]]);
    if (process.env.XRB_PROOF_DIR) {
      await evaluate(`document.querySelector('.app-settings-card').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      await writeFile(path.join(process.env.XRB_PROOF_DIR, 'app-reordered.png'), Buffer.from(data, 'base64'));
    }
  });
});
