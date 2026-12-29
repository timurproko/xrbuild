import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Intent: changing only the WebGL Upscaler Type during a run must change the filter in both directions, without changing scene size.
test('changing only Upscaler Type switches the rendered WebGL filter both ways at Upscale 50%', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000,
}, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022',
    lib: { entry: path.join(root, 'test/fixtures/live-upscaler-pixels.ts'), name: 'readTypeSwitches', formats: ['iife'] } } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const out = process.env.XRB_PROOF_DIR;
  await withBrowser(async ({ evaluate }) => {
    const { referenceDifference, switchDifferences, sceneSizes, pictures } = await evaluate(
      `(() => { ${chunk.code}\n return readTypeSwitches(${Boolean(out)}); })()`,
    );
    if (out) {
      await mkdir(out, { recursive: true });
      for (const [i, name] of ['linear-to-fsr1', 'fsr1-to-linear'].entries()) {
        await writeFile(path.join(out, `live-upscaler-${name}.png`), Buffer.from(pictures[i].split(',')[1], 'base64'));
      }
    }
    t.diagnostic(JSON.stringify({ referenceDifference, switchDifferences, sceneSizes }));
    assert.ok(referenceDifference > 0, 'the two launch settings render different reference pixels');
    const halfSize = { width: 96, height: 64 };
    assert.deepEqual(sceneSizes, { linearToFsr1: [halfSize, halfSize], fsr1ToLinear: [halfSize, halfSize] });
    assert.deepEqual(switchDifferences, { linearToFsr1: 0, fsr1ToLinear: 0 }, 'each live switch must match a fresh run of the selected type');
  });
});
