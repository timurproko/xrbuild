import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('immersive scene pixels survive inside the panel and stop at its edge in both eyes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile:false, logLevel:'silent', build: { write:false, target:'es2022',
    lib:{ entry:path.join(root, 'test/fixtures/xr-panel-pixels.ts'), name:'xrPanelPixels', formats:['iife'] }, minify:false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void xrPanelPixels().then(value=>{window.pixelProof=value},error=>{window.pixelProof={error:String(error.stack||error)}}); })()`);
    for (let i=0; i<200 && !await evaluate(`!!window.pixelProof`); i++) await sleep(50);
    const proof = await evaluate(`window.pixelProof`);
    assert.ok(proof && !proof.error, proof?.error);
    t.diagnostic(JSON.stringify(proof));
    assert.deepEqual(proof.errors, []);
    assert.equal(proof.glError, 0);
    for (const [index, eye] of ['left', 'right'].entries()) {
      const { centre, edge } = proof.cropped[index], reference = proof.uncropped[index];
      assert.ok(centre > 0, `${eye} eye must see the centre mesh`);
      assert.equal(centre, reference.centre, `${eye} eye preserves the whole centre mesh`);
      assert.ok(edge > 0 && edge < reference.edge, `${eye} eye keeps only the inside part of the crossing mesh`);
    }
  });
});
