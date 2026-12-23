// Intent (design-system composites part): a declared boolean setting draws as an On/Off switch on every surface, the
// progress dialog keeps one button order whatever its state, every dialog shell has its corner close button, and each
// gallery state of the composites draws. Runs in a real browser against the design gallery's composites preview.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

const skip = !process.env.XRB_TEST_BROWSER;

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'composites' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
const open = ({ navigate }: Browser, base: string, state: string) => navigate(`${base}/design-system/react-composites.html?state=${state}`, "document.documentElement.dataset.fixtureReady === 'true'");

test('every composites gallery state draws without an error', { skip, timeout: 120000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    for (const state of ['dialogs', 'progress', 'fields', 'drawn', 'menus', 'empty', 'names']) {
      await open(browser, base, state);
      assert.equal(await browser.evaluate(`document.querySelector('#case-error').hidden`), true, state);
      assert.equal(await browser.evaluate(`document.querySelector('#composites-case').childElementCount > 0`), true, state);
    }
  });
});

test('a boolean setting is a switch that names On and Off on the React and the drawn surface', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    for (const state of ['fields', 'drawn']) {
      await open(browser, base, state);
      assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('input[name^=gallery-][type=checkbox]')].map(box => [box.name, box.checked, box.disabled])`),
        [['gallery-enabled', true, false], ['gallery-off', false, false], ['gallery-locked', true, true]], state);
      const text = await browser.evaluate(`document.querySelector('input[name=gallery-enabled]').parentElement.textContent`);
      assert.match(text, /Off/, `${state}: the switch names its Off side`);
      assert.match(text, /On/, `${state}: the switch names its On side`);
    }
  });
});

test('the progress dialog orders its buttons Cancel, Retry, Restart, Close in every state', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'progress');
    const order = await browser.evaluate(`[...document.querySelectorAll('[data-case-row]')].map(row => [row.dataset.caseRow, [...row.querySelectorAll('.ask-buttons button')].map(b => b.textContent + (b.hidden ? '(hidden)' : ''))])`);
    const buttons = (retry: boolean, restart: boolean, running = false) => [`Cancel${running ? '' : '(hidden)'}`, `Retry${retry ? '' : '(hidden)'}`, `Restart${restart ? '' : '(hidden)'}`, 'Close'];
    assert.deepEqual(order, [['running', buttons(false, false, true)], ['done', buttons(false, false)], ['failed', buttons(true, false)], ['restart', buttons(false, true)]]);
    // Only a running job hides its finished-state buttons; the stylesheet blanks them while a dialog is building.
    const shown = await browser.evaluate(`[...document.querySelectorAll('[data-case-row]')].map(row => [row.dataset.caseRow, [...row.querySelectorAll('.ask-buttons button')].filter(b => getComputedStyle(b).visibility === 'visible' && !b.hidden).map(b => b.textContent)])`);
    assert.deepEqual(shown, [['running', ['Cancel']], ['done', ['Close']], ['failed', ['Retry', 'Close']], ['restart', ['Restart', 'Close']]]);
    assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('[data-case-row] .xrb-progress-status-icon')].map(icon => icon.dataset.state)`), ['running', 'done', 'failed', 'done']);
  });
});

test('each dialog shell draws one corner close button', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'dialogs');
    assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('dialog')].map(d => [d.getAttribute('aria-label'), d.querySelectorAll('.xrb-dialog-close').length, d.querySelectorAll('.xrb-dialog-close-corner').length])`),
      [['Dialog', 1, 1], ['Form dialog', 1, 1], ['Setup header', 2, 0], ['Session closed', 0, 0]]);
    assert.equal(await browser.evaluate(`!!document.querySelector('dialog[aria-label="Form dialog"] .xrb-dialog-close svg')`), true, 'the app icon script draws the form dialog close icon');
  });
});

test('ticking Autoclose in one progress dialog ticks it in the others', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'progress');
    const boxes = `[...document.querySelectorAll('.ask-buttons input[type=checkbox]')].map(box => box.checked)`;
    assert.deepEqual(await browser.evaluate(boxes), [false, false, false, false]);
    await browser.evaluate(`document.querySelectorAll('.ask-buttons input[type=checkbox]')[0].click()`);
    assert.deepEqual(await browser.evaluate(boxes), [true, true, true, true]);
  });
});

test('a checked menu row reads differently from an unchecked one, as in the Plugins sort menu', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'menus');
    const colour = (label: string) => `getComputedStyle([...document.querySelectorAll('[role=menuitemradio]')].find(row => row.textContent === '${label}')).color`;
    const [checked, unchecked] = [await browser.evaluate(colour('Sorted by name')), await browser.evaluate(colour('Sorted by date'))];
    assert.notEqual(checked, unchecked);
  });
});
