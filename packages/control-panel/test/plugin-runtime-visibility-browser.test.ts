import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function until(predicate: () => Promise<boolean>, problem: string) {
  const deadline = Date.now() + 10000;
  do {
    if (await predicate()) return;
    await sleep(50);
  } while (Date.now() < deadline);
  assert.fail(problem);
}

// Conditional plugin runtime settings: the fallback follows both engine selections and hiding it must not reset it.
test('changing engines hides and restores a saved fallback switch in plugin settings', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'plugin-runtime-visible' });
  const core = path.join(root, 'core'), plugin = path.join(root, 'plugins/tracker');
  await fs.mkdir(core);
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Example tracker', type: 'input', version: '1.0.0', settings: [
    { key: 'library', label: 'Tracking library', section: 'Tracking', type: 'select', default: '2', options: [{ value: '1', label: '1.0.0' }, { value: '2', label: '2.0.0' }] },
    { key: 'engine', label: 'Model engine', type: 'select', default: 'standard', options: [{ value: 'standard', label: 'Standard' }, { value: 'accelerated', label: 'Accelerated' }] },
    { key: 'fallback', label: 'Use standard fallback', type: 'boolean', default: false, shownWhen: { key: 'engine', equals: 'accelerated' } },
    { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', advanced: true },
  ] }));
  const prefs = path.join(root, 'xrb-plugins.json');
  const saved = async () => {
    try { return JSON.parse(await fs.readFile(prefs, 'utf8')).settings?.tracker; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  };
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
    const choose = async (label: string) => {
      await until(() => evaluate(ready), 'the engine dropdown did not become available');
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
    await until(() => evaluate(switchIs(false)), 'choosing Accelerated did not reveal the off switch');
    await evaluate(`(${fallback}).click()`);
    await until(async () => (await saved())?.fallback === true, 'turning on fallback did not save it');
    await choose('Standard');
    await until(() => evaluate(switchIs(null)), 'choosing Standard did not hide the switch');
    assert.deepEqual(await saved(), { fallback: true }, 'hiding the switch preserves its non-default saved value');
    await choose('Accelerated');
    await until(() => evaluate(switchIs(true)), 'returning to Accelerated did not restore the on switch');
    assert.deepEqual(await saved(), { engine: 'accelerated', fallback: true }, 'saving the engine while fallback is absent carries fallback forward');

    await navigate(panel.url + 'plugins/', `(${ready}) && (${engine}).value === 'accelerated'`);
    assert.equal(await evaluate(switchIs(true)), true, 'the Plugins card draws the saved switch too');
    await choose('Standard');
    await until(() => evaluate(switchIs(null)), 'the Plugins card did not hide the switch after choosing Standard');
  });
});
