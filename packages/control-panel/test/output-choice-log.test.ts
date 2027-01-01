import test from 'node:test';
import assert from 'node:assert/strict';
import { OutputChoiceLog } from '../src/features/settings/output-choice-log.ts';

// XR2-1115: one panel log line per Output choice names its outcome, so a log from a headset that did not switch names why.
const setup = () => {
  let now = 1_000_000;
  const lines: string[] = [];
  const log = new OutputChoiceLog(line => lines.push(line), () => now);
  return { log, lines, tick: (ms: number) => { now += ms; } };
};

test('a confirmed choice names the time it took', () => {
  const { log, lines, tick } = setup();
  log.chosen('vr', 'a', 'doc'); tick(400); log.confirmed('a', 'vr');
  assert.deepEqual(lines, ['[Headset] Output VR confirmed by the headset in 0.4 s']);
});

test('a choice replaced by a check names the frame age and a hidden session', () => {
  const { log, lines, tick } = setup();
  log.chosen('vr', 'a', 'doc'); tick(800); log.read('a', 'doc'); log.pageStatus(1100, true); tick(5000 - 800);
  log.replaced('a');
  assert.deepEqual(lines, ['[Headset] Output VR replaced by a check after 5.0 s; headset read the choice 4.2 s ago, last tracked frame 5.3 s ago, session hidden']);
});

test('a choice the headset never read says so', () => {
  const { log, lines, tick } = setup();
  log.chosen('mr', 'a', 'doc'); tick(5000); log.replaced('a');
  assert.deepEqual(lines, ['[Headset] Output MR replaced by a check after 5.0 s; headset never read the choice, no report of the last tracked frame']);
});

test('a reload and a refusal are named, and a stale answer writes nothing', () => {
  const { log, lines } = setup();
  log.chosen('vr', 'a', 'doc'); log.observeDocument('other');
  log.refused('mr', 'Mode must be reconciled before changing it');
  log.confirmed('a', 'vr');
  assert.deepEqual(lines, ['[Headset] Output VR lost: the headset page reloaded', '[Headset] Output MR refused (409): Mode must be reconciled before changing it']);
});

// Asked for: "the wrong log line 'the headset page reloaded' when only its lease ran out" (XR2-1264).
test('a page that stopped drawing is not called a reload', () => {
  const { log, lines } = setup();
  log.chosen('mr', 'a', 'doc'); log.observeDocument(undefined);
  log.chosen('vr', 'b', 'doc'); log.observeDocument('next');
  assert.deepEqual(lines, ['[Headset] Output MR lost: the headset stopped drawing', '[Headset] Output VR lost: the headset page reloaded']);
});

test('a newer choice names the one it replaced', () => {
  const { log, lines } = setup();
  log.chosen('vr', 'a', 'doc'); log.chosen('mr', 'b', 'doc');
  assert.deepEqual(lines, ['[Headset] Output VR replaced by a newer choice']);
});
