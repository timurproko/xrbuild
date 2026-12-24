import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { HEADSET_RUN } from './fixtures/headset-run-declaration.ts';
import { admitRunDeclaration } from '../src/run-declarations.ts';

// The page supplies a declaration's context as it renders: the tab shown (`surface`) and each controller side's own tab
// condition. A Headset declaration varied only in those conditions is served through real discovery data.
const CONTROLLERS = { includes: [{ param: 'inputs' }, 'controller'] };
const declaration = (vary: (d: any) => void) => {
  const d = structuredClone(HEADSET_RUN) as any; vary(d);
  const admitted = admitRunDeclaration(d, { pluginKey: 'bundled:platform-headset', platform: 'headset', where: 'fixture' });
  assert.ok(admitted.declaration, admitted.problem ?? 'refused');
  return admitted.declaration;
};
const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } });

async function headsetPage(t: TestContext, run: unknown, body: (page: { evaluate: (e: string) => Promise<any>; until: (e: string) => Promise<void> }) => Promise<void>) {
  const f = await componentSettingsFixture(t);
  f.server.panel.packagers = { found: [packager('headset', 'Headset', true), packager('station', 'Station')].map(p => ({ dir: f.core, packager: p as any, ...(p.name === 'headset' ? { run } : {}) })), problems: [] };
  f.server.panel.publishers = { found: [], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset' }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression + '\n' + JSON.stringify(await evaluate(`({text:document.querySelector('#detail')?.textContent?.slice(0,400),plugins:!!document.querySelector('[data-choice="webxr:headset"]')})`))); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!document.querySelector('#component-settings [name="headsetInputs"]')`);
    await body({ evaluate, until });
  });
}

test('a field declared for the Build tab shows in General on Build and not on Run', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const run = declaration(d => d.parameters.push({ id: 'buildCheck', label: 'Build check', control: 'switch', default: false, visibleWhen: { equals: [{ fact: 'surface' }, 'build'] } }));
  await headsetPage(t, run, async ({ evaluate, until }) => {
    const shown = () => evaluate(`!!document.querySelector('#component-settings [data-settings-key="general"] #act-headset-buildCheck')`);
    assert.equal(await shown(), false, 'Run: the Build-only field is not shown');
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    // Build has its own platform: Headset on Run does not make it Headset on Build.
    await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true' && !!document.querySelector('[data-choice="webxr:headset"]')`);
    await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
    await until(`!!document.querySelector('#component-settings [name="headsetInputs"]')`);
    await until(`!!document.querySelector('#component-settings [data-settings-key="general"] #act-headset-buildCheck')`);
    assert.equal(await shown(), true, 'Build: the Build-only field is shown');
  });
});

for (const [side, other] of [['right', 'left'], ['left', 'right']] as const) {
  test(`a Headset declaring only the ${side} controller tab shows only that side`, { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
    const run = declaration(d => { d.tabs = [{ feature: `controller-${side}`, visibleWhen: CONTROLLERS }]; });
    await headsetPage(t, run, async ({ evaluate, until }) => {
      await until(`!!document.querySelector('[data-controller-hand="${side}"]')`);
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-hand="${other}"]')`), false, `no ${other} section`);
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-hand="${side}"] [name="controllerMapping"]')`), true, 'the shown side carries the schema choice');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-key="controllers"] [data-controller-settings][data-controller-hand]')].map(e=>e.dataset.controllerHand)`), [side], 'Controllers holds only that side');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t=>t.dataset.tab).filter(t=>t==='left'||t==='right')`), [], 'no controller tab');
    });
  });
}
