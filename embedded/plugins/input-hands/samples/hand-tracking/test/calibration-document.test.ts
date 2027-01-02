import assert from 'node:assert/strict';
import test from 'node:test';
import { importCalibrationDocument } from '../src/live/multiview/calibration-document.ts';
import { fitSpatialCalibration, exportSpatialCalibration } from '../src/live/multiview/calibration.ts';
import { json } from '../src/live/recording/format.ts';
import { inputFixture } from './calibration-helpers.ts';
test('scalar and legacy setup envelopes return the same validated spatial result only', async () => {
  const input = inputFixture(); input.sources.a.depthToColor.rotationColumnMajor[1] = -0;
  const result = await fitSpatialCalibration(input), scalar = exportSpatialCalibration(result);
  assert.equal((await importCalibrationDocument(scalar)).inputSha256, result.inputSha256);
  const wrapper = { format: 'xrbuild-two-view-setup', version: 1, privateEvaluationOnly: true, exposureSyncVerified: false, spatial: result, timing: null, options: {} };
  const read = await importCalibrationDocument(json(wrapper)); assert.equal(read.inputSha256, result.inputSha256); assert.ok(Object.is(read.input.sources.a.depthToColor.rotationColumnMajor[1], -0)); assert.equal((read as any).options, undefined); assert.equal(read.temporalAlignment, null); assert.equal(read.fusionEnabled, false);
  await assert.rejects(importCalibrationDocument(json({ ...wrapper, exposureSyncVerified: true })), /envelope/);
  await assert.rejects(importCalibrationDocument(new Blob(['x'.repeat(131073)])), /size/);
  const changed = structuredClone(result); changed.bToA.translationMeters.x += .1;
  await assert.rejects(importCalibrationDocument(json({ ...wrapper, spatial: changed })), /integrity/);
});
