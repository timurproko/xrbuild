// Asked for: a standard way for switches and number steppers to share one settings column, two or three to it, as Adaptive
// FPS's steppers do, on every card. compact-fields.test.ts checks which fields share a column; this checks the columns on the page.
// Runtime's General (Fullscreen and Camera) is checked in browser-run-presets-browser.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';
import { storeDebugLayouts } from './run-settings.client.ts';

const appSettings = [
  { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
  { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, control: 'slider', unit: '%', default: 60 },
  { id: 'soundEffects', label: 'Sound effects', type: 'toggle', default: true },
  { id: 'ambientSound', label: 'Ambient sound', type: 'toggle', default: true },
];
const appSettingSections = [{ label: 'Sound', settings: ['masterVolume', 'soundEffects', 'ambientSound'] }];

/** A core with the Debug plugin (so Runtime has its Debug tab) and an app with a Sound section. */
async function fixture(t: any) {
  const root = await temporaryDirectory(t, { prefix: 'compact-fields' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const write = async (owner: string, name: string, extra: object) => {
    const dir = path.join(owner, 'projects/unsorted', name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name, kind: 'app', entry: '.', ...extra }));
    await fs.writeFile(path.join(dir, 'index.html'), '<html><body>fixture</body></html>');
  };
  const kit = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/ui-kit/app.json'), 'utf8'));
  const launcher = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/launcher/app.json'), 'utf8'));
  await write(path.join(core, 'embedded'), 'ui-kit', { name: 'UI Kit', componentLibrary: kit.componentLibrary });
  await write(workspace, 'launcher', { name: 'Sample', componentLibraries: launcher.componentLibraries, inputs: ['mouse', 'keyboard'], appSettings, appSettingSections });
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(core, 'packages/charts/src'), { recursive: true });
  await storeDebugLayouts(workspace);
  await copyPanelRuntimeModules(core);
  const port = await freePort(), server = createServer({ repo: core, workspace, port });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

/**
 * How the compact fields of `inputs` sit beside the field of `neighbor`: whether they share one .ds-compact-fields cell,
 * lie on one line, take equal parts of the cell, and whether the cell is a column as wide as the neighbor's, level with it.
 */
const sharing = (neighbor: string, inputs: string[]) => `(() => {
  const field = selector => document.querySelector(selector).closest('.ds-field-label');
  const fields = ${JSON.stringify(inputs)}.map(field), cell = fields[0].parentElement, beside = field(${JSON.stringify(neighbor)}).getBoundingClientRect();
  const boxes = fields.map(f => f.getBoundingClientRect()), box = cell.getBoundingClientRect(), gap = parseFloat(getComputedStyle(cell).columnGap);
  const part = (box.width - gap * (fields.length - 1)) / fields.length;
  return {
    oneCell: cell.classList.contains('ds-compact-fields') && fields.every(f => f.parentElement === cell),
    oneLine: boxes.every(b => Math.abs(b.top - boxes[0].top) < 1),
    equalParts: boxes.every((b, i) => Math.abs(b.width - part) < 1 && Math.abs(b.left - (box.left + i * (part + gap))) < 1),
    columnBeside: Math.abs(box.width - beside.width) < 1 && Math.abs(box.top - beside.top) < 1 && box.left > beside.right,
  };
})()`;
const shared = { oneCell: true, oneLine: true, equalParts: true, columnBeside: true };

test('switches and steppers share one column, two or three to it, on Debug, Render and the App card', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(message);
    };
    const open = async (tab: string) => {
      await evaluate(`document.querySelector('#${tab}').click()`);
      await until(`document.querySelector('#${tab}').getAttribute('aria-selected') === 'true'`, `${tab} selected`);
    };
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.setItem('panel.appSettingsCollapsed', '1'); localStorage.setItem('panel.applicationCollapsed', '1')`);
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('#settings-close-button') && !!document.querySelector('#settings-frameGovernorStepFps') && !!document.querySelector('.app-settings-card [name="appSettings.ambientSound"]')`, 'both cards drawn');

    await open('settings-tab-debug');
    assert.deepEqual(await evaluate(sharing('[name="debugLayouts"]', ['#settings-debug-overlay', '#settings-close-button'])), shared, 'Debug: Overlay and Close button halve the column beside Presets');
    await open('settings-tab-render');
    const steppers = ['#settings-frameGovernorMinFps', '#settings-frameGovernorTargetHz', '#settings-frameGovernorStepFps'];
    assert.deepEqual(await evaluate(sharing('#act-frameGovernor', steppers)), shared, 'Render: the three FPS steppers take thirds of the column beside Sync render with tracking');
    await open('app-tab-own-sound');
    assert.deepEqual(await evaluate(sharing('[name="appSettings.masterVolume"]', ['[name="appSettings.soundEffects"]', '[name="appSettings.ambientSound"]'])), shared, 'App Sound: Sound effects and Ambient sound halve the column beside Master volume');

    // A column too narrow for three steppers wraps the third onto the next line, under the first and as wide, instead of clipping it.
    assert.deepEqual(await evaluate(`(() => {
      const cell = document.querySelector('#settings-frameGovernorMinFps').closest('.ds-compact-fields');
      cell.style.width = '250px';
      const [a, b, c] = ${JSON.stringify(steppers)}.map(s => document.querySelector(s).closest('.ds-field-label').getBoundingClientRect()), box = cell.getBoundingClientRect();
      const result = [Math.abs(a.top - b.top) < 1, c.top >= a.bottom, Math.abs(c.left - a.left) < 1, Math.abs(c.width - a.width) < 1, [a, b, c].every(r => r.right <= box.right + 0.5)];
      cell.style.width = '';
      return result;
    })()`), [true, true, true, true, true], 'narrow FPS keeps Render and Tracking on one line and wraps Rate step under Render');

    await navigate(`${server.url}gallery/fixtures/settings-card.html?state=switches`, `!!document.querySelector('[name="componentSettings.voice-assistant.feedback"]')`);
    const aligned = (select: string, switches: string[]) => evaluate(`(() => {
      const dropdown = document.querySelector(${JSON.stringify(select)}).closest('.dropdown').querySelector('.dropdown-btn');
      const field = element => element.closest('.ds-field-label').getBoundingClientRect();
      const centre = element => { const r = element.getBoundingClientRect(); return r.top + r.height / 2 - field(element).top; };
      return ${JSON.stringify(switches)}.map(selector => {
        const track = document.querySelector(selector);
        return Math.abs(centre(track) - centre(dropdown)) < 1 && Math.abs(field(track).height - field(dropdown).height) < 1;
      });
    })()`);
    assert.deepEqual(await aligned('[name="componentSettings.voice-assistant.unsure"]', ['[name="componentSettings.voice-assistant.feedback"]', '[name="componentSettings.voice-assistant.multi"]']), [true, true], 'Voice Assistant switches centre beside When unsure');
    assert.deepEqual(await aligned('[name="display"]', ['#sample-fullscreen', '#sample-camera']), [true, true], 'Fullscreen and Camera keep the dropdown-height row under their labels');
  });
});
