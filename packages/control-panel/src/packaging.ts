// Published core packaging and plugin services. Keep this entry free of startup side effects.
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
export async function coreVersion(core: string): Promise<string> {
  const manifest = JSON.parse(await fs.readFile(path.join(core, 'packages/control-panel/package.json'), 'utf8'));
  return manifest.version;
}
// The public names stay the same for plugins; the files live in their layer folders.
const PANEL_BROWSER_FILES = { 'dom-controls.js': 'design-system/enhancers/dom-controls.js', 'navigation.d.ts': 'features/shell/navigation.d.ts', 'design-system.d.ts': 'design-system/design-system.d.ts' } as const;
export function panelBrowserFile(name: keyof typeof PANEL_BROWSER_FILES): string {
  if (!Object.hasOwn(PANEL_BROWSER_FILES, name)) throw new Error('Unknown panel browser asset');
  return fileURLToPath(new URL(`../ui/${PANEL_BROWSER_FILES[name]}`, import.meta.url));
}
export type { Packager, PackagerBuildOptions, PackagerBuildResult, TargetBuildOptions, DeliveryTarget, StagedTree } from './packagers.ts';
export { meshUserRoot, MESH_RUNTIME_RECEIPT, MeshRuntimeStale, meshSourceFingerprint, meshRuntimeReceipt, meshDeclarationFingerprint, resolveMeshRuntime, verifiedMeshGeneration } from './hand-mesh-runtime.ts';
export { handMeshDeclaration, handMeshSettings, handMeshAppliedSettings, meshPreparationAllowance } from './hand-mesh-contract.ts';
export { HandMeshRun } from './hand-mesh-run.ts';
export { meshSetupPlan, meshSetupNeeded, installMeshSetup, MeshSetupUnavailable, MESH_SETUP_EXPORT } from './hand-mesh-setup.ts';
export { meshPackageInput, meshDeliveryOwner, resolveMeshPackage, verifyMeshPackage } from './hand-mesh-package.ts';
export { pythonDeclaration, pythonEnvPlan, pythonRuntimePlan, ensurePythonEnv, installPythonRuntime, pythonRoot } from './python-env.ts';
export { resolvePluginCatalog, pluginByReference, pluginPreferenceValues, containedPath, withinRoot } from './extension-catalog.ts';
export { nativeDependencyRoot, nativeDependencyPaths, nativeDependencyStatus, installNativeDependencies } from './native-dependencies.ts';
export { findCmake, visualStudioGenerator, nativePluginPlan, resolvedPluginCmakeVars, recordPluginBuildSuccess, pluginCmakeVariables, pluginSdkRoot } from './host-build.ts';
export { nativeDirectory, nativeArtifacts, writeNativeReceipt, canonicalFuturePath } from './plugin-artifacts.ts';
export { buildInventory } from './embedded-inputs.ts';
export { buildDelivery, prepareDelivery, prepareDeliveryWithReviews } from './build-pipeline.ts';
export { scanDeliveryFile, containsDeliveryPath } from './delivery-scan.ts';
export { verifyDelivery, deliveryFindings, DeliveryGateError } from './delivery-gates.ts';
export { resolvePrerequisites, readDeliveryDeclaration, deliveryDeclaration, PrerequisiteError, deliveryHash, DELIVERY_MANIFEST } from './delivery-prerequisites.ts';
export { deliveryRuntimeDeclaration, resolveDeclaredRuntime } from './delivery-runtime.ts';
export { RUNTIME_MANIFEST, HOST_LOCALE, plainPath, digest, portableFile, hostContent, pluginContent, appContent, checkedCopy, copyContent, verifyContent, portableHostConfig, entriesFingerprint, stagedContentFingerprint, contentSize } from './package-content.ts';
export { readPluginPayload } from './plugin-payload.ts';
export { readPluginPrefs, pluginMeta, validateSettings } from './plugin-manager.ts';
export { loadVendorPathExceptions, parseVendorPathExceptions, summarizePathFindings } from './vendor-path-reviews.ts';
export { frozenHostConfig, stagedHostConfig } from './host-package-config.ts';
export { installedPath, artifactInventory, reconcileArtifact, inspectInstalledFolder, publishArtifact } from './hosted-artifact.ts';
export type { HostedArtifactAdapter, HostedArtifactPlan, ArtifactVisitor } from './hosted-artifact.ts';
export { withTargetAccess, bindTargetTools, archiveVerifiedFolder } from './target-access.ts';
export { validateManifest, selectionOf, buildTargetOf, nextVersion, compareVersions } from './projects.ts';
export { discoverPublishers } from './publishers.ts';
export { readUserPluginConfig, readUserPluginConfigState, writeUserPluginConfig } from './plugin-config.ts';
export { inspectZip } from './artifact-zip.ts';
export { assertDebugAssets, assertPackageDestination, runtimePortableFile, type ContentPlan } from './package-content.ts';
export { HOST_IMAGE } from './delivery-scan.ts';
export { MAX_INSTALLED_FILES, MAX_INSTALLED_BYTES } from './hosted-artifact.ts';
export { assertRuntimePayloadFile } from './plugin-payload.ts';
export { createVendorReviewContext } from './vendor-path-reviews.ts';
export { hostRuntimeDirectory } from './host-artifacts.ts';
export { discoverPackagers, pluginDirOf } from './packagers.ts';
export { removeHeldFolder, fileHolders, inUseBy, type LeftFolder } from './held-folder.ts';
export { MAX_JOB_LINES, JOB_LINE_QUIET_MS, keptJobLine, appendJobLine, trimJobLines, pipelineStage, stageProgress, lineProgress, progressText, displayJobLine, activityText, displayJobLines, failureSummary, queuedJobText } from '../ui/shared/models/job-lines.ts';
// Plugin service factories receive this context; `developmentIdentityStore` is present only in a development launch.
export type { PluginServiceContext } from './plugin-service.ts';
export type { DevelopmentIdentityStoreRef } from './dev-identity-store.ts';
