import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: the recorded-input spec's shared isolated replay clock - replay release grace follows the shared replay
// position, not wall time, and the live input clock returns once replay is released.
for (const pause of [true, false]) {
  test(`actual Hands interaction grace follows frozen input during ${pause ? 'Pause/Resume' : 'buffering'} and restores the live clock`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
    const home = await temporaryDirectory(t, { prefix: 'hands-clock-home' });
    const app = createServer({ repo: REPO, workspace: home, port: await freePort() });
    await new Promise<void>(r => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', r));
    onTeardown(t, async () => { await app.close(); });
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(app.url + 'hands/', `document.body?.dataset.handsView==='ready'`);
      await evaluate(`(async () => { window.view = (await import('/pages/hands.js')).handsPage.view; })()`);
      // The view admits a session only after a drawn frame applies the page's hand profile. On a loaded runner that
      // frame comes after the view reports ready, so frames are parked only once the profile is applied.
      const profiled = () => evaluate('view.profile !== null');
      for (let n = 0; n < 200 && !await profiled(); n++) await sleep(50);
      assert.equal(await profiled(), true, 'the page applies its hand profile before frames are parked');
      await evaluate('window.requestAnimationFrame = () => 0');
      await sleep(100); // Park the one already-scheduled frame; input processing is not a render clock.
      await evaluate(`(async () => {
        const THREE = await import('three'), { PinchTarget } = await import('/sdk/interaction/core/targets.js');
        if (!view.beginSession({ epoch: 'synthetic', source: { owner: 'fixture', id: 'hands' } })) throw new Error('The Hands view refused the session');
        view.beginRecorded(0, 'fixture'); view.completeRecorded();
        view.testTargets.forEach(target => target.enabled = false);
        window.ix = view.interaction; window.target = ix.add(new PinchTarget(new THREE.Object3D(), { radius: .05 }));
        target.tuning.pinchReleaseGrace = .5;
        window.trace = []; target.on(event => trace.push({ type: event.type, reason: event.reason }));
        // Synthetic measured scene hands drive the REAL view-owned interactor. No input/global clock is patched.
        window.drive = (sequence, pinching) => {
          const p = new THREE.Vector3(), hand = { id: 99, handedness: 'right', keypoints: [], rawKeypoints: [],
            observations: { confidence: Array(21).fill(1), supported: Array(21).fill(true), ageMs: Array(21).fill(0) },
            pinching, pinchStrength: pinching ? 1 : 0, grabbing: false, tip: [0,0,0], pinchPoint: [0,0,0], coasting: false, lastSeen: 0 };
          ix.update([{ hand, points: Array.from({ length: 21 }, () => p.clone()), tip: p, pinchPoint: p,
            palm: { position: p, quaternion: new THREE.Quaternion() } }], 1, { sequence, visible: true });
        };
        drive(1, false); drive(2, true); drive(3, false);
      })()`);
      assert.equal(await evaluate('target.state.held'), true);
      if (pause) await evaluate('view.recordedPause(true)');
      await sleep(650);
      const frozen = await evaluate(`(() => {
        ${pause ? 'view.recordedPause(false);' : 'view.recordedPosition(0);'}
        drive(4, false); return { held: target.state.held, trace, replaying: view.replaying };
      })()`);
      assert.equal(frozen.replaying, true); assert.equal(frozen.held, true, 'wall time cannot exhaust replay release grace at an unchanged shared position');
      assert.deepEqual(frozen.trace.map((event: any) => event.type), ['start']);
      await evaluate('view.releaseRecorded(); trace.length = 0; drive(5, false); drive(6, true); drive(7, false)');
      assert.equal(await evaluate('target.state.held'), true);
      await sleep(650);
      const live = await evaluate('(() => { drive(8, false); return { held: target.state.held, trace, replaying: view.replaying }; })()');
      assert.equal(live.replaying, false); assert.equal(live.held, false, 'the same callback follows ingress clock restoration, not the retired frozen clock');
      assert.deepEqual(live.trace.map((event: any) => event.type), ['start', 'end']);
      assert.equal(live.trace.at(-1).reason, 'release');
    });
  });
}
