import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Source: the plan's FSR1 part (EASU then RCAS in the runtime's enlarge step). Through the runtime's stereo Upscale pass at every
// Upscale level and both Eye widths, FSR1 draws a sharper edge than Linear in each eye, carries depth, and adds the output grain after RCAS.
test('FSR1 enlarges each eye with a sharper edge than Linear, keeps depth, and leaves the grain unsharpened', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022',
    lib: { entry: path.join(root, 'test/fixtures/upscaler-fsr1-pixels.ts'), name: 'upscalerFsr1Pixels', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void upscalerFsr1Pixels().then(value=>{window.proof=value},error=>{window.proof={error:String(error.stack||error)}}); })()`);
    for (let i = 0; i < 1200 && !await evaluate(`!!window.proof`); i++) await sleep(100);
    const all = await evaluate(`window.proof`);
    assert.ok(all && !all.error, all?.error);
    t.diagnostic(JSON.stringify(all));
    for (const [name, proof] of Object.entries<any>(all)) {
      assert.deepEqual(proof.errors, [], name);
      assert.equal(proof.glError, 0, name);
      assert.deepEqual(proof.types, ['linear', 'fsr1'], `${name}: the runtime's own pass runs both types`);
      proof.eyes.forEach((eye: any, i: number) => {
        const where = `${name}, ${i ? 'right' : 'left'} eye`;
        assert.ok(eye.plateCentre.every((v: number) => v >= 250), `${where}: the plate in front hides the label behind it (depth is carried): ${eye.plateCentre}`);
        assert.ok(eye.labelInk > 20, `${where}: the label in front of the background is drawn`);
        assert.ok(eye.plateInk > 500, `${where}: the plate is drawn`);
      });
      assert.ok(proof.grain.spread >= 3 && proof.grain.spread <= 6, `${name}: 0.017 grain spans about 4 levels, not more after RCAS: ${proof.grain.spread}`);
      assert.ok(proof.grain.changedShare > 0.6, `${name}: grain varies at single-pixel scale: ${proof.grain.changedShare}`);
    }
    for (const level of ['75 full', '50 full', '25 full', '50 panel']) for (const eye of [0, 1]) {
      const linear = all[`linear ${level}`].eyes[eye].softEdge, fsr = all[`fsr1 ${level}`].eyes[eye].softEdge;
      assert.ok(fsr < linear, `${level}, eye ${eye}: FSR1's plate edge has fewer in-between pixels (${fsr}) than Linear's (${linear})`);
    }
  });
});
