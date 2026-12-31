import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Both eyes need an opaque first VR frame and transparent MR without another session. A check sent after a choice
// keeps that choice (XR2-1115), so the next tracked frame shows the chosen MR and both reports follow.
test('live Mode renders the current background in both eyes without another session', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/live-mode-pixels.ts'), name: 'liveModePixels', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Mode fixture</title>'); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=manual&app-preview-panel=${encodeURIComponent(origin)}`;
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, 'document.readyState === "complete"');
    const proof = await evaluate(`(async () => { ${chunk.code}\n return await liveModePixels.default(); })()`);
    t.diagnostic(JSON.stringify(proof));
    assert.deepEqual(proof.errors, []);
    assert.equal(proof.glError, 0);
    assert.equal(proof.selected, 'immersive-ar');
    assert.equal(proof.requests, 1);
    assert.equal(proof.firstRestored, true);
    assert.equal(proof.restored, true);
    assert.equal(proof.confirmedBeforeDraw, false);
    for (let eye = 0; eye < 2; eye++) {
      assert.deepEqual(proof.first[eye], [50, 100, 151, 255]);
      assert.equal(proof.reconciled[eye][3], 0);
      assert.equal(proof.mr[eye][3], 0);
      assert.deepEqual(proof.vr[eye], proof.first[eye]);
      assert.deepEqual(proof.textured[eye], [220, 80, 20, 255]);
      assert.deepEqual(proof.fallback[eye], [22, 43, 64, 255]);
    }
    assert.ok(proof.reports.includes('mode:mr:33333333-3333-4333-8333-333333333333'));
    assert.ok(proof.reports.includes('mode:mr:44444444-4444-4444-8444-444444444444'));
    assert.ok(proof.reports.indexOf('frame') < proof.reports.indexOf('mode:mr:11111111-1111-4111-8111-111111111111'));
    assert.ok(proof.reports.includes('mode:vr:22222222-2222-4222-8222-222222222222'));
  });
});

test('live Output and a layer remake settle in both request orders in one session', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/live-mode-pixels.ts'), name: 'liveModePixels', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Output fixture</title>'); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=manual&app-preview-panel=${encodeURIComponent(origin)}`;
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, 'document.readyState === "complete"');
    const overlap = await evaluate(`(async () => { ${chunk.code}\n return await liveModePixels.liveLayerOverlap(); })()`);
    t.diagnostic(JSON.stringify(overlap));
    assert.equal(overlap.requests, 1);
    assert.equal(overlap.glError, 0);
    assert.deepEqual(overlap.initial, [[50, 100, 151, 255], [50, 100, 151, 255]]);
    assert.deepEqual(overlap.results.map((result: any) => [result.order, result.confirmed, result.sameSession, result.scale, result.width]), [
      ['layer-first', true, true, 1.5, 384],
      ['output-first', true, true, 1, 256],
    ]);
    assert.equal(overlap.results[0].beforeRelease.confirmed, true);
    assert.equal(overlap.results[0].beforeRelease.width, 384);
    for (const eye of overlap.results[0].beforeRelease.eyes) assert.equal(eye[3], 0);
    assert.equal(overlap.results[1].beforeRelease.confirmed, true);
    assert.equal(overlap.results[1].beforeRelease.width, 384);
    assert.deepEqual(overlap.results[1].beforeRelease.eyes, overlap.initial);
    for (const eye of overlap.results[0].eyes) assert.equal(eye[3], 0);
    assert.deepEqual(overlap.results[1].eyes, overlap.initial);
  });
});

// Refused or non-alpha AR can enter native VR only after an explicit recovery.
test('live entry retains opt-outs and offers deliberate native VR recovery', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/live-mode-entry.ts'), name: 'liveModeEntry', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Mode fixture</title>'); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const managed = `${origin}/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=manual&app-preview-panel=${encodeURIComponent(origin)}`;
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const scenario of ['unsupported', 'denied', 'nonalpha', 'optout', 'published'] as const) {
      await navigate(scenario === 'published' ? `${origin}/` : managed, 'document.readyState === "complete"');
      const proof = await evaluate(`(async () => { ${chunk.code}\n return await liveModeEntry(${JSON.stringify(scenario)}); })()`);
      t.diagnostic(`${scenario}: ${JSON.stringify(proof)}`);
      assert.equal(proof.presenting, true, scenario);
      if (scenario === 'denied' || scenario === 'nonalpha') {
        assert.equal(proof.selected, 'immersive-ar');
        assert.deepEqual(proof.beforeRecovery, ['immersive-ar']);
        assert.equal(proof.recoveryButton, true);
        assert.deepEqual(proof.requests, ['immersive-ar', 'immersive-vr']);
        assert.ok(proof.reports.includes('vr-recovery'));
      } else {
        assert.equal(proof.selected, 'immersive-vr');
        assert.deepEqual(proof.requests, ['immersive-vr']);
        assert.equal(proof.recoveryButton, false);
        if (scenario !== 'published') assert.ok(proof.reports.includes(scenario === 'optout' ? 'mode-opt-out' : 'mode-no-ar'));
      }
      assert.equal(proof.currentMode, 'immersive-vr');
    }
  });
});
