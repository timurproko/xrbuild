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
  pick(field: string, value: string): Promise<string[]>;
  type(field: string, value: string): Promise<unknown>;
  /** The panel server behind the page, and a fresh load of the page on the app's Render tab. */
  panel: any;
  url: string;
  reopen(): Promise<void>;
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
      const owner = `document.querySelector('[name="rendering.${field}"]')?.closest('.dropdown')`;
      await until(`(() => { const d = ${owner}, b = d?.querySelector('button'); return !!b && !b.disabled && d.getAttribute('aria-busy') !== 'true'; })()`);
      // Open and choose in one turn: a settings-card redraw or scroll event closes the floating list.
      const { options, picked } = await evaluate(`(() => {
        const dropdown = ${owner};
        dropdown.scrollIntoView({ block: 'center', behavior: 'instant' });
        dropdown.querySelector('button').click();
        const entries = [...document.querySelectorAll('.dropdown-list [role="option"]')];
        const choice = entries.find(o => o.textContent.trim() === ${JSON.stringify(value)});
        choice?.click();
        return { options: entries.map(o => o.textContent.trim()), picked: !!choice };
      })()`);
      assert.equal(picked, true, `${value} can be picked from ${field}`);
      return options;
    };
    const type = (field: string, value: string) => evaluate(`{const n=document.querySelector('input[type="number"][name="rendering.${field}"]'); n.value=${JSON.stringify(value)}; n.dispatchEvent(new Event('change',{bubbles:true}))}`);
    const open = async () => {
      await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`!!document.querySelector('.settings-section-tabs [data-tab="render"]')`);
      await evaluate(`document.querySelector('.settings-section-tabs [data-tab="render"]').click()`);
      await until(`document.querySelector('#detail [name="rendering.antialias"]')?.closest('.dropdown')?.querySelector('button')?.disabled === false`);
    };
    await open();
    await run({ evaluate, until, saved, pick, type, panel: f.server.panel, url: f.server.url, reopen: open });
  });
}

// The captain's ask (XR2-763, part f-headset-render): a Headset app gets the Render tab with only what a headset session takes.
test('a Headset app\'s Render shows Anti-aliasing, Render scale and Foveation, and saves only what differs from their defaults', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, {}, async ({ evaluate, saved, pick, type }) => {
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.rendering-settings-group [name^="rendering."]')].map(e=>e.name).sort()`),
      ['rendering.antialias', 'rendering.foveation', 'rendering.renderScale'], 'no Quality, Ambient Occlusion, Eye width or Resolution controls');
    assert.deepEqual(await pick('antialias', 'On'), ['Auto', 'On', 'Off']);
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
  });
});

// XR2-876: the Headset preview reflects unsaved Foveation edits and marks the Render scale without resampling the room.
test('the Headset preview coarsens only the edges during a live Foveation edit and moves only the Render scale frame', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, {}, async ({ evaluate, until, saved, pick }) => {
    const canvas = `document.querySelector('.render-preview .render-preview-canvas')`;
    const sample = (body: string) => `(() => {
      const c = ${canvas}, x = c.getContext('2d'), w = c.clientWidth, h = c.clientHeight;
      const sx = c.width / w, sy = c.height / h;
      const region = (rx, ry, rw, rh) => x.getImageData(Math.round(rx * sx), Math.round(ry * sy), Math.round(rw * sx), Math.round(rh * sy)).data;
      const centre = () => region(w / 2 - 8, h / 2 - 8, 16, 16).join();
      ${body}
    })()`;
    await until(`(() => { const c = ${canvas}; return c?.clientWidth > 100 && c.clientHeight > 80 && c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255; })()`);
    // Compare the same mounted canvas in one turn so a card redraw cannot restore the saved value between an input and its readback.
    const { sharp, coarse } = await evaluate(sample(`
      const n = document.querySelector('input[type="number"][name="rendering.foveation"]');
      const slider = n.closest('.ds-number-slider').querySelector('input[type="range"]');
      const original = n.value;
      const read = value => {
        n.value = value;
        n.dispatchEvent(new Event('input', { bubbles: true }));
        const edge = region(8, h / 4, 16, 24);
        const colours = new Set();
        for (let i = 0; i < edge.length; i += 4) colours.add(edge[i] * 65536 + edge[i + 1] * 256 + edge[i + 2]);
        return { colours: colours.size, centre: centre(), slider: slider.value };
      };
      try { return { sharp: read('0'), coarse: read('1') }; }
      finally { read(original); }
    `));
    assert.equal(sharp.slider, '0', 'the slider reflects the typed 0 before save');
    assert.equal(coarse.slider, '1', 'the slider reflects the typed 1 before save');
    assert.ok(coarse.colours < sharp.colours, `the edge has fewer distinct colours at Foveation 1 than at 0 (${coarse.colours} vs ${sharp.colours})`);
    assert.equal(coarse.centre, sharp.centre, 'the centre stays at full detail at Foveation 1');
    await saved(undefined);

    const frame = sample(`
      const p = document.createElement('i'); p.style.color = 'var(--ds-interactive)'; document.body.append(p);
      const accent = getComputedStyle(p).color.match(/\\d+/g).map(Number); p.remove();
      const accentPixels = left => {
        const px = region(left, 0, 3, h);
        let count = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200 && Math.abs(px[i] - accent[0]) < 12 && Math.abs(px[i + 1] - accent[1]) < 12 && Math.abs(px[i + 2] - accent[2]) < 12) count++;
        return count;
      };
      return { outer: accentPixels(0), inset: accentPixels(w / 4 - 1), centre: centre() };
    `);
    const full = await evaluate(frame);
    assert.ok(full.outer > 5 * full.inset, `at 100% the dashed frame is on the eye edge (${full.outer} vs ${full.inset} accent pixels)`);
    await pick('renderScale', '50%');
    await saved({ renderScale: 0.5 });
    const half = await evaluate(frame);
    assert.ok(half.inset > 5 * half.outer, `at 50% the dashed frame is a quarter of the width inward (${half.inset} vs ${half.outer} accent pixels)`);
    assert.equal(half.centre, full.centre, 'Render scale never changes the centre of the picture');
  });
});

// The captain's ask: Anti-aliasing and Render scale stay enabled while a headset app runs and change that run, as Foveation
// does. The changed one alone shows Refreshing until the headset reports a layer made with it; the run's values are not saved.
test('while a Headset app runs, Anti-aliasing and Render scale change the run and show Refreshing until the headset reports its new layer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, {}, async ({ evaluate, until, saved, pick, panel, url, reopen }) => {
    const idle = panel.runner.state();
    panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', platform: 'headset', startedMs: Date.now() };
    panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher' };
    const endpoint = new URL('/api/app-rendering?project=launcher&route=/preview/launcher/&token=token&session=session', url);
    // What the headset page sends once a layer made with these values has drawn: a Quest 3 projection layer, both eyes.
    const drawn = async (antialias: string, renderScale: number) => {
      const readback = { contextAntialias: true, layer: 'projection', width: Math.round(3360 * renderScale), height: Math.round(1760 * renderScale), foveation: 0.5,
        foveationSupported: true, framebufferScale: renderScale, layerAntialias: antialias !== 'off', chosen: { antialias, renderScale, foveation: 0.5 } };
      const response = await fetch(endpoint, { method: 'POST', headers: { origin: 'https://app.local' }, body: JSON.stringify({ authored: {}, foveation: { supported: true, readback } }) });
      assert.ok(response.ok, `the panel takes the headset's report (${response.status})`);
    };
    const button = (field: string) => `document.querySelector('[name="rendering.${field}"]').closest('.dropdown').querySelector('button')`;
    const shows = (field: string) => evaluate(`[${button(field)}.disabled, ${button(field)}.textContent.trim()]`);
    const runValue = async (key: string, value: unknown) => {
      for (let i = 0; i < 50 && (await fetch(endpoint).then(r => r.json()))[key] !== value; i++) await sleep(100);
      assert.equal((await fetch(endpoint).then(r => r.json()))[key], value, `the running app reads ${key} ${value}`);
    };
    try {
      await reopen();
      await drawn('auto', 1);
      assert.deepEqual([await shows('antialias'), await shows('renderScale')], [[false, 'Auto'], [false, '100%']], 'both stay enabled while the app runs');
      await pick('renderScale', '150%');
      await until(`${button('renderScale')}.disabled && ${button('renderScale')}.textContent.trim() === 'Refreshing'`);
      assert.deepEqual(await shows('antialias'), [false, 'Auto'], 'only the changed control waits');
      await runValue('renderScale', 1.5);
      await drawn('auto', 1.5);
      await until(`!${button('renderScale')}.disabled && ${button('renderScale')}.textContent.trim() === '150%'`);
      await pick('antialias', 'Off');
      await until(`${button('antialias')}.disabled && ${button('antialias')}.textContent.trim() === 'Refreshing'`);
      assert.deepEqual(await shows('renderScale'), [false, '150%'], 'only the changed control waits');
      await runValue('antialias', 'off');
      await drawn('off', 1.5);
      await until(`!${button('antialias')}.disabled && ${button('antialias')}.textContent.trim() === 'Off'`);
      await saved(undefined);
    } finally { panel.previewProjection = null; panel.runner.s = idle; }
  });
});

// The captain's ask: an app whose own Anti-aliasing exists only on a desktop (MSAA 4x) shows on a headset as the Off its session
// runs with, never an unlisted value, and a headset choice over it holds.
test('a Headset app whose own Anti-aliasing is MSAA 4x shows Off, and Auto chosen over it is saved', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  await withHeadsetRender(t, { rendering: { antialias: 'msaa-4' } }, async ({ evaluate, until, saved, pick }) => {
    const shown = `document.querySelector('[name="rendering.antialias"]')?.closest('.dropdown')?.querySelector('button')?.textContent.trim()`;
    assert.equal(await evaluate(shown), 'Off');
    await pick('antialias', 'Auto');
    await saved({ antialias: 'auto' });
    await until(`${shown} === 'Auto'`);
    await pick('antialias', 'Off');
    await saved(undefined);
    await until(`${shown} === 'Off'`);
  });
});
