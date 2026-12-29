import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

interface HeadsetRenderPage {
  evaluate(expression: string): Promise<any>;
  until(expression: string): Promise<void>;
  saved(expected: object | undefined): Promise<void>;
  pick(field: string, value: string): Promise<unknown>;
  type(field: string, value: string): Promise<unknown>;
}

/** The launcher app as a Headset app with `extra` in its manifest, its Render tab open in a browser. */
async function withHeadsetRender(t: TestContext, extra: object, run: (page: HeadsetRenderPage) => Promise<void>) {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url);
  const packager = { name: 'headset', label: 'Headset', target: 'webxr', standalone: false, needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in UI fixture'); } };
  f.server.panel.packagers = { found: [{ dir: f.core, packager: packager as any, run: HEADSET_DECLARATION }], problems: [] };
  f.server.panel.publishers = { found: [], problems: [] };
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' }, ...extra }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await client.platform('launcher', 'headset');
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
    const saved = async (expected: object | undefined) => {
      for (let i = 0; i < 80 && !isDeepStrictEqual((await client.view('launcher')).values.render, expected); i++) await sleep(50);
      assert.deepEqual((await client.view('launcher')).values.render, expected);
    };
    const pick = async (field: string, value: string) => {
      // A save is followed by a redraw of the settings, which closes a list opened meanwhile; open it once the page has been quiet.
      await until(`performance.now() - window.__quiet > 600`);
      // A dropdown with a save under way is disabled and busy, as the panel does for any saving field; open it once the save ends.
      await until(`(() => { const b = document.querySelector('[name="rendering.${field}"]')?.closest('.dropdown')?.querySelector('button'); return !!b && !b.disabled && b.getAttribute('aria-busy') !== 'true'; })()`);
      // Opening a list focuses an option, which scrolls a control that is partly out of view; the list closes on any page scroll.
      await evaluate(`document.querySelector('[name="rendering.${field}"]').closest('.dropdown').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await sleep(100);
      await evaluate(`document.querySelector('[name="rendering.${field}"]').closest('.dropdown').querySelector('button').click()`);
      await until(`!!document.querySelector('.dropdown-list [role="option"]')`);
      return evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()===${JSON.stringify(value)})?.click()`);
    };
    const type = (field: string, value: string) => evaluate(`{const n=document.querySelector('input[type="number"][name="rendering.${field}"]'); n.value=${JSON.stringify(value)}; n.dispatchEvent(new Event('change',{bubbles:true}))}`);
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('.settings-section-tabs [data-tab="render"]')`);
    await evaluate(`document.querySelector('.settings-section-tabs [data-tab="render"]').click()`);
    await until(`!!document.querySelector('[name="rendering.antialias"]')`);
    // The page redraws the settings once more as the project's runtime data arrives, which closes a list opened meanwhile.
    await evaluate(`window.__quiet = performance.now(); new MutationObserver(() => { window.__quiet = performance.now(); }).observe(document.querySelector('#detail'), { childList: true, subtree: true })`);
    await until(`performance.now() - window.__quiet > 600`);
    await run({ evaluate, until, saved, pick, type });
  });
}

// The captain's ask (XR2-763, part f-headset-render): a Headset app gets the Render tab with only what a headset session takes.
test('a Headset app\'s Render shows Anti-aliasing, Render scale and Foveation, and saves only what differs from their defaults', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, {}, async ({ evaluate, until, saved, pick, type }) => {
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.rendering-settings-group [name^="rendering."]')].map(e=>e.name).sort()`),
      ['rendering.antialias', 'rendering.foveation', 'rendering.renderScale'], 'no Quality, Ambient Occlusion, Eye width or Resolution controls');
    await evaluate(`document.querySelector('[name="rendering.antialias"]').closest('.dropdown').querySelector('button').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o=>o.textContent.trim())`), ['Auto', 'On', 'Off']);
    await evaluate(`document.querySelector('.dropdown-list [role="option"]').click()`);
    await until(`!document.querySelector('.dropdown-list [role="option"]')`);
    await pick('antialias', 'On');
    await saved({ antialias: 'on' });
    await pick('antialias', 'Auto');
    await saved(undefined);
    await pick('renderScale', '150%');
    await saved({ renderScale: 1.5 });
    await pick('renderScale', '100%');
    await saved(undefined);
    await type('foveation', '0.2');
    await saved({ foveation: 0.2 });
    await type('foveation', '0.5');
    await saved(undefined);
    // The captain's ask (XR2-876, Render scale and Foveation preview): the preview shows Foveation's coarser edges and Render scale's frame.
    const preview = (name: string, expression: string) => evaluate(`(() => { const c = document.querySelector('.render-preview .render-preview-canvas'), x = c.getContext('2d'), d = c.width / c.clientWidth;
      const accent = (() => { const p = document.createElement('i'); p.style.color = 'var(--ds-interactive)'; document.body.append(p); const m = getComputedStyle(p).color.match(/\\d+/g).map(Number); p.remove(); return m; })();
      const region = (rx, ry, rw, rh) => x.getImageData(Math.round(rx * d), Math.round(ry * d), Math.round(rw * d), Math.round(rh * d)).data;
      const w = c.clientWidth, h = c.clientHeight, ${name} = ${expression}; return ${name}; })()`);
    const edgeAndCentre = `[region(0, h / 2 - 8, 8, 16).join(), region(w / 2 - 8, h / 2 - 8, 16, 16).join()]`;
    const accentPixels = (left: number) => `(() => { const px = region(${left}, 0, 3, h); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200 && Math.abs(px[i] - accent[0]) < 12 && Math.abs(px[i + 1] - accent[1]) < 12 && Math.abs(px[i + 2] - accent[2]) < 12) n++; return n; })()`;
    const settle = () => until(`performance.now() - window.__quiet > 600`);
    await evaluate(`(() => { const n = document.querySelector('input[type="number"][name="rendering.foveation"]'); n.value = '0'; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const sharp = await preview('v', edgeAndCentre) as string[];
    await evaluate(`(() => { const n = document.querySelector('input[type="number"][name="rendering.foveation"]'); n.value = '1'; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const coarse = await preview('v', edgeAndCentre) as string[];
    assert.notEqual(coarse[0], sharp[0], 'an edge tile is drawn coarser at Foveation 1 than at 0, before anything is saved');
    assert.equal(coarse[1], sharp[1], 'the centre stays at full detail at Foveation 1');
    await evaluate(`(() => { const n = document.querySelector('input[type="number"][name="rendering.foveation"]'); n.value = '0.5'; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await saved(undefined); await settle();
    const full = await preview('v', `[${accentPixels(0)}, ${accentPixels('w * 0.25 - 1')}, region(w / 2 - 8, h / 2 - 8, 16, 16).join()]`) as [number, number, string];
    assert.ok(full[0] > 5 * full[1], `at 100% the dashed frame is on the eye edge, not a quarter in: ${full[0]} against ${full[1]} accent pixels`);
    await pick('renderScale', '50%');
    await saved({ renderScale: 0.5 }); await settle();
    const half = await preview('v', `[${accentPixels(0)}, ${accentPixels('w * 0.25 - 1')}, region(w / 2 - 8, h / 2 - 8, 16, 16).join()]`) as [number, number, string];
    assert.ok(half[1] > 5 * half[0], `at 50% the frame moves in to a quarter of the width: ${half[1]} against ${half[0]} accent pixels`);
    assert.equal(half[2], full[2], 'Render scale never changes the centre of the picture');
    await pick('renderScale', '100%');
    await saved(undefined);
  });
});

// The captain's ask: an app whose own Anti-aliasing exists only on a desktop (MSAA 4x) shows on a headset as the Off its session
// runs with, never an unlisted value, and a headset choice over it holds.
test('a Headset app whose own Anti-aliasing is MSAA 4x shows Off, and Auto chosen over it is saved', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, { rendering: { antialias: 'msaa-4' } }, async ({ evaluate, until, saved, pick }) => {
    const shown = () => evaluate(`document.querySelector('[name="rendering.antialias"]').closest('.dropdown').querySelector('button').textContent.trim()`);
    assert.equal(await shown(), 'Off');
    await pick('antialias', 'Auto');
    await saved({ antialias: 'auto' });
    await until(`performance.now() - window.__quiet > 600`);
    assert.equal(await shown(), 'Auto');
    await pick('antialias', 'Off');
    await saved(undefined);
    await until(`performance.now() - window.__quiet > 600`);
    assert.equal(await shown(), 'Off');
  });
});
