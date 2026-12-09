import assert from 'node:assert/strict';
import { test } from 'node:test';
import { durationLine, parseDurationLine, rebuildSummaryLine, timed, type StepDuration } from '../src/step-timing.ts';

test('duration and summary lines keep one fixed format that reads back', () => {
  assert.equal(durationLine('component copy', 2049), 'component copy: 2.0 s');
  assert.equal(durationLine('host', -5), 'host: 0.0 s');
  assert.deepEqual(parseDurationLine('component build @app/launcher: 12.3 s'), { label: 'component build @app/launcher', ms: 12300 });
  assert.equal(parseDurationLine('host build cache: C:\cache'), null);
  assert.equal(parseDurationLine('Rebuild complete.'), null);
  assert.equal(rebuildSummaryLine(69_000, [{ label: 'checks', ms: 400 }, { label: 'host and plugins', ms: 43_049 }]), 'Rebuild took 69.0 s: checks 0.4 s, host and plugins 43.0 s');
  assert.equal(rebuildSummaryLine(100, []), 'Rebuild took 0.1 s');
});

test('timed passes the result or error through and writes the time until it stopped', async () => {
  const lines: string[] = [], steps: StepDuration[] = [];
  assert.equal(await timed(text => lines.push(text), 'ok', async () => 7, steps), 7);
  await assert.rejects(timed(text => lines.push(text), 'broken', async () => { await new Promise(resolve => setTimeout(resolve, 20)); throw new Error('step failed'); }, steps), /step failed/);
  assert.deepEqual(lines.map(line => parseDurationLine(line)?.label), ['ok', 'broken']);
  assert.deepEqual(steps.map(step => step.label), ['ok', 'broken']);
  assert.ok(steps[1].ms >= 15, 'the failed step reports how long it ran');
});
