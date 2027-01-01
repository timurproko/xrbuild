// Stable location: core passes this absolute filename to plugins. Do not move it.
import { fileURLToPath } from 'node:url';
export const runtimeEntry = (): string => fileURLToPath(import.meta.resolve('@app/runtime'));
export const PLUGIN_API_VERSION = 1;
export { DELIVERED_INPUT_LIMITS } from '@xr-build/control-panel/delivered-app-input';
export type { DeliveredAppInputV1, DeliveredIdentity, DeliveredSource, DeliveredControl, DeliveredPublication, DeliveredTerminal, DeliveredEvent, DeliveredHandle, DeliveredControlEvent, DeliveredControlApplied, DeliveredControlIntent, DeliveredControlRefused } from './delivered-input.ts';
export type { InputCaptureTargetsV1, InputCaptureTarget, InputCaptureTargetState, InputCaptureSnapshot } from '@xr-build/control-panel/capture-targets';
// Replay foundation: keep independent of capture-format exports for additive merges.
export * from './recorded-input.ts';
export { InputActivityRegistry } from '@xr-build/control-panel/recorded-input';
export type { InputActivityV1, RecordedInputConsumer, RecordedInputConsumerRequest, RecordedInputConsumerAck } from '@xr-build/control-panel/recorded-input';
// Platform Run declarations: passive data checked by the same browser-safe module the panel uses.
export { RUN_DECLARATION_VERSION, RUN_DECLARATION_LIMITS, validateRunDeclaration } from '@xr-build/control-panel/run-declarations';
export type { PlatformRunDeclarationV1, CheckedRunDeclarationV1, RunParameterV1, RunSwitchParameterV1, RunDropdownParameterV1, RunMultiSelectParameterV1,
  RunOptionV1, RunConditionV1, RunOperandV1, RunStorageV1, RunPresetIdentityV1, RunDeclarationResult, RunParameterControlV1, RunFeatureTabV1,
  RunContextFactV1, RunOptionSourceV1, RunDefaultSourceV1, RunCapabilityV1 } from '@xr-build/control-panel/run-declarations';
export { PANEL_EXTENSION_VERSION, PanelExtensionError } from '@xr-build/control-panel/extensions';
export type { PanelExtensionContext, PanelExtensionInstance, PanelExtensionCapabilityScope, PanelExtensionCapabilities } from '@xr-build/control-panel/extensions';
export { RAW_HAND_PUBLICATIONS_VERSION, RAW_HAND_PUBLICATION_LIMITS, RAW_HAND_PUBLICATION_FORMAT, validRawHandPublication } from '@xr-build/control-panel/raw-hand-publications';
export type { RawHandPublicationsV1, RawIdentity, RawSourceDescriptor, RawPublication, RawGap, RawTerminal, RawPublicationEvent, RawObservationHandle } from '@xr-build/control-panel/raw-hand-publications';
export { nativeDependencyRoot as coreNativeDependencyRoot, pluginSdkRoot, pluginCmakeVariables, panelBrowserFile, coreVersion, hostRuntimeDirectory,
  HOST_IMAGE, MAX_INSTALLED_FILES, MAX_INSTALLED_BYTES, assertRuntimePayloadFile, runtimePortableFile, createVendorReviewContext,
  meshUserRoot, MESH_RUNTIME_RECEIPT, MeshRuntimeStale, meshSourceFingerprint, meshRuntimeReceipt, meshDeclarationFingerprint, resolveMeshRuntime,
  handMeshDeclaration, handMeshSettings, handMeshAppliedSettings, meshPreparationAllowance, HandMeshRun,
  meshSetupPlan, meshSetupNeeded, installMeshSetup, MeshSetupUnavailable, MESH_SETUP_EXPORT,
  meshPackageInput, meshDeliveryOwner, resolveMeshPackage, verifyMeshPackage,
  pythonDeclaration, pythonEnvPlan, pythonRuntimePlan, ensurePythonEnv, installPythonRuntime, pythonRoot,
  resolvePluginCatalog, pluginByReference, pluginPreferenceValues, containedPath, withinRoot,
  findCmake, visualStudioGenerator, nativePluginPlan, resolvedPluginCmakeVars, recordPluginBuildSuccess,
  nativeDirectory, nativeArtifacts, writeNativeReceipt, canonicalFuturePath, buildInventory,
  buildDelivery, prepareDelivery, prepareDeliveryWithReviews, scanDeliveryFile, containsDeliveryPath,
  verifyDelivery, deliveryFindings, DeliveryGateError, resolvePrerequisites, readDeliveryDeclaration, deliveryDeclaration, PrerequisiteError, deliveryHash, DELIVERY_MANIFEST,
  deliveryRuntimeDeclaration, resolveDeclaredRuntime, RUNTIME_MANIFEST, HOST_LOCALE, plainPath, digest, portableFile,
  hostContent, pluginContent, appContent, checkedCopy, copyContent, verifyContent, portableHostConfig, entriesFingerprint, stagedContentFingerprint, contentSize,
  readPluginPayload, readPluginPrefs, pluginMeta, validateSettings, loadVendorPathExceptions, parseVendorPathExceptions,
  frozenHostConfig, stagedHostConfig, installedPath, artifactInventory, reconcileArtifact, inspectInstalledFolder, publishArtifact,
  withTargetAccess, bindTargetTools, archiveVerifiedFolder, validateManifest, selectionOf, buildTargetOf, nextVersion, compareVersions,
  discoverPublishers, discoverPackagers, readUserPluginConfig, readUserPluginConfigState, writeUserPluginConfig, removeHeldFolder, fileHolders, inUseBy,
  MAX_JOB_LINES, JOB_LINE_QUIET_MS, keptJobLine, appendJobLine, trimJobLines, pipelineStage, stageProgress, lineProgress, progressText, displayJobLine, activityText, displayJobLines, failureSummary, queuedJobText
} from '@xr-build/control-panel/packaging';
export type { PluginServiceContext, DevelopmentIdentityStoreRef, LeftFolder } from '@xr-build/control-panel/packaging';
export { defaultIcon, defaultIco, icoFromPngs, ICON_COLORS, ICON_SHAPES, isIconColor, isIconShape } from '@xr-build/app-icon';
export { HandInput, KP, HandVisual, DEFAULT_HAND_STYLE, PanelFrame } from '@app/runtime';
export { HandMeshClient, meshRuntime, MESH_PROTOCOL_VERSION, MESH_MAX_BYTES, MESH_MAX_VERTICES, MESH_MAX_INDICES,
  MESH_MAX_SOURCE_AGE_MS, MESH_HOLD_LIMIT_MS, MESH_CAPABILITIES, meshPacket, readMeshPacket, encodeMeshResult, decodeMeshResult,
  validMeshFrame, validMeshState, validMeshCapabilities, validMeshObservations, unknownMeshObservations
} from '@app/runtime/core';

