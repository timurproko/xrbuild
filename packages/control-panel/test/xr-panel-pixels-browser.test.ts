import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const root = path.resolve(import.meta.dirname, '../../runtime');

/** Bundles a runtime fixture and runs `call` (which names its global) in the browser; resolves to what it returns. */
async function proofOf(fixture: string, name: string, call: string) {
  const [bundle] = await build({ root, configFile:false, logLevel:'silent', build: { write:false, target:'es2022',
    lib:{ entry:path.join(root, 'test/fixtures', fixture), name, formats:['iife'] }, minify:false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  let proof: any;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void (async () => (${call}))().then(value=>{window.pixelProof=value},error=>{window.pixelProof={error:String(error.stack||error)}}); })()`);
    for (let i=0; i<400 && !await evaluate(`!!window.pixelProof`); i++) await sleep(50);
    proof = await evaluate(`window.pixelProof`);
  });
  return proof;
}

test('immersive scene pixels survive inside the panel and stop at its edge in both eyes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const proof = await proofOf('xr-panel-pixels.ts', 'xrPanelPixels', 'xrPanelPixels()');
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

for (const variant of [{ handRay: false }, { handRay: true }, { handRay: true, handsOverScene: false }]) {
  const name = `${variant.handRay ? 'with' : 'without'} the hand ray${variant.handsOverScene === false ? ', hands occluded by the scene' : ''}`;
  test(`hands and their rays stay whole across every panel edge while app content is cut (${name})`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
    const proof = await proofOf('xr-hand-crop-pixels.ts', 'xrHandCropPixels', `xrHandCropPixels(${JSON.stringify(variant)})`);
    assert.ok(proof && !proof.error, proof?.error);
    t.diagnostic(JSON.stringify(proof));
    assert.deepEqual(proof.errors, []);
    assert.equal(proof.glError, 0);
    for (const [placement, { frame, photo }] of Object.entries<any>(proof.placements)) {
      for (const [index, eye] of ['left', 'right'].entries()) {
        const at = `${placement}, ${eye} eye`;
        const cropped = frame.cropped[index], whole = frame.uncropped[index];
        assert.ok(cropped.hand > 0, `${at}: the hands are drawn`);
        assert.equal(cropped.hand, whole.hand, `${at}: the hands are drawn whole past the panel's edges`);
        if (variant.handRay) assert.ok(cropped.ray > 0, `${at}: the rays are drawn`);
        assert.equal(cropped.ray, whole.ray, `${at}: the rays are drawn whole past the panel's edges`);
        assert.ok(cropped.edge > 0 && cropped.edge < whole.edge, `${at}: the app's box is cut at the panel's edge`);
        const still = photo.cropped[index], wholeStill = photo.uncropped[index];
        assert.ok(still.hand > 0, `${at}: the photo shows the hands`);
        assert.equal(still.hand, wholeStill.hand, `${at}: the photo shows the hands whole`);
        assert.ok(still.edge > 0 && still.edge < wholeStill.edge, `${at}: the photo cuts the app's box at the panel's edge`);
      }
    }
  });
}
