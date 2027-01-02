import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const LEGACY = [22, 43, 64, 255], COLOR = [17, 34, 51, 255], SECOND = [170, 85, 34, 255];

// Both eyes of a Headset VR page in a real browser with a stand-in session: what the wearer sees for a Color, the app's own
// background, MR, opt-out, native VR and the MR fallback, read back from a real WebGL2 framebuffer.
test('Environment draws a Color in both eyes, and only where VR owns the backdrop', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 240000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/xr-environment-pixels.ts'), name: 'environmentPixels', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Environment fixture</title>'); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=manual&app-preview-panel=${encodeURIComponent(origin)}&app-panel=${encodeURIComponent(origin + '/')}&app-project=environment-fixture&app-hand-profile-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458`;
  await withBrowser(async ({ navigate, evaluate }) => {
    const run = async (scenario: string) => {
      await navigate(url, 'document.readyState === "complete"');
      const proof = await evaluate(`(async () => { ${chunk.code}\n return await (environmentPixels.default ?? environmentPixels)(${JSON.stringify(scenario)}); })()`);
      t.diagnostic(`${scenario}: ${JSON.stringify(proof)}`);
      assert.equal(proof.failure, undefined, `${scenario}: ${proof.failure} ${JSON.stringify(proof)}`);
      assert.equal(scenario === 'mr-fallback' ? undefined : proof.enterError, undefined, `${scenario}: ${proof.enterError}`);
      assert.equal(proof.glError, 0, scenario);
      return proof;
    };
    const both = (eyes: number[][], expected: number[], message: string) => { assert.equal(eyes.length, 2); for (const eye of eyes) assert.deepEqual(eye, expected, message); };
    const vr = await run('vr');
    both(vr.firstFrame, LEGACY, 'the first drawn frame is the legacy view');
    both(vr.legacy, LEGACY, 'no choice keeps the legacy VR clear color');
    assert.equal(vr.colorConfirmed, true);
    both(vr.color, COLOR, 'a picked Color in both eyes');
    assert.equal(vr.timedOut.confirmed, false, 'a pick whose lifetime ran out is not confirmed');
    for (const seen of vr.timedOut.seen) assert.equal(seen, JSON.stringify([COLOR, COLOR]), `no frame showed the expired pick: ${seen}`);
    const serving = vr.supersession;
    assert.equal(serving.answeredWhileHeld, false, 'neither draw report was answered before the first frame after the cutoff');
    both(serving.drawnA, [34, 68, 102, 255], 'the older draw showed while it was the newest');
    both(serving.drawnB, [68, 102, 136, 255], 'the newer draw replaced it');
    both(serving.afterCutoff, SECOND, 'the first frame after the newer draw\'s earlier cutoff is the last confirmed Color, not the superseded older draw');
    both(serving.settled, [68, 102, 136, 255], 'once the host answers, the newer draw is the confirmed Color');
    assert.equal(vr.secondConfirmed, true);
    both(vr.second, SECOND, 'a newer Color replaces the last one in both eyes');
    assert.equal(vr.backToColor, true);
    both(vr.backToColorEyes, COLOR, 'and back again');
    assert.equal(vr.still.refused, undefined, 'the headset still was taken');
    both(vr.still.eyes, COLOR, 'the headset still carries the confirmed Color in both eyes');

    const appBackground = await run('app-background');
    assert.equal(appBackground.background, true, 'the app keeps its own background');
    for (const eye of appBackground.color) assert.deepEqual(eye, [50, 100, 151, 255], 'the app background has priority over a Color choice');
    assert.ok(!appBackground.reports.some((stage: string) => stage.endsWith(':ok')), 'nothing it did not draw is confirmed');

    const stamped = await run('stamped');
    both(stamped.firstFrame, [68, 85, 102, 255], 'a stamped Color is on the very first drawn frame');

    const textured = await run('textured-background');
    assert.equal(textured.background, true, 'the app keeps its own textured background');
    for (const eye of textured.color) assert.deepEqual(eye, [220, 80, 20, 255], 'a textured app background has priority over a Color choice');
    assert.ok(!textured.reports.some((stage: string) => stage.endsWith(':ok')));

    const mr = await run('mr');
    for (const eye of mr.color) assert.equal(eye[3], 0, 'MR stays see-through whatever is chosen');
    assert.ok(!mr.reports.some((stage: string) => stage.endsWith(':ok')));

    // MR look: the one premultiplied colour MR clears to, both eyes, alpha included. The neutral look is the see-through default.
    const look = await run('mr-look');
    const expected: Record<string, number[]> = { dim50: [0, 0, 0, 128], black: [0, 0, 0, 255], tint50: [128, 77, 37, 128], tint100: [255, 154, 74, 255], both: [128, 77, 37, 191], neutral: [0, 0, 0, 0] };
    for (const [name, pixel] of Object.entries(expected)) {
      assert.equal(look.looksConfirmed[name], true, `${name} was drawn and confirmed`);
      assert.equal(look.looks[name].length, 2);
      for (const eye of look.looks[name]) for (let i = 0; i < 4; i++) assert.ok(Math.abs(eye[i] - pixel[i]) <= 1, `${name}: ${JSON.stringify(eye)} is not ${JSON.stringify(pixel)}`);
    }
    assert.equal(look.colorInMr.confirmed, false, 'a Color request is not confirmed in MR');
    for (const eye of look.colorInMr.eyes) assert.equal(eye[3], 0, 'and leaves MR see-through');

    const optOut = await run('optout');
    both(optOut.color, LEGACY, 'the passthroughBackground opt-out keeps the app in charge');

    const native = await run('native-vr');
    assert.deepEqual(native.requests, ['immersive-vr', 'immersive-vr'], 'native VR entered twice, never AR');
    both(native.color, COLOR, 'genuine native VR draws the Color');
    assert.equal(native.reentryError, undefined);
    assert.equal(native.reentryFresh, true, 'the second request returned a new session');
    assert.equal(native.reentryFramebuffer, true, 'the new session has its own framebuffer');
    const stages: string[] = native.reentryReports;
    assert.ok(stages.indexOf('exited') >= 0 && stages.indexOf('session') > stages.indexOf('exited') && stages.indexOf('frame') > stages.indexOf('session'), `the second lifecycle reported Exited, Session, Frame: ${stages}`);
    both(native.reentryFirstFrame, COLOR, 'the second native session draws the confirmed Color on its first frame');
    both(native.reentry, COLOR, 'and keeps it');
    both(native.still.eyes, COLOR, 'the headset still of native VR carries the Color in both eyes');

    const fallback = await run('mr-fallback');
    assert.ok(fallback.requests.includes('immersive-ar') && fallback.requests.includes('immersive-vr'), JSON.stringify(fallback.requests));
    both(fallback.color, LEGACY, 'the MR fallback hides Environment: saved MR has none');
  });
});
