// Intent (design-system composites part): a declared boolean setting draws as an On/Off switch on every surface, the
// progress dialog keeps one button order whatever its state, every dialog shell has its corner close button, and each
// gallery state of the composites draws. Runs in a real browser against the design library's component pages.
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
const open = ({ navigate }: Browser, base: string, page: string) => navigate(`${base}/design?page=${page}`, "!!document.querySelector('.design-page') && !document.querySelector('[data-page-pending]')");

test('every composite page draws its variants without an error', { skip, timeout: 120000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    for (const page of ['dialog', 'progress-dialog', 'setting-field', 'menu', 'empty', 'name-editor']) {
      await open(browser, base, page);
      assert.equal(await browser.evaluate(`!!document.querySelector('[data-page-error]')`), false, page);
      assert.equal(await browser.evaluate(`document.querySelectorAll('.design-tile').length > 0`), true, page);
    }
  });
});

test('a boolean setting is a switch that names On and Off on the component and the drawn surface', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'setting-field');
    for (const name of ['gallery-enabled', 'gallery-drawn-enabled']) {
      assert.deepEqual(await browser.evaluate(`(box => [box.type, box.checked, box.disabled])(document.querySelector('input[name=${name}]'))`), ['checkbox', true, false], name);
      const text = await browser.evaluate(`document.querySelector('input[name=${name}]').parentElement.textContent`);
      assert.match(text, /Off/, `${name}: the switch names its Off side`);
      assert.match(text, /On/, `${name}: the switch names its On side`);
    }
  });
});

test('the progress dialog orders its buttons Cancel, Retry, Restart, Close in every state', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'progress-dialog');
    const order = await browser.evaluate(`['Running', 'Done', 'Failed', 'Restart'].map(label => [document.querySelector('dialog[aria-label=' + label + ']')]).map(([row]) => [row.getAttribute('aria-label').toLowerCase(), [...row.querySelectorAll('.ask-buttons button')].map(b => b.textContent + (b.hidden ? '(hidden)' : ''))])`);
    const buttons = (retry: boolean, restart: boolean, running = false) => [`Cancel${running ? '' : '(hidden)'}`, `Retry${retry ? '' : '(hidden)'}`, `Restart${restart ? '' : '(hidden)'}`, 'Close'];
    assert.deepEqual(order, [['running', buttons(false, false, true)], ['done', buttons(false, false)], ['failed', buttons(true, false)], ['restart', buttons(false, true)]]);
    // Only a running job hides its finished-state buttons; the stylesheet blanks them while a dialog is building.
    const shown = await browser.evaluate(`['Running', 'Done', 'Failed', 'Restart'].map(label => [document.querySelector('dialog[aria-label=' + label + ']')]).map(([row]) => [row.getAttribute('aria-label').toLowerCase(), [...row.querySelectorAll('.ask-buttons button')].filter(b => getComputedStyle(b).visibility === 'visible' && !b.hidden).map(b => b.textContent)])`);
    assert.deepEqual(shown, [['running', ['Cancel']], ['done', ['Close']], ['failed', ['Retry', 'Close']], ['restart', ['Restart', 'Close']]]);
    assert.deepEqual(await browser.evaluate(`['Running', 'Done', 'Failed', 'Restart'].map(label => document.querySelector('dialog[aria-label=' + label + '] .ds-progress-status-icon')).map(icon => icon.dataset.state)`), ['running', 'done', 'failed', 'done']);
  });
});

test('each dialog shell draws one corner close button', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const closes = `[...document.querySelectorAll('.design-tile-body dialog[aria-label]')].map(d => [d.getAttribute('aria-label'), d.querySelectorAll('.ds-dialog-close').length, d.querySelectorAll('.ds-dialog-close-corner').length])`;
    await open(browser, base, 'dialog');
    assert.deepEqual(await browser.evaluate(closes), [['form dialog', 1, 1], ['confirm dialog', 1, 1], ['long-title dialog', 1, 1], ['danger dialog', 1, 1], ['busy dialog', 1, 1]]);
    await open(browser, base, 'progress-dialog');
    assert.deepEqual((await browser.evaluate(closes) as unknown[][]).slice(-1), [['Status header', 2, 0]]);
    await open(browser, base, 'dialog');
    assert.equal(await browser.evaluate(`!!document.querySelector('dialog[aria-label="form dialog"] .ds-dialog-close svg')`), true, 'the frame draws its shared close icon');
  });
});

test('ticking Autoclose in one progress dialog ticks it in the others', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'progress-dialog');
    const boxes = `[...document.querySelectorAll('.ask-buttons input[type=checkbox]')].map(box => box.checked)`;
    const count = (await browser.evaluate(boxes) as boolean[]).length;
    assert.ok(count > 1, 'the page draws several dialogs with an Autoclose box');
    assert.deepEqual(await browser.evaluate(boxes), Array(count).fill(false));
    await browser.evaluate(`document.querySelectorAll('.ask-buttons input[type=checkbox]')[0].click()`);
    assert.deepEqual(await browser.evaluate(boxes), Array(count).fill(true));
  });
});

test('a checked menu row reads differently from an unchecked one, as in the Plugins sort menu', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    await open(browser, base, 'menu');
    const colour = (label: string) => `getComputedStyle([...document.querySelectorAll('[role=menuitemradio]')].find(row => row.textContent === '${label}')).color`;
    const [checked, unchecked] = [await browser.evaluate(colour('Sorted by name')), await browser.evaluate(colour('Sorted by date'))];
    assert.notEqual(checked, unchecked);
  });
});
