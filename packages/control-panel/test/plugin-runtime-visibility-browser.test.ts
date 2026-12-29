import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { writeConditionalRuntimePlugin } from './fixtures/conditional-runtime-plugin.ts';

// The compatible declaration must retain the approved switch placement and saved value without an inline field.
test('additive runtime settings show below their controller and retain the saved value while hidden', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'plugin-runtime-visible' });
  const core = path.join(root, 'core');
  await fs.mkdir(core);
  await writeConditionalRuntimePlugin(root);
  const saved = async () => JSON.parse(await fs.readFile(path.join(root, 'xrb-plugins.json'), 'utf8')).settings?.tracker;
  const port = await freePort(), panel = createServer({ repo: core, workspace: root, port });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate }) => {
    const form = 'document.querySelector("form[data-plugin-settings$=tracker]")';
    const engine = `${form}?.querySelector('[name=engine]')`;
    const button = `${engine}?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    const fallback = `${form}?.querySelector('input[type=checkbox][name=fallback]')`;
    const ready = `!!(${button}) && !(${button}).disabled`;
    const switchIs = (state: boolean | null) => `Boolean(${ready} && ((${fallback})?.checked ?? null) === ${state})`;
    const waitFor = async (condition: string, problem: string) => {
      assert.equal(await evaluate(`new Promise(resolve => {
        const finish = result => { observer.disconnect(); clearTimeout(deadline); resolve(result); };
        const update = () => { if (${condition}) finish(true); };
        const observer = new MutationObserver(update), deadline = setTimeout(() => finish(false), 8000);
        observer.observe(document.body, { childList: true, attributes: true, subtree: true });
        update();
      })`), true, problem);
    };
    const choose = async (label: string) => {
      assert.equal(await evaluate(`(() => {
        (${button}).click();
        const option = [...document.querySelectorAll('.dropdown-list [role=option]')].find(item => item.textContent.trim() === ${JSON.stringify(label)});
        if (!option) return false;
        option.click();
        return true;
      })()`), true, `${label} can be picked from the normal menu`);
    };

    await navigate(panel.url + 'settings/', ready);
    assert.equal(await evaluate(switchIs(null)), true, 'the default engine does not show a fallback');
    await choose('Accelerated');
    await waitFor(switchIs(false), 'choosing Accelerated did not reveal the off switch');
    assert.equal(await evaluate(`(() => {
      const control = (${fallback}), controller = (${engine}), advanced = (${form}).querySelector('details');
      return Boolean(controller.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)
        && Boolean(control.compareDocumentPosition(advanced) & Node.DOCUMENT_POSITION_FOLLOWING)
        && advanced.nextElementSibling?.textContent === 'Cameras';
    })()`), true, 'the switch belongs below the model engine and before Tracking Advanced');
    await evaluate(`(${fallback}).click()`);
    await waitFor(switchIs(true), 'turning on fallback did not complete its save');
    assert.deepEqual(await saved(), { engine: 'accelerated', fallback: true });
    await choose('Standard');
    await waitFor(switchIs(null), 'choosing Standard did not hide the switch');
    assert.deepEqual(await saved(), { fallback: true }, 'hiding the switch preserves its non-default saved value');
    await choose('Accelerated');
    await waitFor(switchIs(true), 'returning to Accelerated did not restore the on switch');
    assert.deepEqual(await saved(), { engine: 'accelerated', fallback: true }, 'saving the engine while fallback is absent carries fallback forward');

    await navigate(panel.url + 'plugins/', `(${ready}) && (${engine}).value === 'accelerated'`);
    assert.equal(await evaluate(switchIs(true)), true, 'the Plugins card draws the saved switch too');
    await choose('Standard');
    await waitFor(switchIs(null), 'the Plugins card did not hide the switch after choosing Standard');
  });
});
