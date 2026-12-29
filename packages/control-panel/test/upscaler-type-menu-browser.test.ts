import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// Intent: the requested running Type menu always offers only Linear and FSR1, with FSR1 selected when no Type was saved.
test('the running Upscaler Type menu offers Linear and FSR1 for either selection', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000,
}, async t => {
  const { server } = await componentSettingsFixture(t, { launcher: {
    rendering: { upscale: '75', renderScale: 0.75, antialias: 'auto', ambientOcclusion: 'off', eyeWidth: 'panel' },
  } });
  const idle = server.panel.runner.state();
  const run = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  Reflect.set(server.panel.runner, 's', run);
  try {
    const proof = process.env.XRB_PROOF_DIR;
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
      const button = `document.querySelector('[name="rendering.upscaler"]')?.closest('.dropdown')?.querySelector('button')`;
      const label = `${button}?.querySelector('.ds-option-label')?.textContent.trim()`;
      const resolution = `document.querySelector('[name="rendering.upscale"]')?.closest('.dropdown')?.querySelector('.ds-option-label')?.textContent.trim()`;
      const options = `[...document.querySelectorAll('.dropdown-list [role="option"]')]`;
      const waitFor = async (condition: string) => {
        const ready = await evaluate(`new Promise(resolve => {
          const done = () => { if (${condition}) { observer.disconnect(); clearTimeout(timeout); resolve(true); } };
          const observer = new MutationObserver(done);
          const timeout = setTimeout(() => { observer.disconnect(); resolve(false); }, 8000);
          observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
          done();
        })`);
        assert.ok(ready, `Render tab did not reach: ${condition}`);
      };
      const openType = async () => {
        await evaluate(`${button}.click()`);
        await waitFor(`${button}?.getAttribute('aria-expanded') === 'true' && ${options}.length > 0`);
        return evaluate(`${options}.map(option => option.querySelector('.ds-option-label').textContent.trim())`);
      };
      const pick = async (value: string) => {
        await evaluate(`${options}.find(option => option.querySelector('.ds-option-label').textContent.trim() === ${JSON.stringify(value)}).click()`);
        await waitFor(`${label} === ${JSON.stringify(value)} && !${button}.disabled`);
      };
      const capture = async (name: string) => {
        if (!proof) return;
        await mkdir(proof, { recursive: true });
        const clip = await evaluate(`(() => {
          const box = document.querySelector('.upscaler-settings').getBoundingClientRect();
          return { x: Math.floor(box.left + scrollX - 10), y: Math.floor(box.top + scrollY - 6),
            width: Math.ceil(box.width + 20), height: Math.ceil(box.height + 146), scale: 1 };
        })()`);
        const picture = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
        await writeFile(path.join(proof, `upscaler-type-menu-${name}.png`), Buffer.from(picture.data, 'base64'));
      };
      await navigate(server.url, '!!document.querySelector(\'[data-id="launcher"]\')');
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await waitFor(`!!document.querySelector('#settings-tab-render')`);
      await evaluate(`document.querySelector('#settings-tab-render').click()`);
      await waitFor(`!!document.querySelector('[data-run-locked]') && ${label} === 'FSR1' && !${button}.disabled`);
      assert.equal(await evaluate(resolution), '75%');
      // A pending scroll event can close the floating menu even when the button is already in view.
      await evaluate(`(async () => {
        await document.fonts.ready;
        document.querySelector('.upscaler-settings').scrollIntoView({ block: 'center', behavior: 'instant' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })()`);
      const fsr1 = await openType();
      await capture('fsr1');
      await pick('Linear');
      const linear = await openType();
      await capture('linear');
      await pick('FSR1');
      const resolutionAfter = await evaluate(resolution);
      t.diagnostic(JSON.stringify({ fsr1, linear, resolutionAfter }));
      assert.deepEqual({ fsr1, linear, resolutionAfter }, { fsr1: ['Linear', 'FSR1'], linear: ['Linear', 'FSR1'], resolutionAfter: '75%' });
    });
  } finally {
    Reflect.set(server.panel.runner, 's', idle);
  }
});
