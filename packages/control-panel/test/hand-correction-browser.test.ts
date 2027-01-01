import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { readHandsState } from '../src/hands-state.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
import { decodeMessage } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';

test('correction reuses layer controls, stays Off by default and saves without capture or altering mesh/adjustment drafts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'correction-browser' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.captureCalls=0;if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('forbidden')};` });
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/experimental-refiner')`);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer]').hidden`), true);
    assert.equal(await evaluate(`JSON.parse(document.querySelector('#hands-layer-picker').dataset.labels)['core/experimental-refiner']`), 'Smoothing');
    await assert.rejects(fs.stat(path.join(workspace, 'config/hands/profile.json')), /ENOENT/);
    await evaluate(`{ const draft=document.querySelector('[data-field="sizeFactor"]');draft.value='.9';draft.dispatchEvent(new Event('input',{bubbles:true}));const select=document.querySelector('#hands-layer-value');select.value='core/experimental-refiner';select.dispatchEvent(new Event('change',{bubbles:true})); }`);
    for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('#hands-correction-root').dataset.dirty==='false' && document.querySelector('#hands-correction-root').dataset.saving==='false'`)) break; await sleep(30); }
    let state = await readHandsState(core, workspace); assert.deepEqual((state.raw.correction as any).layers.map((l: any) => l.key), [{ owner: 'core', id: 'experimental-refiner' }]);
    assert.equal(state.profile.sizeFactor, 1); assert.equal(state.raw.postprocessing, undefined);
    assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '.9');
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root .hands-mesh-layer')!==null`), true);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-correction-context]')`), null);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root #hands-mesh-color')===null`), true);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer]').hidden && document.querySelector('#hands-correction-root').dataset.saving==='false'`)) break; await sleep(30); }
    state = await readHandsState(core, workspace); assert.deepEqual((state.raw.correction as any).layers, []);
    assert.equal(await evaluate('captureCalls'), 0); assert.equal(app.panel.handSessions.busy, false); assert.equal(app.panel.runner.busy, false);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: a saved format 1 preset opens on the Hands page as one Smoothing card with its saved values (XR2-50 layer-stack); an Off, empty or missing-module record never adds a second layer or breaks the page.
const v1Library = (correction: object) => ({ version: 1, selected: 'p-old', presets: [{ id: 'p-old', name: 'Old', provider: null, profile: {}, postprocessing: { version: 1, selected: null, settings: {} }, correction }] });
async function openWithV1(t: import('node:test').TestContext, correction: object) {
  const workspace = await temporaryDirectory(t, { prefix: 'correction-v1' }), core = path.resolve(import.meta.dirname, '../../..');
  await fs.mkdir(path.join(workspace, 'config/hands'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'config/hands/presets.json'), JSON.stringify(v1Library(correction)));
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  return { port, workspace };
}
const smoothingKey = { owner: 'core', id: 'experimental-refiner' };
test('a format 1 preset opens as one Smoothing card with its saved values', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { port } = await openWithV1(t, { version: 1, selected: smoothingKey, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 0 } } } });
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-correction-root [data-correction-layer]')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-title]').textContent.trim()`), 'Smoothing');
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-mesh-field="prediction"]').value`), '0');
    assert.equal(await evaluate(`[...document.querySelectorAll('[data-correction-layer-title]')].filter(e => e.getClientRects().length > 0).length`), 1, 'one layer, no Constraints card');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});
// Three Chrome starts, each with its own startup allowance: one per case.
test('a format 1 preset with correction Off keeps one switched-off card, no module adds none and a missing module shows one card marked missing', { skip: !process.env.XRB_TEST_BROWSER, timeout: 3 * BROWSER_STARTUP_MS + 90000 }, async t => {
  const cases = [{ correction: { version: 1, selected: smoothingKey, enabled: false, settings: {} }, cards: ['Smoothing'] }, { correction: { version: 1, selected: null, settings: {} }, cards: [] }, { correction: { version: 1, selected: { owner: 'workspace:gone', id: 'missing' }, settings: {} }, cards: ['workspace:gone/missing (missing)'] }];
  for (const { correction, cards } of cases) {
    const { port } = await openWithV1(t, correction);
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-layer-picker')`);
      await evaluate(`document.querySelector('[data-tab="post"]').click()`);
      const shown = () => evaluate(`[...document.querySelectorAll('[data-correction-layer-title]')].filter(e => e.getClientRects().length > 0).map(e => e.textContent.trim())`) as Promise<string[]>;
      for (let i = 0; i < 50 && JSON.stringify(await shown()) !== JSON.stringify(cards); i++) await sleep(100);
      assert.deepEqual(await shown(), cards, JSON.stringify(correction));
      await sleep(300);
      assert.deepEqual(await shown(), cards, 'and it stays so');
      if (cards[0] === 'Smoothing') assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-enabled]').checked`), false);
      await evaluate(`dispatchEvent(new Event('pagehide'))`);
    });
  }
});

// Intent: Constraints works alone through its own card, with its six settings and a saved choice.
test('the picker offers Constraints, its card shows the six settings and the choice saves', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'constraints-browser' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/constraints')`);
    assert.equal(await evaluate(`JSON.parse(document.querySelector('#hands-layer-picker').dataset.labels)['core/constraints']`), 'Constraints');
    await evaluate(`{const select=document.querySelector('#hands-layer-value');select.value='core/constraints';select.dispatchEvent(new Event('change',{bubbles:true}));}`);
    for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('#hands-constraints-root').dataset.dirty==='false' && document.querySelector('#hands-constraints-root').dataset.saving==='false'`)) break; await sleep(30); }
    const state = await readHandsState(core, workspace); assert.deepEqual((state.raw.correction as any).layers.map((l: any) => l.key), [{ owner: 'core', id: 'constraints' }]);
    const labels = await evaluate(`[...document.querySelectorAll('#hands-constraints-root .ds-field-label, #hands-constraints-root .hands-setting-label')].map(x => x.textContent.trim()).join('|')`) as string;
    for (const label of ['Finger hinge', 'Joint limits', 'Spread limit', 'DIP follows PIP', 'Thumb hinges', 'Fingertip hold']) assert.ok(labels.includes(label), `${label} in ${labels}`);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: hands-module spec, Correction mode agrees and Raw comparison. The uncorrected row is named by the skeleton
// provider (scenario A filter is on), so the test finds it by its choice key, never by its wording.
test('checked correction drives the same app/Hands pose and the existing raw checkbox only changes drawing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'correction-compare' }), core = path.resolve(import.meta.dirname, '../../..'), plugin = path.join(workspace, 'plugins/example');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Example', type: 'plugin', version: '1.0.0', handCorrection: { version: 1, id: 'clean', label: 'Example correction', module: 'main.js', settingsVersion: 1, filteringPolicy: 'pre-filter', settings: [] } }));
  await fs.writeFile(path.join(plugin, 'main.js'), `export default {filteringPolicy:'pre-filter',create(){return {process(c){return {version:1,token:c.token,hands:c.hands.map(h=>({id:h.id,handedness:h.handedness,keypoints:h.keypoints.map((p,j)=>j===8?[p[0]+.015,p[1],p[2]]:p),provenance:h.keypoints.map((p,j)=>({kind:j===8?'constrained':'unchanged',reason:'fixture',residualM:null}))}))}},sample(){throw Error('unused')},reset(){},dispose(){}}}};`);
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  const live = new LiveHands(handProfile(), 'a'.repeat(64)); panel.liveHands = live;
  onTeardown(t, async () => { await app.close(); live.close(); });
  const descriptor = await panel.correctionArtifacts.prepare(core, workspace, { version: 2, layers: [{ key: { owner: 'workspace:example', id: 'clean' }, enabled: true, settings: null }] }, live.envelope.runId, 'core/test', `http://127.0.0.1:${port}`);
  assert.ok(descriptor?.layers[0]?.url, descriptor?.layers[0]?.problem ?? 'No checked correction artifact');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('workspace:example/clean')`);
    await evaluate(`{const select=document.querySelector('#hands-layer-value');select.value='workspace:example/clean';select.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await evaluate(`new Promise((resolve, reject) => {
      const root = document.querySelector('#hands-correction-root');
      const timer = setTimeout(() => {
        observer.disconnect(); reject(Error('Correction choice did not settle with a raw comparison control'));
      }, 3000);
      const settle = () => {
        if (root.dataset.saving !== 'false' || root.dataset.dirty !== 'false' || !document.querySelector('#hands-correction-root [data-layer-input]')) return;
        observer.disconnect(); clearTimeout(timer); resolve();
      };
      const observer = new MutationObserver(settle);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-saving', 'data-dirty'] });
      settle();
    })`);
    const raw = decodeMessage(handsMessage([{ id: 1, at: [0, -.05, .1] }]));
    const result = await evaluate(`(async () => {
      const { handsPage } = await import('/pages/hands.ts');
      const { HandCorrectionLoader } = await import('/sdk/hand-correction-loader.js');
      const { HandInput } = await import('/sdk/hands.js');
      const { HandFrameIngress } = await import('/sdk/hand-source.js');
      const { handProfile } = await import('/sdk/hand-profile.js');
      const loader = new HandCorrectionLoader(location.origin), descriptor = ${JSON.stringify(descriptor)};
      await loader.load(descriptor);
      if (loader.problem) throw Error(loader.problem);
      const appIngress = new HandFrameIngress(new HandInput(), 'native');
      const profile = { sizeFactor: .8, offsetMm: { x: 10, y: 0, z: 0 } };
      appIngress.profile = handProfile(profile);
      appIngress.configureCorrectionLayers(loader.layers);
      const view = handsPage.view, epoch = 'comparison', provider = 'core/test';
      if (!await view.setProfile(profile, { correction: descriptor })) throw Error('Hands did not apply the comparison profile');
      if (!view.beginSession({ epoch, source: { owner: 'core', id: 'test' } })) throw Error('Hands did not start the comparison session');
      const toggleRaw = () => document.querySelector('#hands-correction-root [data-layer-input]').click();
      toggleRaw();
      const frame = ${JSON.stringify(raw)};
      let samplePageMs;
      for (let sequence = 1; sequence <= 18; sequence++) {
        const at = performance.now();
        frame.seq = sequence; frame.captureTimeMs = at; frame.hostTimeMs = at + 1;
        // Pose parity does not measure the 2 ms callback budget. Freeze the clock only during the two synchronous pushes;
        // the runtime ingress tests exercise real bypass and latching with an explicit overrun.
        performance.now = () => at;
        try {
          if (!view.pushFrame({ epoch, sequence, frame, capturePageMs: at })) throw Error('Hands rejected capture ' + sequence);
          if (!appIngress.push('native', frame, at, appIngress.generation, { provider, epoch, sequence })) throw Error('App rejected capture ' + sequence);
        } finally { delete performance.now; }
        samplePageMs = await new Promise(requestAnimationFrame);
      }
      const state = {
        handsCorrection: view.correctionState, appCorrection: appIngress.correctionState,
        visible: view.rawComparisonVisible, pair: view.rawComparison,
        hands: structuredClone(view.currentHands), appHands: appIngress.sample(samplePageMs),
      };
      toggleRaw();
      await new Promise(requestAnimationFrame);
      state.hidden = !view.rawComparisonVisible;
      state.after = structuredClone(view.currentHands);
      toggleRaw();
      window.comparisonFixture = { view, appIngress, loader };
      return state;
    })()`);
    assert.equal(result.handsCorrection.state, 'active', JSON.stringify(result.handsCorrection));
    assert.equal(result.appCorrection.state, 'active', JSON.stringify(result.appCorrection));
    assert.equal(result.visible, true);
    assert.equal(result.hidden, true);
    const handsPose: number[][] = result.hands[0].keypoints, appPose: number[][] = result.appHands[0].keypoints;
    // The independently sampled poses can round differently below display precision. Use the same metre tolerance as the measured correction.
    const coordinateToleranceM = 1e-12;
    assert.equal(handsPose.length, appPose.length, 'the poses have the same number of joints');
    for (const [joint, point] of handsPose.entries()) {
      assert.equal(point.length, 3, `Hands joint ${joint} is xyz`);
      assert.equal(appPose[joint].length, 3, `app joint ${joint} is xyz`);
      for (const [axis, coordinate] of point.entries()) {
        const expected = appPose[joint][axis];
        assert.ok(Number.isFinite(coordinate) && Number.isFinite(expected) && Math.abs(coordinate - expected) < coordinateToleranceM,
          `joint ${joint} axis ${axis}: Hands ${coordinate} m vs app ${expected} m (tolerance ${coordinateToleranceM} m)`);
      }
    }
    assert.deepEqual(result.after[0].keypoints, result.hands[0].keypoints);
    const fingertip = result.pair.hands[0];
    const deltaM = fingertip.correctedAdjustedKeypoints[8][0] - fingertip.rawAdjustedKeypoints[8][0];
    const shownDeltaM = result.hands[0].keypoints[8][0] - fingertip.rawAdjustedKeypoints[8][0];
    assert.ok(Math.abs(deltaM - .012) < coordinateToleranceM, `Compared fingertip displacement: ${deltaM} m`);
    assert.ok(Math.abs(shownDeltaM - .012) < coordinateToleranceM, `Displayed fingertip displacement: ${shownDeltaM} m`);
    t.diagnostic(`Hands and app correction active; poses match; raw drawing visible then hidden; displayed fingertip displacement: ${shownDeltaM} m.`);
    await evaluate(`document.querySelector('[role="tab"][data-tab="post"]').click()`);
    assert.equal(await evaluate(`(()=>{comparisonFixture.view.clearSession();comparisonFixture.appIngress.close();comparisonFixture.loader.close();return comparisonFixture.view.rawComparison===null&&!comparisonFixture.view.rawComparisonVisible})()`), true);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: Smoothing and Constraints run together from the Layers tab; Display lists both layers, each in its own colour, and the
// Constraints card's Show row offers Joint axes (owner's ask: Joint axes belongs to Constraints, not Display).
test('Smoothing and Constraints are added side by side, neither adds a Display row, and Input skeleton and Joint axes are in the cards', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layer-stack-browser' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/constraints')`);
    const settle = async (root: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('${root}').dataset.dirty==='false' && document.querySelector('${root}').dataset.saving==='false'`)) return; await sleep(30); } };
    const rows = () => evaluate(`[...document.querySelectorAll('.hands-display-check')].map(x => x.textContent.trim())`) as Promise<string[]>;
    const jointAxes = () => evaluate(`(() => { const box = document.querySelector('#hands-constraints-root [data-joint-axes]'); return box && { enabled: !box.disabled, label: box.closest('label').textContent.trim() }; })()`) as Promise<{ enabled: boolean; label: string } | null>;
    const pick = (root: string, key: string) => evaluate(`{const select=document.querySelector('#hands-layer-value');select.value='${key}';select.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await pick('#hands-correction-root', 'core/experimental-refiner'); await settle('#hands-correction-root');
    await pick('#hands-constraints-root', 'core/constraints'); await settle('#hands-constraints-root');
    const state = await readHandsState(core, workspace);
    assert.deepEqual((state.raw.correction as any).layers.map((l: any) => l.key.id), ['experimental-refiner', 'constraints'], 'both layers are saved in the order added');
    for (let i = 0; i < 100 && !(await jointAxes())?.enabled; i++) await sleep(30);
    assert.deepEqual(await rows(), ['Skeleton'], 'Display keeps its one Skeleton row when layers are added');
    assert.deepEqual(await evaluate(`['#hands-correction-root', '#hands-constraints-root'].map(root => document.querySelector(root + ' [data-layer-input]')?.closest('label').textContent.trim())`), ['Input skeleton', 'Input skeleton'], 'each skeleton card offers Input skeleton');
    // Display box: no headings. Display tab: the Skeleton heading's switch and the Skeleton box stay in step. Cards: On/Off words and a bin.
    assert.equal(await evaluate(`document.querySelectorAll('#hands-display .hands-display-group').length`), 0, 'the Display box has no group headings');
    const skeletonOn = () => evaluate(`[document.querySelector('[data-skeleton-shown]').checked, document.querySelector('#hands-display input[type=checkbox]').checked]`) as Promise<boolean[]>;
    assert.deepEqual(await skeletonOn(), [true, true]);
    await evaluate(`document.querySelector('[data-skeleton-shown]').click()`);
    for (let i = 0; i < 100 && (await skeletonOn())[1]; i++) await sleep(30);
    assert.deepEqual(await skeletonOn(), [false, false], 'the header switch turns the Skeleton box off');
    await evaluate(`document.querySelector('#hands-display input[type=checkbox]').click()`);
    for (let i = 0; i < 100 && !(await skeletonOn())[0]; i++) await sleep(30);
    assert.deepEqual(await skeletonOn(), [true, true], 'the Skeleton box turns the header switch on');
    assert.deepEqual(await evaluate(`['#hands-correction-root', '#hands-constraints-root'].map(root => { const card = document.querySelector(root + ' [data-correction-layer]'); return [getComputedStyle(card.querySelector('.ds-switch-state[data-state="on"]')).display !== 'none', !!card.querySelector('[data-correction-layer-remove] svg path[d^="M3 4h10"]')]; })`), [[true, true], [true, true]], 'each card shows On and a bin');
    assert.deepEqual(await jointAxes(), { enabled: true, label: 'Joint axes' }, 'the Constraints card offers Joint axes while Constraints is last');
    assert.equal(await evaluate(`!!document.querySelector('#hands-correction-root [data-joint-axes]')`), false, 'the Smoothing card has no Joint axes');
    const swatchColors = await evaluate(`['#hands-correction-root', '#hands-constraints-root'].map(root => getComputedStyle(document.querySelector(root + ' [data-corrective-swatch]')).backgroundColor)`) as string[];
    assert.notEqual(swatchColors[0], swatchColors[1], `each layer has its own colour: ${swatchColors}`);
    const picker = await evaluate(`({ groups: Object.values(JSON.parse(document.querySelector('#hands-layer-picker').dataset.groups)), disabled: document.querySelector('#hands-layer-picker').dataset.disabled })`) as { groups: string[]; disabled: string };
    assert.deepEqual(picker.groups.slice(0, 2), ['Skeleton', 'Skeleton']);
    assert.equal(picker.disabled, 'core/experimental-refiner|core/constraints', 'an added layer is greyed in the picker');
    await evaluate(`document.querySelector('#hands-constraints-root [data-correction-layer-remove]').click()`); await settle('#hands-constraints-root');
    assert.deepEqual(await rows(), ['Skeleton'], 'removing a layer leaves the one Skeleton row');
    const saved = async () => ((await readHandsState(core, workspace)).raw.correction as any).layers.map((l: any) => l.key.id);
    for (let i = 0; i < 100 && (await saved()).length !== 1; i++) await sleep(30);
    assert.deepEqual(await saved(), ['experimental-refiner']);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: dragging a skeleton card on the Hands page saves the run order in the preset; the Display rows follow the new order, the
// Constraints card's Joint axes is offered only while Constraints is last, and the order and a collapsed card are kept after a reload.
test('a skeleton card dragged on the Hands page saves the run order, and the order and a collapsed card survive a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layer-order-browser' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const url = `http://127.0.0.1:${port}/hands/`;
    // Room for both cards beside the viewer, so the drag happens on screen.
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(url, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/constraints')`);
    const settle = async (root: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('${root}').dataset.dirty==='false' && document.querySelector('${root}').dataset.saving==='false'`)) return; await sleep(30); } };
    const pick = (root: string, key: string) => evaluate(`{const select=document.querySelector('#hands-layer-value');select.value='${key}';select.dispatchEvent(new Event('change',{bubbles:true}));}`);
    const rows = () => evaluate(`[...document.querySelectorAll('.hands-display-check')].map(x => x.textContent.trim())`) as Promise<string[]>;
    const axesEnabled = () => evaluate(`!document.querySelector('#hands-constraints-root [data-joint-axes]').disabled`) as Promise<boolean>;
    const saved = async () => ((await readHandsState(core, workspace)).raw.correction as any)?.layers?.map((l: any) => l.key.id) ?? [];
    const cards = () => evaluate(`[...document.querySelectorAll('[data-layer-group="skeleton"] [data-correction-layer]')].filter(c => !c.hidden).map(c => [c.querySelector('strong').textContent, c.hasAttribute('data-collapsed'), !c.querySelector('[data-layer-body]').hidden])`) as Promise<[string, boolean, boolean][]>;
    await pick('#hands-correction-root', 'core/experimental-refiner'); await settle('#hands-correction-root');
    await pick('#hands-constraints-root', 'core/constraints'); await settle('#hands-constraints-root');
    for (let i = 0; i < 100 && !(await axesEnabled()); i++) await sleep(30);
    assert.deepEqual(await rows(), ['Skeleton'], 'Display has no row per layer');
    // The first layer in run order receives the tracker's skeleton ('raw'); the next receives the first layer's ('layer').
    const inputChoice = async (root: string) => {
      await evaluate(`document.querySelector('${root} [data-layer-input]').click()`);
      for (let i = 0; i < 100; i++) {
        const value = await evaluate(`document.querySelector('#hands-display-options').value`) as string, choice = ['raw', 'layer'].find(key => value.includes(key));
        if (choice) { await evaluate(`document.querySelector('${root} [data-layer-input]').click()`); return choice; }
        await sleep(30);
      }
      return null;
    };
    assert.deepEqual([await inputChoice('#hands-correction-root'), await inputChoice('#hands-constraints-root')], ['raw', 'layer'], 'the cards draw their input skeletons in run order');
    assert.equal(await axesEnabled(), true, 'with Constraints last, its joint frames are offered');
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    await evaluate(`document.querySelector('#hands-correction-root [data-layer-collapse]').click()`);
    assert.deepEqual(await cards(), [['Smoothing', true, false], ['Constraints', false, true]], 'Smoothing folds to its header');
    const box = (selector: string) => evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`) as Promise<{ x: number; y: number; width: number; height: number }>;
    const grip = await box('#hands-constraints-root [data-layer-grip]'), target = await box('#hands-correction-root [data-correction-layer]');
    const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, to = { x: from.x, y: target.y + 4 };
    assert.equal(await evaluate(`document.elementFromPoint(${from.x}, ${from.y})?.closest('[data-layer-grip]') === document.querySelector('#hands-constraints-root [data-layer-grip]')`), true, 'the grip is on screen');
    // Each card re-reads the stack every second. Hosted runs failed when such a read began before the reorder was saved and
    // answered after it, so the test forces that order: the save waits until a read has its answer, and the read's answer
    // reaches the page only on release.
    await evaluate(`(() => {
      const fetch = window.fetch.bind(window), answered = Promise.withResolvers(), released = Promise.withResolvers(), delivered = Promise.withResolvers();
      const probe = window.reorderProbe = { release: released.resolve, delivered: delivered.promise, heldOrder: null };
      let phase = 'idle', held = 0, handed = 0;
      window.fetch = async (url, options) => {
        if (new URL(url, location.href).pathname !== '/api/hands/correction') return fetch(url, options);
        const method = options?.method ?? 'GET';
        if (method === 'PUT' && phase === 'idle' && JSON.parse(options.body).order) { phase = 'reading'; await answered.promise; phase = 'writing'; return fetch(url, options); }
        if (method !== 'GET' || phase !== 'reading') return fetch(url, options);
        held++;
        const answer = await fetch(url, options), text = await answer.text();
        probe.heldOrder ??= JSON.parse(text).choice?.layers?.map(layer => layer.key.id) ?? null;
        answered.resolve();
        await released.promise;
        const response = new Response(text, { status: answer.status, headers: { 'content-type': 'application/json' } }), json = response.json.bind(response);
        // The page takes the answer in microtasks after json(): a task queued once json() settles runs after the page took it.
        response.json = () => json().finally(() => setTimeout(() => { if (++handed === held) delivered.resolve(); }));
        return response;
      };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y + (to.y - from.y) * i / 8, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', clickCount: 1 });
    for (let i = 0; i < 100 && (await saved())[0] !== 'constraints'; i++) await sleep(30);
    assert.deepEqual(await saved(), ['constraints', 'experimental-refiner'], 'the preset keeps the dragged order');
    assert.deepEqual(await evaluate('reorderProbe.heldOrder'), ['experimental-refiner', 'constraints'], 'a read begun before the save answered with the old order');
    await evaluate('reorderProbe.release()'); await evaluate('reorderProbe.delivered');
    assert.deepEqual(await rows(), ['Skeleton'], 'Display still has the one Skeleton row');
    assert.deepEqual((await cards()).map(([title]) => title), ['Constraints', 'Smoothing'], 'the dragged card stays first');
    assert.equal(await axesEnabled(), false, 'with Smoothing last, Joint axes is not offered');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
    await navigate(url, `document.body?.dataset.handsView==='ready' && document.querySelector('#hands-constraints-root [data-correction-layer]')?.hidden===false && document.querySelector('#hands-correction-root [data-correction-layer]')?.hidden===false`);
    assert.deepEqual(await cards(), [['Constraints', false, true], ['Smoothing', true, false]], 'after a reload the cards keep the saved order and Smoothing stays folded');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: picking one skeleton layer while the other is still saving keeps both (add-layer-picker's adverse case).
test('picking Constraints while Smoothing is still saving keeps both layers', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layer-stack-race' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/constraints')`);
    // Hold the first real PUT until the second pick, independently of browser or server speed.
    await evaluate(`(() => {
      const fetch = window.fetch.bind(window);
      const started = Promise.withResolvers(), held = Promise.withResolvers(), completed = Promise.withResolvers();
      const probe = window.layerSaveProbe = { started: started.promise, release: held.resolve, completed: completed.promise, peak: 0 };
      let calls = 0, pending = 0;
      const statuses = [];
      window.fetch = async (url, options) => {
        if (options?.method !== 'PUT' || new URL(url, location.href).pathname !== '/api/hands/correction') return fetch(url, options);
        const first = ++calls === 1;
        probe.peak = Math.max(probe.peak, ++pending);
        try {
          if (first) { started.resolve(); await held.promise; }
          const response = await fetch(url, options);
          statuses.push(response.status);
          if (statuses.length === 2) completed.resolve(statuses);
          return response;
        } finally { pending--; }
      };
    })()`);
    const pick = (key: string) => evaluate(`{
      const picker = document.querySelector('#hands-layer-value');
      picker.value = ${JSON.stringify(key)};
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    }`);
    await pick('core/experimental-refiner');
    await evaluate('layerSaveProbe.started');
    await pick('core/constraints');
    assert.equal(await evaluate(`document.querySelector('#hands-constraints-root').dataset.dirty`), 'true', 'the second pick is queued while the first save is held');
    await evaluate('layerSaveProbe.release()');
    assert.deepEqual(await evaluate('layerSaveProbe.completed'), [200, 200], 'both real writes succeed');
    // Reading the profile while a PUT replaces it can deny Windows that rename.
    await evaluate(`new Promise(resolve => {
      const cards = [...document.querySelectorAll('#hands-correction-root, #hands-constraints-root')];
      const settle = () => {
        if (!cards.every(card => card.dataset.saving === 'false' && card.dataset.dirty === 'false')) return;
        observer.disconnect();
        resolve();
      };
      const observer = new MutationObserver(settle);
      for (const card of cards) observer.observe(card, { attributes: true, attributeFilter: ['data-saving', 'data-dirty'] });
      settle();
    })`);
    assert.equal(await evaluate('layerSaveProbe.peak'), 1, 'the page sends one save at a time');
    const state = await readHandsState(core, workspace);
    assert.deepEqual((state.raw.correction as { layers: { key: { id: string } }[] }).layers.map(layer => layer.key.id),
      ['experimental-refiner', 'constraints'], 'both layers persist in the order picked');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});

// Intent: a browser that saved the old Display choices (`raw`: the tracker's own skeleton beside the corrected one, `layer`: the first
// layer's output) opens to the same picture as before. The first skeleton card's Input skeleton is `raw`, the second's is `layer`, and
// the header switch is `skeleton`; any other old value is ignored, so no box shows a different layer's skeleton.
test('an old saved raw or layer Display choice shows as the matching card\'s Input skeleton and the header switch', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'old-display-values' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const url = `http://127.0.0.1:${port}/hands/`, ready = `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/constraints')`;
    const settle = async (root: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('${root}').dataset.dirty==='false' && document.querySelector('${root}').dataset.saving==='false'`)) return; await sleep(30); } };
    const pick = (key: string) => evaluate(`{const select=document.querySelector('#hands-layer-value');select.value='${key}';select.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await navigate(url, ready);
    await pick('core/experimental-refiner'); await settle('#hands-correction-root');
    await pick('core/constraints'); await settle('#hands-constraints-root');
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
    // [stored value, header switch, Smoothing (first) Input skeleton, Constraints (second) Input skeleton]
    const cases: Array<[string | null, boolean, boolean, boolean]> = [
      [null, true, false, false], ['["skeleton","mesh"]', true, false, false], ['["skeleton","raw","mesh"]', true, true, false],
      ['["skeleton","raw","layer","mesh"]', true, true, true], ['["raw","layer"]', false, true, true], ['["layer"]', false, false, true], ['["raw"]', false, true, false],
    ];
    for (const [stored, ...expected] of cases) {
      await evaluate(`${stored === null ? `localStorage.removeItem('xrb.hands.display')` : `localStorage.setItem('xrb.hands.display', ${JSON.stringify(stored)})`}`);
      await navigate(url, `${ready} && !!document.querySelector('#hands-constraints-root [data-layer-input]') && !document.querySelector('#hands-constraints-root [data-layer-input]').disabled`);
      assert.deepEqual(await evaluate(`[document.querySelector('[data-skeleton-shown]').checked, ...['#hands-correction-root', '#hands-constraints-root'].map(root => document.querySelector(root + ' [data-layer-input]').checked)]`), expected, `saved ${stored}`);
      await evaluate(`dispatchEvent(new Event('pagehide'))`);
    }
  });
});
