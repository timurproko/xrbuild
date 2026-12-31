import test from 'node:test';
import assert from 'node:assert/strict';
import { XrLiveOutput } from '../src/xr-live-output.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const output = () => {
  const o = new XrLiveOutput();
  o.switchable = true;
  const reports: string[] = [];
  return { o, reports, frame: () => { o.beforeFrame(); o.afterFrame(stage => reports.push(stage)); } };
};
const pointer = { controllerModels: 'off', handRay: false } as never;

// XR2-1115: the chosen Output is the run's target, so a check that arrives while the headset draws no tracked frame
// (no viewer pose, or a hidden session, for more than the panel's 5 s wait) must not drop it.
test('a check sent while no tracked frame is drawn keeps the chosen Output and the next frame applies it', () => {
  const { o, reports, frame } = output();
  o.apply({ ...pointer, mode: { mode: 'vr', requestId: id(1) } });
  o.apply({ ...pointer, modeProbe: { requestId: id(2) } });
  assert.equal(o.appearance, 'mr', 'nothing is drawn yet');
  frame();
  assert.equal(o.appearance, 'vr');
  assert.deepEqual(reports, [`mode:vr:${id(1)}`, `mode:vr:${id(2)}`]);
});

test('each answer is sent once however many frames follow', () => {
  const { o, reports, frame } = output();
  o.apply({ ...pointer, mode: { mode: 'vr', requestId: id(1) } });
  o.apply({ ...pointer, modeProbe: { requestId: id(2) } });
  frame(); frame(); frame();
  assert.equal(reports.length, 2);
});

test('the newest choice wins when VR, MR and VR are chosen before a frame', () => {
  const { o, reports, frame } = output();
  o.apply({ ...pointer, mode: { mode: 'vr', requestId: id(1) } });
  o.apply({ ...pointer, mode: { mode: 'mr', requestId: id(2) } });
  o.apply({ ...pointer, mode: { mode: 'vr', requestId: id(3) } });
  frame();
  assert.equal(o.appearance, 'vr');
  assert.deepEqual(reports, [`mode:vr:${id(3)}`]);
});

test('a check with no earlier choice reports the mode shown', () => {
  const { o, reports, frame } = output();
  o.apply({ ...pointer, modeProbe: { requestId: id(1) } });
  frame();
  assert.deepEqual(reports, [`mode:mr:${id(1)}`]);
});
