import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Source: the plan to remove the Upscale noise. A dark flat scene through Upscale 50% shows the asked grain at single-pixel
// scale in the output, and none without a request.
test('post-process grain lands at output resolution through Upscale 50% and the Upscale Off anti-aliasing passes, and only when asked', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022',
    lib: { entry: path.join(root, 'test/fixtures/post-grain-pixels.ts'), name: 'postGrainPixels', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void postGrainPixels().then(value=>{window.proof=value},error=>{window.proof={error:String(error.stack||error)}}); })()`);
    for (let i = 0; i < 200 && !await evaluate(`!!window.proof`); i++) await sleep(50);
    const all = await evaluate(`window.proof`);
    assert.ok(all && !all.error, all?.error);
    t.diagnostic(JSON.stringify(all));
    for (const [name, proof] of Object.entries<any>(all)) {
      assert.deepEqual(proof.errors, [], name);
      assert.equal(proof.glError, 0, name);
      assert.equal(proof.covered, true, `${name}: the runtime passes draw the eye`);
      assert.equal(proof.appliedWithGrain, true, name);
      assert.equal(proof.none.low, proof.none.high, `${name}: no request, the flat scene stays flat`);
      assert.equal(proof.none.changedShare, 0, name);
      // 0.017 of 255 is 4.3 levels peak to peak; a 2x2 blob would change under half of the neighbouring pairs.
      const spread = proof.grain.high - proof.grain.low;
      assert.ok(spread >= 3 && spread <= 6, `${name}: spread ${spread}`);
      assert.ok(proof.grain.changedShare > 0.6, `${name}: changed share ${proof.grain.changedShare}`);
    }
  });
});
