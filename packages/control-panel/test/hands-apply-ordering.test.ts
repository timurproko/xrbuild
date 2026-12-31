import assert from 'node:assert/strict';
import path from 'node:path';
import { once } from 'node:events';
import test, { type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { saveHandsState, readHandsState } from '../src/hands-state.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
import { MSG_HAND_PROFILE_ACK, MSG_SET_HAND_PROFILE, decodeProfileControl, encodeProfileControl } from '@app/runtime/core';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'hands-ordering' });
  const core = path.resolve(import.meta.dirname, '../../..'), workspace = path.join(root, 'workspace');
  const state = await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fake metadata only' }], error: null, rejected: [] });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const base = `http://127.0.0.1:${port}`;
  const get = async (presetId?: string) => {
    const url = new URL('/api/hands', base);
    if (presetId) url.searchParams.set('presetId', presetId);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    return response.json();
  };
  const apply = async (x: number) => { const current = await get(); return fetch(base + '/api/hands/apply', { method: 'POST', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: current.revision, profile: { offsetMm: { x } } }) }); };
  return { core, workspace, panel, app, base, state, get, apply, close: async () => { await app.close(); } };
}
async function until(evaluate: (expression: string) => Promise<any>, expression: string) {
  for (let i = 0; i < 240; i++) { if (await evaluate(expression)) return; await sleep(25); }
  assert.fail(expression);
}
const commitX = (x: number) => `(()=>{const e=document.querySelector('[data-field="offsetMm.x"]');e.value='${x}';e.dispatchEvent(new Event('change',{bubbles:true}));})()`;
const settled = `document.querySelector('#hands-adjustments-root').dataset.dirty==='false' && document.querySelector('#hands-adjustments-root').dataset.saving==='false'`;
class AckSocket {
  binaryType = ''; onopen: any; onmessage: any; onerror: any; onclose: any;
  constructor(_url: string) { queueMicrotask(() => this.onopen?.()); }
  send(data: ArrayBuffer) { const ack = decodeProfileControl(data, MSG_SET_HAND_PROFILE); queueMicrotask(() => this.onmessage?.({ data: encodeProfileControl(MSG_HAND_PROFILE_ACK, ack) })); }
  close() {}
}

// Control which real signal reaches the editor first even if Chrome or the panel is delayed.
function orderOwnNotification(ordering: 'before' | 'after') {
  return `(() => {
    const before = ${ordering === 'before'};
    const notice = Promise.withResolvers();
    const audit = window.ownChange = { connected: () => false, revision: null };
    window.EventSource = class extends EventSource {
      addEventListener(type, listener, options) {
        if (type !== 'hands-changed') return super.addEventListener(type, listener, options);
        audit.connected = () => this.readyState === EventSource.OPEN;
        return super.addEventListener(type, event => {
          if (audit.revision) return listener(event);
          const dispatch = () => {
            audit.revision = JSON.parse(event.data).revision;
            audit.saving = document.querySelector('#hands-adjustments-root').dataset.saving;
            listener(event);
            notice.resolve();
          };
          if (before) dispatch(); else audit.release = dispatch;
        }, options);
      }
    };
    if (before) {
      const fetchResponse = window.fetch;
      window.fetch = async (...args) => {
        const response = await fetchResponse(...args);
        if (args[0] === '/api/hands/apply' && response.ok) await notice.promise;
        return response;
      };
    }
  })()`;
}

// Hands' Honest Apply contract: an own notification cannot turn a runtime save into a conflict or hide a delivery failure.
for (const ordering of ['before', 'after'] as const) for (const delivery of ['failed', 'applied', 'old-native-bundle'] as const) {
  test(`Hands own notification ${ordering} the save response with ${delivery} runtime delivery`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
    const f = await fixture(t);
    try {
      const live = new LiveHands(f.state.profile, f.state.revision);
      // The app starts with its launch profile applied; only the delivery of later edits varies.
      const { runId, sequence, revision } = live.envelope;
      live.acknowledge({ runId, sequence, revision });
      class NoAckSocket extends AckSocket { override send() {} }
      f.panel.activeHandSource = f.state.provider;
      f.panel.nativeHandPolicy = 'native';
      f.panel.nativeHandSocket = delivery === 'old-native-bundle' ? NoAckSocket : AckSocket;
      f.panel.runHandsDelivery.setLiveHands(live, undefined, { projectId: 'example', projectName: 'Example app', presetId: 'default', presetName: 'Default' });
      Object.assign(f.panel.runner.s, { phase: 'running', projectId: 'example', handPresetId: 'default', channelUrl: delivery === 'failed' ? null : 'ws://fixture/' });
      const { presetId } = await fetch(f.base + '/api/hands/runtime').then(r => r.json());
      assert.equal(presetId, `run:${live.envelope.runId}`, 'the editor targets the managed run, not the idle profile');
      await withBrowser(async ({ send, navigate, evaluate }) => {
        await send('Page.addScriptToEvaluateOnNewDocument', { source: orderOwnNotification(ordering) });
        await navigate(f.base + '/hands/', `document.body?.hasAttribute('data-hands-runtime') && document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
        await until(evaluate, 'window.ownChange.connected()');
        await evaluate(commitX(25));
        await until(evaluate, settled);
        if (ordering === 'after') {
          await until(evaluate, '!!window.ownChange.release');
          await evaluate('window.ownChange.release()');
        }
        const current = await f.get(presetId);
        const actualDelivery = delivery === 'applied' ? 'applied' : 'failed';
        assert.deepEqual(await evaluate('({ revision: ownChange.revision, saving: ownChange.saving })'),
          { revision: current.revision, saving: String(ordering === 'before') }, 'the notification belongs to this edit and arrived in the intended order');
        assert.equal(current.profile.offsetMm.x, 25);
        assert.equal(current.deliveryState, actualDelivery);
        assert.equal(await evaluate(`!!document.querySelector('[data-action="apply"],[data-action="reload"]')`), false);
        const toast = '[data-toast-id="hands-adjustments-save"]:not([data-leaving])';
        const message = await evaluate(`document.querySelector('${toast} .ds-toast-text')?.textContent ?? ''`);
        if (delivery === 'applied') assert.equal(message, '');
        else {
          assert.match(message, /Couldn't apply to the running app/);
          assert.equal(await evaluate(`document.querySelector('${toast} button.ds-toast-action')?.textContent`), 'Retry');
        }
        await evaluate(commitX(26));
        await until(evaluate, settled);
        assert.equal((await f.get(presetId)).profile.offsetMm.x, 26, 'a new commit never needs Reload after an own notification');
        assert.equal((await readHandsState(f.core, f.workspace)).revision, f.state.revision, 'runtime saves leave the idle preset unchanged');
        t.diagnostic(`Hands settled at 25 mm then 26 mm; runtime delivery ${actualDelivery}; ${message || 'no notification'}; idle preset unchanged`);
      });
    } finally { await f.close(); }
  });
}

test('browser delivery without a consumer times out, matches late ACK and retires deadlines', { timeout: 15000 }, async t => {
  const f = await fixture(t), session = 'browser-session-12345678', token = 'browser-token-1234567890';
  f.panel.liveHands = new LiveHands(handProfile(), f.state.revision, session); f.panel.nativeHandPolicy = null; f.panel.runner.s.phase = 'running';
  f.panel.previewProjection = { token, session, route: '/preview/fake/', projectId: 'fake', handPolicy: 'webxr' };
  try {
    assert.equal((await f.apply(30)).status, 200); const applied = f.panel.liveHands.envelope;
    assert.equal((await f.get()).deliveryState, 'pending');
    await sleep(3300); const failed = await f.get();
    assert.equal(failed.deliveryState, 'failed'); assert.match(failed.delivery, /acknowledged.*Retry Apply.*rebuild\/relaunch/i);
    const ack = new URL('/api/preview/hands', f.base);
    for (const [k, v] of Object.entries({ token, session, route: '/preview/fake/', project: 'fake', ack: String(applied.sequence), revision: applied.revision })) ack.searchParams.set(k, v);
    const wrong = new URL(ack); wrong.searchParams.set('ack', '0'); await fetch(wrong);
    assert.equal((await f.get()).deliveryState, 'failed');
    const wrongRevision = new URL(ack); wrongRevision.searchParams.set('revision', '0'.repeat(64)); await fetch(wrongRevision);
    assert.equal((await f.get()).deliveryState, 'failed');
    assert.equal((await fetch(ack)).status, 200); assert.equal((await f.get()).deliveryState, 'applied');
    assert.equal((await f.apply(31)).status, 200); const old = f.panel.liveHands;
    await f.panel.runner.stop(); assert.equal(f.panel.liveHands, null);
    assert.equal((await f.get()).deliveryState, 'saved'); assert.equal((await fetch(ack)).status, 404);
    await sleep(3300); assert.equal(old.deliveryState, 'pending');
    const replaced = new LiveHands(handProfile(), applied.revision); f.panel.runHandsDelivery.setLiveHands(replaced);
    f.panel.runHandsDelivery.setLiveHands(new LiveHands(handProfile(), applied.revision));
    await sleep(3300); assert.equal(replaced.deliveryState, 'pending');
  } finally { await f.close(); }
});

test('foreign edits during delayed responses refresh clean controls but an older-hash reversion conflicts with unfinished input', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 25000 }, async t => {
  const f = await fixture(t);
  try {
    await withBrowser(async ({ send, navigate, evaluate }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `const original=fetch;window.fetch=async(...args)=>{const r=await original(...args);if(args[0]==='/api/hands/apply')await new Promise(resolve=>setTimeout(resolve,600));return r;};` });
      await navigate(f.base + '/hands/', `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await evaluate(commitX(25));
      for (let i = 0; i < 100 && (await f.get()).profile.offsetMm.x !== 25; i++) await sleep(10);
      const ownRevision = (await f.get()).revision;
      assert.equal((await f.apply(70)).status, 200);
      await until(evaluate, `(${settled}) && document.querySelector('[data-field="offsetMm.x"]').value==='70'`);
      await evaluate(`(()=>{const x=document.querySelector('[data-field="offsetMm.x"]');x.value='71';x.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      const reverted = await f.apply(25); assert.equal(reverted.status, 200);
      assert.equal((await reverted.json()).revision, ownRevision, 'the other client restored an incorporated own hash');
      await sleep(1100); assert.equal(await evaluate(`document.querySelector('[data-field="offsetMm.x"]').value`), '71');
      await evaluate(commitX(71));
      await until(evaluate, `!document.querySelector('[data-recovery]').hidden && !document.querySelector('[data-action="discard"]').hidden`);
      assert.match(await evaluate(`document.querySelector('[data-toast-id="hands-adjustments-save"] .ds-toast-text').textContent`), /Saved X \(mm\): 25/);
      assert.equal((await f.get()).profile.offsetMm.x, 25);
      await evaluate(`document.querySelector('[data-action="discard"]').click()`); await until(evaluate, settled);
      assert.equal(await evaluate(`document.querySelector('[data-field="offsetMm.x"]').value`), '25');
    });
  } finally { await f.close(); }
});

test('old browser bundle exposes unchanged retry and late acknowledgement recovers quietly', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 20000 }, async t => {
  const f = await fixture(t), session = 'browser-session-12345678', token = 'browser-token-1234567890';
  f.panel.runHandsDelivery.setLiveHands(new LiveHands(handProfile(), f.state.revision, session)); f.panel.nativeHandPolicy = null; f.panel.runner.s.phase = 'running';
  f.panel.previewProjection = { token, session, route: '/preview/fake/', projectId: 'fake', handPolicy: 'webxr' };
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(f.base + '/hands/', `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await evaluate(commitX(25)); await until(evaluate, settled);
      assert.equal((await f.get()).deliveryState, 'pending');
      const notice = '[data-toast-id="hands-adjustments-save"]:not([data-leaving])';
      await until(evaluate, `!!document.querySelector('${notice} button.ds-toast-action')`);
      assert.match(await evaluate(`document.querySelector('${notice} .ds-toast-text').textContent`), /Retry or rebuild\/relaunch/);
      assert.equal(await evaluate(`document.querySelector('[data-recovery]').hidden`), true, 'only a conflict exposes Use saved');
      const saved = (await f.get()).profile;
      await evaluate(`document.querySelector('${notice} button.ds-toast-action').click()`);
      await until(evaluate, `!document.querySelector('${notice}') && (${settled})`);
      const e = f.panel.liveHands.envelope, ack = new URL('/api/preview/hands', f.base);
      for (const [k, v] of Object.entries({ token, session, route: '/preview/fake/', project: 'fake', ack: String(e.sequence), revision: e.revision })) ack.searchParams.set(k, v);
      assert.equal((await fetch(ack)).status, 200); await sleep(1100);
      assert.equal(await evaluate(`document.querySelector('[data-recovery]').hidden`), true);
      assert.equal(await evaluate(`!!document.querySelector('${notice}')`), false);
      assert.deepEqual((await f.get()).profile, saved);
    });
  } finally { await f.close(); }
});

test('an old delivery poll cannot overwrite a newer retry at the same saved revision', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 15000 }, async t => {
  const f = await fixture(t);
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(f.base + '/hands/', `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await evaluate(`(async()=>{
        const {mountHandAdjustments}=await import('/features/hands/hands-adjustments.js');
        const data=await fetch('/api/hands').then(r=>r.json());data.deliveryState='failed';
        const root=document.createElement('div');root.id='poll-audit';document.body.append(root);
        const controls=mountHandAdjustments(root,{load:async()=>data,apply:async()=>({...data,deliveryState:'pending'})});
        controls.refresh(data);window.pollAudit={controls,revision:data.revision,oldEpoch:controls.deliveryEpoch};
      })()`);
      const notice = '[data-toast-id="hands-adjustments-save"]:not([data-leaving])';
      await until(evaluate, `!!document.querySelector('${notice} button.ds-toast-action')`);
      await evaluate(`document.querySelector('${notice} button.ds-toast-action').click()`);
      await until(evaluate, `!document.querySelector('${notice}') && document.querySelector('#poll-audit').dataset.saving==='false'`);
      await evaluate(`pollAudit.controls.updateDelivery('failed','failed',pollAudit.revision,pollAudit.oldEpoch)`);
      assert.equal(await evaluate(`!!document.querySelector('${notice}')`), false);
      await evaluate(`pollAudit.controls.updateDelivery('failed','failed',pollAudit.revision,pollAudit.controls.deliveryEpoch)`);
      assert.equal(await evaluate(`!!document.querySelector('${notice}')`), true);
      await evaluate(`pollAudit.controls.updateDelivery('Applied','applied',pollAudit.revision,pollAudit.controls.deliveryEpoch)`);
      await until(evaluate, `!document.querySelector('${notice}')`);
      await evaluate(`pollAudit.controls.dispose();document.querySelector('#poll-audit').remove()`);
    });
  } finally { await f.close(); }
});
