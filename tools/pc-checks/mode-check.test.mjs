// Intent (XR2-1115): a headset Output run that cannot confirm the current Output says which side stayed silent, so the
// saved report names it. The 92e778df run on a Quest stopped with only the bare sentence.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { switchHeadsetModes } from './mode-check.mjs';

const document = '9f959bf9-0958-4af9-8b24-9a1b2c3d4e5f';
const headsetState = { projectId: 'p', startedMs: 1, phase: 'running', headset: { frameReady: true, frameDocument: document } };
const run = { id: 'p', port: 1, startedMs: 1, project: { id: 'p' }, state: async () => headsetState };
const io = held => ({ api: async () => ({ headset: held }), sleep: async () => {}, context: () => ({}) });

for (const [name, held, words] of [
  ['the page never answered a check', { modeGeneration: 'g', modeProbe: { requestId: 'r', document } }, 'a check waiting for the page; no answer was recorded'],
  ['the panel never asked', {}, 'not asked the page yet; no answer was recorded'],
  ['the answer is from an earlier page', { modeGeneration: 'g', confirmedMode: { document: 'old', requestId: 'x', mode: 'vr' } }, 'asked once and heard no answer; the last answer was for an earlier page'],
]) {
  test(`Output comparison failure says ${name}`, async t => {
    t.mock.timers.enable({ apis: ['Date'] });
    const performanceNow = t.mock.method(performance, 'now');
    let clock = 0; performanceNow.mock.mockImplementation(() => clock);
    const sleeping = { ...io(held), sleep: async ms => { clock += ms; } };
    await assert.rejects(switchHeadsetModes(run, document, 'vr', 1, () => {}, 'XR Build Dev', null, sleeping), error => {
      assert.match(error.message, /Could not confirm the current Output before switching in the running headset\./);
      assert.ok(error.message.includes(words), error.message);
      return true;
    });
  });
}
