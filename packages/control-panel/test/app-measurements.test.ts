import assert from 'node:assert/strict';
import test from 'node:test';
import { AppMeasurements } from '../src/app-measurements.ts';

test('a page is told of a measurement only while a test asked for its app, and only its run is kept', () => {
  const measures = new AppMeasurements();
  assert.equal(measures.pending('bundled:voice-assistant'), null, 'no test asked: an ordinary run reports nothing');
  assert.equal(measures.report('bundled:voice-assistant', { run: 'a1', readings: [{ name: 'Frame time', value: 11.2, unit: 'ms' }] }), 0);
  measures.ask(['bundled:voice-assistant', 'unsorted:voice-copy'], 'a1');
  assert.deepEqual(measures.pending('unsorted:voice-copy'), { run: 'a1', go: false }, 'the test copy is the same app');
  assert.equal(measures.pending('bundled:other'), null);
  assert.equal(measures.report('bundled:voice-assistant', { run: 'other', readings: [{ name: 'Frame time', value: 1 }] }), 0, 'another run');
  assert.equal(measures.report('bundled:voice-assistant', { run: 'a1', readings: [{ name: 'Frame time', value: 11.2, unit: 'ms' }, { name: '', value: 1 }, { name: 'Bad', value: Number.NaN }, { name: 'Model device', value: 'WebGPU' }] }), 2);
  assert.deepEqual(measures.read('unsorted:voice-copy').map(({ name, value, unit }) => ({ name, value, unit })), [{ name: 'Frame time', value: 11.2, unit: 'ms' }, { name: 'Model device', value: 'WebGPU', unit: undefined }]);
  measures.release();
  assert.equal(measures.pending('bundled:voice-assistant')?.go, true);
  measures.clear();
  assert.equal(measures.pending('bundled:voice-assistant'), null);
  assert.deepEqual(measures.read('bundled:voice-assistant'), []);
});
