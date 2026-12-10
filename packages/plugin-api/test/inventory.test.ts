import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as main from '../index.ts';
import * as testing from '../testing.ts';

test('existing packager contracts and test-only plugin contracts have explicit homes', () => {
  for (const name of ['assertRuntimePayloadFile', 'runtimePortableFile', 'createVendorReviewContext', 'hostRuntimeDirectory'] as const) {
    assert.equal(typeof main[name], 'function', name);
    assert.equal(name in testing, false, name);
  }
  assert.equal(typeof main.HOST_IMAGE, 'string');
  assert.equal(typeof main.MAX_INSTALLED_BYTES, 'number');
  assert.equal(typeof main.MAX_INSTALLED_FILES, 'number');
  for (const name of ['generateVendorPathReviews', 'systemLibrary', 'neededKind', 'meshPackageReason', 'handMeshRegistry', 'legacyDeliveryDecision', 'resolveMeshPackageArguments', 'manifestFile'] as const) {
    assert.equal(typeof testing[name], 'function', name);
    assert.equal(name in main, false, name);
  }
  assert.equal(typeof testing.CPU_PACKAGE_REASON, 'string');
  assert.equal(typeof testing.packager.build, 'function');
  assert.equal(main.PLUGIN_API_VERSION, 1);
});
