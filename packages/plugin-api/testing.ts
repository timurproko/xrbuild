// Test-only plugin helpers. These are deliberately absent from the production entry.
// Replay-owned conformance block; capture helpers remain separate.
export { recordedInputConformanceV1, createRecordedInputConformanceHarness, RecordedMouseState, recordedMouseRefusal } from '@app/runtime/testing';
export { peFixture, vendorPE, vendorBuildFixture, reviewFixture, peImports, effectiveSettings, summarizePathFindings, generateVendorPathReviews, systemLibrary, neededKind, meshPackageReason, CPU_PACKAGE_REASON,
  handMeshRegistry, legacyDeliveryDecision, resolveMeshPackageArguments, manifestFile, createPluginSettingsHarness, meshArchiveTarget, withBrowser,
  designSystemReference, extensionOwnerFixture } from '@xr-build/control-panel/testing';
export { recordingReaderSource } from '@app/runtime/testing';
export { readHandsRecording, recordingDataRoot } from '@xr-build/sdk/testing';
export { stageDesktopPackage, packager } from '@xr-build/desktop-package/testing';
// The one repository temporary-directory helper (managed test run, registered teardown, keep honoured).
export { temporaryDirectory, temporaryDirectorySync, onTeardown } from '@xr-build/test-runner/temp';
