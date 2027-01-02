import assert from 'node:assert/strict';
import test from 'node:test';
import { importCalibrationDocument } from '../src/live/multiview/calibration-document.ts';
import { fitSpatialCalibration, exportSpatialCalibration, assertCurrentSources } from '../src/live/multiview/calibration.ts';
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
test('documented source binding rejects serial, profile, scale and extrinsics changes', async () => {
  const input = inputFixture(), result = await fitSpatialCalibration(input);
  await assertCurrentSources(result, input.sources.a, input.sources.b);
  for (const mutate of [(a: any) => a.serial = 'another-camera', (a: any) => a.depthScaleMeters *= 2, (a: any) => a.depthToColor.translationMeters[0] += .01, (a: any) => { a.color.fps = 15; a.depth.fps = 15; }]) {
    const a = structuredClone(input.sources.a); mutate(a); await assert.rejects(assertCurrentSources(result, a, input.sources.b), /changed/);
  }
});
