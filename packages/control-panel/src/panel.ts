// The panel's services behind the HTTP routes: jobs (web build, package build, host rebuild,
// icon render), the built package list, the host runner, and quitting.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { CURSOR_SCALE, appSettingsLaunchParameters, appSettingValueErrors, resolveAppSettings, type AppSettingValues, closeButtonLaunchParameters, isCursorScale, isCursorStyle, isQualityPreset, renderingChoiceErrors, renderingLaunchParameters, resolveCursorStyle, selectRendering, isUpscalerType, isEyeWidthReport, isFoveationReport, UPSCALE_APPLIED, type RenderingChoice } from '@app/runtime';
import { patchRenderIntent, renderDeliveryOptions, renderForRuntime, renderIntent, withRenderIntent, type RenderBaseline, type RenderEdit, type RenderIntent } from '../ui/shared/models/render-settings.js';
import { cursorStyleChoices } from '@app/runtime/core';
import { isAppVersion } from '@app/runtime/core';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import { HandSessions } from './hand-session.ts';
import { prepareHandSession } from './hand-session-selection.ts';
import path from 'node:path';
import { liveRuntimeFor } from './runtime-mirror.ts';
import { fileURLToPath } from 'node:url';
import { defaultIcon } from '@xr-build/app-icon';
import { APP_FAVICON_FILE, finalizeBrowserBuild } from './browser-build.ts';
import { projectFile, projectPath } from './embedded-projects.ts';
import { checkPublishedAddress, packagePublication, withoutObsoleteEmbed } from './package-embed.ts';
import { staticSourcesMatchBaseline, trackSourceFinalization } from './embedded-source-refresh.ts';
import { prepareEmbeddedProject, refreshEmbeddedProject, embeddedSourcesChanged, workingCopyPreparedWithOneFingerprint, prepareEmbeddedDependencies, projectWritableRoot, embeddedProjectEnvironment, withEmbeddedProjectLock, runEmbeddedProjectScript } from './embedded-project-state.ts';
import { effectiveInputFingerprint, effectiveProjectOutput, publishEffectiveOutput, markEffectiveBuildFailed } from './embedded-project-output.ts';
import { metadataText, UPGRADE_NOTE } from './embedded-inputs.ts';
import { DEBUG_EXPORT, DebugTools } from './debug-tools.ts';
import { PanelExtensions } from './panel-extensions.ts';
import { packageDeliveryNeeds, stagePackagerInputs } from './package-staging.ts';
import { stageControllerModels } from './controller-models.ts';
import { pendingDeliveryRuntimes, prepareDeliveryRuntimes } from './delivery-runtime-setup.ts';
import { checkUsedDependency, prepareDeliveryDependencies, usedPluginDependencies } from './delivery-dependency-setup.ts';
import { PreparationList, type PreparationCheck, type PreparationRequest } from './preparations.ts';
import { rebuildSummaryLine, timed, type StepDuration } from './step-timing.ts';
import type { DeliveryOwner, DeliveryUse } from './delivery-prerequisites.ts';
import { buildDelivery } from './build-pipeline.ts';
import { exportSource } from './source-export.ts';
import { setupEmbeddedServices, embeddedServiceRuntime, embeddedServiceReadiness, ServiceRebuildRequired, type ServiceReadiness } from './service-artifacts.ts';
import { inFileBatches, walkFileBatches } from './file-batches.ts';
import { pluginDiscoverySnapshot, type DiscoverySnapshot } from './plugin-discovery.ts';
import { cleanWorkingCache, reviewWorkingCache } from './cache-maintenance.ts';
import { requireProjectOutput, projectPreviewRoute } from './project-build.ts';
import { assertEditableProject, assertUserRoot, assertWritablePath } from './project-access.ts';
import { copyMissingAppAssets } from './app-assets.ts';
import { completeCoreCopiesInstall, copyDifference, coreCopiesOutOfDate, editedCoreCopies, refreshCoreCopies } from './core-copies.ts';
import { BackgroundKeeper, backgroundRebuildEnabled, readBackgroundRebuildSetting, writeBackgroundRebuildSetting, type KeeperHost, type Piece, type PieceOutcome, type WatchRoot } from './background-rebuild.ts';
import { isCoreCopyBackup } from './core-copy-backup.ts';
import { projectStateKey, readProjectRunSettings, saveProjectRunSettings, withRunSettings } from './project-run-settings.ts';
import { controllerMappingsPayload, resolveAppControllerMapping, resolveRunControllerMapping, type ResolvedControllerMapping } from './controller-mappings-state.ts';
import { handPolicyDocument } from './hand-policy-document.ts';
import { controllerMappingDocument, controllerMappingLog, stampedControllerMapping, type StampedControllerMapping } from './controller-mapping-document.ts';

/** A package's size as the delete confirmation names it: `812 MB`, `1.4 GB`. */
const packageSize = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;

import { launchBlocker, PLUGINS_WAITING_MESSAGE, restartBlocker, restartBlockerKind, type LaunchState } from './launch-blockers.ts';
import { appLogDir, dataDir, log } from './env.ts';
import { APP_DATA_FILE, checkedAppDataFolder, readAppDataFolder, writeAppDataFolder } from './app-data-folder.ts';
import { ManualHeadsetStartup, headsetPreviewHead, type HeadsetReport } from './headset-startup.ts';
import { adbHolder, execAdb, FOREIGN_RUNTIME, HeadsetError, HeadsetLink, isHeadsetConnection, pinnedAdb, RuntimePackageLookupError, wifiAddressFile, XR_BUILD_DEV, type HeadsetConnection, type HeadsetLaunch, type HeadsetStatus, type HeadsetToolsSetup } from './headset-adb.ts';
import { HEADSET_RUNTIME_ORIGIN, headsetRuntimeIdentity, headsetRuntimeOutdated, openHeadsetRuntimeGateway, reserveHeadsetRuntimeGateway, type HeadsetGatewayListener, type HeadsetRuntimeIdentity } from './headset-runtime-gateway.ts';
import { prepareHeadsetDev, type PreparedHeadsetDev } from './headset-dev-prewarm.ts';
import { HeadsetRuntimeProgress, HeadsetRuntimeTimeout } from './headset-runtime-progress.ts';
import { HeadsetRunTiming, headsetStep } from './headset-run-timing.ts';
import { pluginApiPath } from './plugin-api-location.ts';
import { resolvedHostFreshness, listProviders, resolvedPluginBinDirs, clearProviderCache } from './host-build.ts';
import { rebuildHostInWorker } from './host-build-worker.ts';
import { staleContributions } from './plugin-native-rebuild.ts';
import { DesktopSetup } from './desktop-setup.ts';
import { setPanelNotifier } from './plugin-service.ts';
import { closeServices, declarationFailed, pluginReloadMode, STATUS_DRAIN_MS, within, type LoadedFrom, type LoadedService } from './plugin-reload.ts';
import { openSetupHelp } from './setup-help.ts';
import { setupHelpLink, type SetupHelpLink } from '../ui/shared/models/setup-help.ts';
import { installMeshSetup, meshSetupNeeded, meshSetupOwners, meshSetupPlan, MeshSetupUnavailable, receiveMeshSetupInput } from './hand-mesh-setup.ts';
import { panelFreshness, panelSourceRoots, type PanelFreshness } from './panel-freshness.ts';
import { RawHandPublicationBroker, type RawSource } from './raw-hand-publications.ts';
import { InputCaptureTargets } from './capture-targets.ts';
import { DeliveredAppInputBroker } from './delivered-app-input.ts';
import { RecordedInputBroker } from './recorded-input.ts';
import { nativeInputDocumentPolicy, nativeInputKinds } from './recorded-input-policy.ts';
import type { ManagedInputRoute } from './managed-recorded-input.ts';
import { HostRunner, type HostLaunchOptions, type RunMode, type RunState } from './host-runner.ts';
import { effectiveSettings, pluginIcon, updatePluginPrefs, pluginPrefsRevision, validateSettings, storedSettings, settingInUseText, handStatusText, type PluginSetting, type SettingValue } from './plugin-manager.ts';
import { normalizeConfigChoices, PluginConfigConflict, PluginConfigInvalid, readUserPluginConfigState, writeUserPluginConfigAtCommit, type UserPluginConfigState } from './plugin-config.ts';
import { disabledPluginReferences, pluginByReference, pluginEnabled, pluginOwnsPath, pluginPackageDirs, pluginDeclarationDir, catalogFromGeneration, pluginPreferenceValues, resolvePluginCatalog, discoverProjectCatalog, scopedProjectFolder, containedPath, type PluginCatalog } from './extension-catalog.ts';
import { HttpError, readBody, readJson, sendJson, type EventHub } from './http.ts';
import { ScreenshotStore, type ScreenshotLayout, type ScreenshotRecord } from './screenshots.ts';
import { ActivityLog, ActivityRejected } from './activity-log.ts';
import { cancelBlockedReason, JobFailure, JobIssue, JobRefused, JobRunner, publishCancelState, runProcess, throwIfJobCancelled, type Job, type JobContext } from './jobs.ts';
import { fetchUpdateSources, loadedUpdateRevisions, pendingUpdateWorkspace, runUpdate, updateStatus, type LoadedUpdateRevisions, type UpdateDeps, type UpdateResult, type UpdateStatus } from './update.ts';
import { RemoteUpdates, type RemoteTip } from './remote-updates.ts';
import { discoverPackagers, discoverPackagersWithCatalog, packagerFor, platformsFor, publishedOnly, targetOf, validSetupStatus, type BuildTarget, type HeadsetDevelopmentRuntime, type IdentityField, type PackagerDiscovery, type PackagerSetupStatus, type PackagerSetupStep, type RoleSelection } from './packagers.ts';
import { declaredCapabilities, runRegistryOf, type RunRegistry } from './run-declarations.ts';
import { resolveRun } from '../ui/shared/models/run-resolver.ts';
import { GOVERNOR_TUNING, isGovernorTuning, type GovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
import { selectPlatform, switchRunSettings } from '../ui/shared/models/platform-choice.ts';
import { PackageList, packageOutput } from './packages.ts';
import { discoverHandProviders, sameHandProvider, handRegistry, handProviderKey, webxrHandProvider, type HandProviderKey } from './hand-providers.ts';
import { compatibleLaunchUrl, launchParameters } from './launch-aliases.ts';
import { isNativeLauncherDocument } from '@app/runtime/core';
import { LiveHands, sendHandProfile, observeHandProfile } from './hands-live.ts';
import { correctionChoice, correctionKey, liveCorrectionRegistry, saveCorrectionChoice } from './hand-correction-state.ts';
import { HandCorrectionArtifacts } from './hand-correction-artifacts.ts';
import { HandsRunOverrides, isRunHandsId, type HandsRunContext } from './hands-run-overrides.ts';
import { HAND_APPEARANCE_DEFAULTS, handProfile, resolvePointerLook, type HandProfile, type PointerLook } from '@app/runtime/core';
import { discoverHandMeshPlugins, type HandMeshRegistry } from './hand-mesh-plugins.ts';
import { meshChoice, meshKey, saveMeshChoice } from './hand-mesh-state.ts';
import { HandMeshRun } from './hand-mesh-run.ts';
import { meshPackageInput } from './hand-mesh-package.ts';
import { handPackageSupport } from './hand-package-support.ts';
import { HandMeshRetirement } from './hand-mesh-retirement.ts';
import { resolveAppHandPreset, resolveOperationHands, readHandPreset, readSelectedHandPreset, writeHandPresetState, readHandPresetsState, handPresetsList, mutateHandPresets, detachHandPreset, copyIntoAppPreset, presetOwner } from './hands-presets-state.ts';
import { handAvailabilityByPlatform } from '../ui/shared/models/hand-availability.ts';
import { saveHandsState, saveHandAdjustments, selectedHandProvider, validHandProviderKey, resolveHandInput, resolveHeadsetInput, type HandContext, type HandsState } from './hands-state.ts';
import { collectBuildInputs, localDependencyFingerprint, unreadableNow, type BuildInputs } from './build-inputs.ts';
import { projectManifest, manifestFile, ARCHIVE, buildTargetOf, compareVersions, CONTROLLER_MODES, headsetInputsOf, isHeadsetBuild, defaultEntry, isArchivedId, liveId, MANIFEST, ManifestConflictError, MoveRefused, nextVersion, PROJECTS, UNSORTED, readProject, saveManifest, selectionOf, validateManifest, pointerErrors, type ControllerModelsMode, type FieldError, type Manifest, type Project } from './projects.ts';
import type { XrInputs } from './hand-policy-document.ts';
import { archiveProject, readLayout, removeEmptyProjectSection, unarchiveProject } from './layout.ts';
import { discoverPublishers, discoverPublishersWithCatalog, readSetupStatus, normalizeReleaseCatalog, publicationUrl, publisherFor, publisherUnconfigured, releaseIdProblem, secureAppAddress, type PublicationCard, type PublicationIdentity, type Publisher, type PublisherDiscovery, type PublisherReleaseCatalog, type PublisherStatus } from './publishers.ts';
import { appVersionDocument, compareVersions as compareReleaseVersions, highestVersion, publicationCard, publicationIdentity, receiptMatchesOutput, suggestedVersion, verifyBuildReceipt, versionProblem, writeBuildReceipt, type PublicationConfig } from './publication.ts';
import { listMonitors } from './monitors.ts';
import { RunSettings } from './run-settings-api.ts';
import { AppAi } from './app-ai.ts';
import type { PluginServicesAvailability } from './plugin-services-availability.ts';
import { HEADSET_ANDROID_TOOLS } from '../ui/shared/headset-notices.ts';
import { launchPreviewBrowser } from './preview-browser.ts';
import type { MonitorPlacement } from './run-local-bindings.ts';
import type { PortableRunValuesByPlatform } from './portable-run-values.ts';
import { parseRunReceipt, projectRunOperation, type AdmittedRunSettings, type RunDisplay, type RunOperation, type RunSettingsReceipt } from './run-operation-snapshot.ts';
import { importPluginSample, ProjectRefused } from './workspace.ts';
import { projectIconSource } from './project-icons.ts';
import { openJobStage, recoverJobStages, stagingRoot, type JobStage, type StageKind, type StagingCleanup } from './job-staging.ts';
import { cleanupLedgerFile, originalXrbuildHome } from './cleanup-pending.ts';
import { recordReleaseRetention } from './release-retention.ts';

/** Providers compiled into app-host: never shipped as plugin folders. */
/** How long Run and Preview wait for a plugin services update already in flight before refusing. */
export const PLUGIN_CHANGE_WAIT_MS = 60_000;
/** What Build and Publish tell a person while components are out of date; the words a failed discovery used. */
/** Names the fields a plugin's settings and configuration forms are made of, so a save can say which ones it was made from. */
function schemaRevision(meta: { settings?: unknown; panelSettings?: unknown; config?: unknown }): string {
  return createHash('sha256').update(JSON.stringify([meta.settings ?? null, meta.panelSettings ?? null, meta.config ?? null])).digest('hex');
}
/** The placeholder lists shown while a reload is under way: never a verified view to put back. */
const REFRESHING_LISTS = 'Plugin services are refreshing';
const OUTDATED_COMPONENTS = 'Application components changed or their rebuild failed or is unfinished; choose Rebuild to prepare them';
const PENDING_DISCOVERY_MAX_AGE_MS = 1000;
const BUILTIN_PROVIDERS = new Set(['desktop', 'none', 'mouse', 'keyboard', 'replay', 'simulated']);
const TARGET_LABEL: Record<BuildTarget, string> = { host: 'Desktop', webxr: 'WebXR' };

const APP_ICON = path.join('packages', 'app-icon', 'src', 'cli.ts');
const OPEN_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'open-folder.ps1');
const RECYCLE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'recycle.ps1');

/** How an action is admitted: with the receipt of the page it was started from, or already captured. Without either, as saved now. */
export interface RunAdmission { receipt?: RunSettingsReceipt; settings?: AdmittedRunSettings }
export interface RunOptions extends RunAdmission {
  cameraView?: boolean; handTimeline?: boolean;
  /** Host launch options for this run only. */
  hostLaunch?: HostLaunchOptions;
  /** The Build platform whose version this run shows (a run started from Build). */
  versionFrom?: string;
}
/** An action's body: its receipt and its own named options. The values it uses are never sent. */
export function actionBody<T extends object>(raw: unknown, options: readonly (keyof T & string)[]): T & { receipt: RunSettingsReceipt } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'The request must be an object');
  const unknown = Object.keys(raw).find(key => key !== 'receipt' && !(options as readonly string[]).includes(key));
  if (unknown) throw new HttpError(400, `Unsupported field ${unknown.slice(0, 40)}; the app's saved Run settings are used`);
  return { ...raw as T, receipt: parseRunReceipt((raw as { receipt?: unknown }).receipt) };
}
/** The runtime's view of the admitted inputs and Hands. A Hands preset without a Hand input changes nothing. */
function admittedSelection(settings: AdmittedRunSettings) {
  const { selection, hands, revision } = settings, tracked = hands?.runtimeName ? [hands.runtimeName] : [];
  return { input: tracked[0] ?? 'none', inputs: [...selection.inputs.filter(input => input !== 'hand'), ...tracked], display: selection.display, platform: selection.platform,
    handPolicy: hands?.policy ?? 'off' as const, handSource: hands ? { ...hands.source } : null, handPresetId: hands?.presetId ?? 'default', handPresetName: hands?.presetName ?? 'Default',
    handRevision: hands ? hands.baseRevision ?? hands.libraryRevision : revision, handProfile: structuredClone(hands?.profile ?? handProfile()), handPostprocessing: structuredClone(hands?.postprocessing ?? meshChoice(undefined)), handCorrection: structuredClone(hands?.correction) };
}

/** What Publish, Build and Export make, taken once when the action is started: its Run settings and the app's controller bindings. */
interface DeliveryAdmission { settings: AdmittedRunSettings; controllers: ResolvedControllerMapping | null }
/** The Run settings a delivery uses, for its log. */
function deliveryLines({ settings, controllers }: DeliveryAdmission): string[] {
  const { choice, platform, selection, flat, fullscreen } = settings, name = platform[0].toUpperCase() + platform.slice(1);
  const values = settings.target.startsWith('host:') ? [selection.display, flat ? '2D' : '3D', fullscreen ? 'fullscreen' : 'windowed'] : [];
  return [`Run settings: ${[`${name}, ${choice.kind === 'preset' ? `preset "${choice.name}"` : 'Custom'}`, ...values].join(', ')}`, ...settings.notices, ...(controllers ? controllerMappingLog(controllers) : [])];
}

const jobSummary = (j: Job) => ({ ...j, lines: undefined });
/** Headset setup's checklist step that installs the adb a Headset Run uses. */
const HEADSET_TOOLS_STEP = 'platform-tools';

/** Release support of the selected publisher as the UI sees it (`publication.releases`). */
export interface PublicationReleases {
  supported: true;
  /** last known catalog from the publisher; null before the first read or while unavailable */
  catalog: PublisherReleaseCatalog | null;
  error: string | null;
  /** the draft to show: the saved draft while it still exceeds retained history, else the suggestion */
  nextVersion: string;
  suggestedVersion: string;
}

/** Publication belongs to the standalone WebXR choice; headset platforms only consume its saved route. */
/** Deploying app output is independent of the chosen package target/platform. */
function publicationTargetOf(m: Manifest): boolean {
  return m.kind === 'app';
}

/**
 * The package identity a packager validates and builds with: the platform's string plugin settings plus derived
 * defaults. For a published-only packager (Headset) the obsolete stored Embed choice is not part of it: an old
 * `plugins.<platform>.embed` stays in storage until the next explicit save, but never reaches the target.
 */
export function packageIdentityOf(m: Manifest, platform: string, fields: readonly IdentityField[], publishedOnlyPackager = false): Record<string, string> {
  const identity = Object.fromEntries(Object.entries(m.plugins?.[platform] ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !(publishedOnlyPackager && entry[0] === 'embed')));
  if (fields.some((field) => field.key === 'title') && !identity.title) identity.title = m.name;
  if (fields.some((field) => field.key === 'version') && !identity.version) identity.version = '0.1.0';
  const idField = fields.find((field) => field.key === 'id' && field.deriveStyle);
  if (idField && (!identity.id || idField.followsTitle)) {
    const title = identity.title ?? m.name;
    if (idField.deriveStyle === 'filename') identity.id = `${idField.prefix ?? ''}${title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
    else {
      const name = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
      identity.id = `${idField.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
    }
  }
  return identity;
}

/** Whether and how a project can be packaged (shown by the UI, enforced by packageBuild). */
export interface Packaging {
  available: boolean;
  /** Manifest plugin section that stores package identity. */
  platform: string;
  /** Folder under workspace builds/ and build/ for this package type. */
  channel: string;
  packager: string | null;
  setupSupported?: boolean;
  /** identity fields the packager declares */
  fields: IdentityField[];
  /** the platform's packages always run fullscreen (Station); otherwise Fullscreen is the person's choice */
  fullscreen?: boolean;
  /** the platform's packages always open the app's current published page: no Embed choice, Build needs publication */
  publishedOnly?: boolean;
  /** the packager's complaints about the project's identity, as manifest fields (package.<key>) */
  errors: FieldError[];
  /** why packaging is unavailable */
  reason: string | null;
}

const normalizedLock = (value: string) => value.replace(/\r\n/g, '\n');
const PACKAGE_GRAPH_STAMP = path.join('node_modules', '.xrb-package-graph');
const PACKAGE_GRAPH_IGNORED = new Set(['.git', 'node_modules', 'dist', 'build', 'builds', 'third_party']);
async function packageGraphFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  await walkFileBatches('', async rel => {
    const children: string[] = [];
    for (const entry of await fs.readdir(path.join(root, rel), { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return []; throw error; })) {
      if (PACKAGE_GRAPH_IGNORED.has(entry.name) || isCoreCopyBackup(entry.name) || entry.isSymbolicLink()) continue;
      const next = path.join(rel, entry.name);
      if (entry.isDirectory()) children.push(next);
      else if (entry.name === 'package.json' || (!rel && entry.name === 'pnpm-workspace.yaml')) files.push(next);
    }
    return children;
  });
  return files.sort();
}
async function readPackageGraph(root: string) {
  const files = await packageGraphFiles(root);
  return inFileBatches(files, async file => ({ file, bytes: await fs.readFile(path.join(root, file)) }));
}
function packageGraphFingerprint(entries: Awaited<ReturnType<typeof readPackageGraph>>): string {
  const hash = createHash('sha256');
  for (const { file, bytes } of entries) hash.update(file.split(path.sep).join('/')).update('\0').update(bytes).update('\0');
  return hash.digest('hex');
}
/** The package folders a pnpm lockfile installs (its importers), as relative paths with forward slashes. */
export function lockImporters(lock: string): Set<string> {
  const importers = new Set<string>();
  let inside = false;
  for (const line of lock.split(/\r?\n/)) {
    if (/^\S/.test(line)) { inside = line.trim() === 'importers:'; continue; }
    const match = inside ? /^ {2}(\S[^:]*):/.exec(line) : null;
    if (match) importers.add(match[1].replace(/^['"]|['"]$/g, ''));
  }
  return importers;
}
/** Installed package folders keep their dependency links; with a lockfile only the folders it installs are checked. */
async function packageLinksReady(root: string, entries: Awaited<ReturnType<typeof readPackageGraph>>, importers?: Set<string>): Promise<boolean> {
  const checked = await inFileBatches(entries, async ({ file, bytes }) => {
    const folder = path.dirname(file);
    if (path.basename(file) !== 'package.json' || folder === '.' || importers && !importers.has(folder.split(path.sep).join('/'))) return true;
    const manifest = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    const needsLinks = ['dependencies', 'devDependencies', 'optionalDependencies'].some((key) => Object.keys(manifest[key] as Record<string, unknown> ?? {}).length > 0);
    return !needsLinks || await fs.access(path.join(root, folder, 'node_modules')).then(() => true, () => false);
  });
  return checked.every(Boolean);
}
async function writePackageGraphStamp(root: string): Promise<void> {
  const file = path.join(root, PACKAGE_GRAPH_STAMP);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${packageGraphFingerprint(await readPackageGraph(root))}\n`, 'utf8');
}
export async function packageGraphReady(root: string): Promise<boolean> {
  if (!await fs.access(path.join(root, 'node_modules')).then(() => true, () => false)) return false;
  const lock = await fs.readFile(path.join(root, 'pnpm-lock.yaml'), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (lock !== null) {
    const installed = await fs.readFile(path.join(root, 'node_modules', '.pnpm', 'lock.yaml'), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (installed === null || normalizedLock(lock) !== normalizedLock(installed)) return false;
  }
  const stamp = await fs.readFile(path.join(root, PACKAGE_GRAPH_STAMP), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (stamp === null) return false;
  const graph = await readPackageGraph(root);
  return stamp.trim() === packageGraphFingerprint(graph) && await packageLinksReady(root, graph, lock === null ? undefined : lockImporters(lock));
}

/** Temporary run settings by kind; each kind is validated by its own endpoint and read by its own delivery. */
export interface RuntimeSettings {
  componentSettings?: Record<string, Record<string, string>>;
  appSettings?: AppSettingValues;
  /** Sparse temporary choices replace the saved intent, including when empty after reset. */
  rendering?: RenderIntent;
  renderingBaseline?: RenderBaseline;
  /** The cursor chosen during this run, replacing the saved one for this run only. */
  cursor?: AppCursor;
  /** A headset run's Input (Hands, Controllers), Controller models, Hand ray and pointer look chosen during this run: only the fields changed. */
  headset?: HeadsetLive;
}
/** The live-changeable Headset values: Controller models, Hand ray and the pointer's look. */
export interface HeadsetLive { hands?: boolean; controllers?: boolean; controllerModels?: ControllerModelsMode; handRay?: boolean; pointer?: Partial<PointerLook> }

/** What a Build has resolved its package to need; the prepared-runtimes entry of the preparation list reads it. */
// `mesh` is the selected mesh layer: it owns plugin dependencies its payload needs, not delivery runtimes.
interface DeliveryNeeds { owners: DeliveryOwner[]; use: DeliveryUse; mesh?: DeliveryOwner }
/** An app's cursor style and scale as runs and packages start it (Runtime > Mouse). */
interface AppCursor { cursor?: string; cursorScale?: number }
/** What a publication stages: the browser hand policy, its profile and the Headset inputs. */
interface PublicationSelection { handPolicy: 'off' | 'native' | 'webxr'; handProfile?: HandProfile; headsetInputs?: XrInputs }
const dependencyOwners = (needs: DeliveryNeeds) => needs.mesh ? [...needs.owners, needs.mesh] : needs.owners;
type PanelPreparationRequest = PreparationRequest<DeliveryNeeds>;
interface HeadsetFence { closed: boolean; last: Map<string, { identity: string; runtime: NonNullable<HeadsetStatus['runtime']> }> }
const PLUGIN_SETUP_JOBS = new Set<Job['kind']>(['packager-setup', 'publisher-setup']);
const QUEUED_UPDATE_RETRY_MS = 2_000;
const RUNTIME_FILE_JOBS = new Set<Job['kind']>(['update', 'host-rebuild', 'cache-cleanup', 'desktop-setup', 'mesh-setup', 'tool-setup', 'headset-runtime', ...PLUGIN_SETUP_JOBS]);
const RESTART_SETUP_TIMEOUT_MS = 15 * 60_000;
const READY: PreparationCheck = { ready: true };
/** The entries only a resolved package can check: what the package itself needs on this machine. */
const DELIVERY_PREPARATIONS = ['delivery-runtimes', 'plugin-dependencies'];
/**
 * The preparation a job of this kind does in its own log before its work; other kinds prepare nothing. Rebuild prepares
 * only what the checks report missing or outdated (the checks Run trusts); Rebuild all (`all`) prepares every entry.
 */
function jobPreparation(kind: string, all = false): PanelPreparationRequest | null {
  switch (kind) {
    case 'host-rebuild': return all ? { action: 'rebuild', native: true, force: true } : { action: 'rebuild', native: true };
    case 'run': return { action: 'run', native: true };
    case 'preview-run': case 'web-build': case 'icon-render': return { action: 'browser' };
    // Build prepares native output itself once it knows the target (packageBuild); here only what every package needs.
    case 'package': return { action: 'package' };
    default: return null;
  }
}

/**
 * A selected setting value as the Hands section shows it before a run. A select stores a lower-case identifier
 * ("tensorrt") while its option label spells the name for people ("TensorRT (experimental)"), so when the label,
 * less its trailing note in parentheses, differs from the value only in case, the label's spelling shows. Only case is
 * taken, so a label that words the value otherwise ("Version 2" for "v2") leaves the value.
 */
function selectedInUseValue(field: PluginSetting, value: SettingValue): string {
  const text = String(value), label = field.options?.find(option => option.value === value)?.label.replace(/\s*\([^()]*\)$/, '');
  return label !== undefined && label.toLowerCase() === text.toLowerCase() ? label : text;
}

type WarmHeadsetTransport = {
  device: { serial: string; id: string }; browser: HeadsetLaunch;
  runtime: { remote: string; identity: HeadsetRuntimeIdentity };
  listener: HeadsetGatewayListener; release: (deadline?: number) => Promise<void>;
};
type WarmHeadset = {
  key: string; abort: AbortController; expires: ReturnType<typeof setTimeout>;
  dev?: PreparedHeadsetDev; transport?: WarmHeadsetTransport; mapping?: Promise<void>;
};

export class Panel {
  readonly handSessions: HandSessions;
  readonly jobs = new JobRunner();
  private activeHandSource: HandProviderKey | null = null;
  private nativeHandPolicy: 'off' | 'native' | null = null;
  private meshRun: HandMeshRun | null = null;
  private meshStatus = 'None';
  private readonly meshRetirement = new HandMeshRetirement();
  private get activeMeshRun(): HandMeshRun | null { return this.handSessions?.meshRun ?? this.meshRun; }
  private applyMeshChoice(state: Pick<HandsState, 'raw' | 'revision'>, registry: HandMeshRegistry, run = this.activeMeshRun): boolean {
    if (!run) return false;
    try {
      const choice = meshChoice(state.raw.postprocessing);
      // A layer switched off runs nothing, exactly like no layer.
      const selected = choice.enabled === false ? null : choice.selected;
      const plugin = selected ? registry.plugins.find(p => meshKey(p) === meshKey(selected)) : null;
      const saved = selected ? choice.settings[meshKey(selected)] : null;
      if (selected && (!plugin?.available || !saved || saved.version !== plugin.declaration.settingsVersion)) {
        run.unavailable(state.revision); return false;
      }
      run.configure(plugin ?? null, saved?.values ?? {}, state.revision); return true;
    } catch { run.unavailable(state.revision); return false; }
  }
  private async stopMesh(): Promise<void> {
    const run = this.meshRun; this.meshRun = null;
    const drained = await (run ? this.meshRetirement.retire(run) : this.meshRetirement.drain());
    if (!drained) this.meshStatus = 'Skeleton fallback: mesh child cleanup failed; retry cleanup before using mesh';
  }
  private handRuntimeStates = new Map<string, string>();
  /** Per plugin and setting: what the current run reported it actually uses (`inUse`), cleared when the run ends. */
  private settingsInUse = new Map<string, string>();
  /** Per project: the Build platform (`target:platform`) whose package version a run from Build shows. */
  private savingHands = false;
  private activeHandPresetId = 'default';
  private sessionHandPresetId = 'default';
  private runHands: HandsRunOverrides | null = null;
  private currentRunHands(): HandsRunOverrides | null {
    return this.runner.state().phase === 'running' ? this.runHandsForDiagnostics() : null;
  }
  /** Stop keeps the bound runtime diagnostic readable, but does not keep its editor alive. */
  private runHandsForDiagnostics(): HandsRunOverrides | null {
    const phase = this.runner.state().phase;
    return (phase === 'running' || phase === 'stopping') && this.liveHands === this.runHands?.live ? this.runHands : null;
  }
  private requireRunHands(id: unknown): HandsRunOverrides {
    const run = this.currentRunHands();
    if (!run || run.id !== id) throw new HttpError(409, 'Running app changed or stopped; reload Hands');
    return run;
  }
  private async handsPreset(id?: unknown) {
    if (isRunHandsId(id)) return this.requireRunHands(id).read();
    return id === undefined ? readSelectedHandPreset(this.repo, this.workspace) : readHandPreset(this.repo, this.workspace, id);
  }
  /**
   * The Hands page marks its edits as custom: an edit to the selected preset first copies it into the base settings
   * (Custom) and selects those, so the stored preset only changes through Save preset. Other editors are unaffected.
   */
  private async customHandsEdit<P extends { id: string }>(req: IncomingMessage, preset: P, body: { revision?: unknown }): Promise<P> {
    if (req.headers['x-ds-preset-edit'] !== 'custom' || isRunHandsId(preset.id) || this.currentRunHands()) return preset;
    // An app's Hands dialog: the edit lands in that app's own Custom preset (made from the values in use on its first
    // edit). No saved preset, no other app's values and not the workspace's Custom values or choice change.
    const app = req.headers['x-ds-preset-app'];
    if (typeof app === 'string' && app) {
      const owner = decodeURIComponent(app);
      if (await presetOwner(this.repo, this.workspace, preset.id) === owner) return preset;
      const id = await copyIntoAppPreset(this.repo, this.workspace, preset.id, owner, body.revision);
      const own = await this.handsPreset(id) as unknown as P & { state: { revision: string } };
      body.revision = own.state.revision;
      return own;
    }
    if (preset.id === 'default') return preset;
    const base = await detachHandPreset(this.repo, this.workspace, preset.id, body.revision);
    if (this.sessionHandPresetId === preset.id) this.sessionHandPresetId = 'default';
    body.revision = base.revision;
    return await this.handsPreset('default') as unknown as P;
  }
  private presetWriter(id: string): typeof import('./hands-state.ts').writeHandsState {
    return async (core, workspace, revision, update) => {
      if (isRunHandsId(id)) return this.requireRunHands(id).write(revision, update);
      if (this.currentRunHands()) throw new HttpError(409, 'Hands is controlling the running app; reload before editing');
      return writeHandPresetState(core, workspace, id, revision, update);
    };
  }
  /** Aborts the running post-processing install; its downloads are kept for the next Install. */
  private meshSetupAbort: AbortController | null = null;
  /** Chosen setup files by id: a private copy each, removed once its install ends. */
  private meshSetupInputs = new Map<string, { owner: string; file: string }>();
  openSetupHelp: (url: string) => Promise<void> = openSetupHelp;
  designSetupHelp?: () => Promise<SetupHelpLink>;
  private preparingNativeRun = false;
  private preparingPreview = false;
  private changingPlugins = false;
  private maintainingCache = false;
  private readonly workspaceInstalls = new Set<{ jobId?: number; done: Promise<void> }>();
  private pluginConsumers = 0;
  private disposing = false;
  private servicesRevision: string | null = null;
  private servicesPending = false;
  private servicesProblem: string | null = null;
  /**
   * Set while application components are out of date and the plugins keep running from the last good copy. It gates Build,
   * Publish and launches exactly as a problem did, but is no problem: nothing is hidden, emptied or marked.
   */
  private servicesOutdated: string | null = null;
  /** Set when executed plugin module code changed: only a panel restart clears servicesPending. */
  private servicesNeedRestart = false;
  /** The verified lists a failed scan took off the page without unloading their services; an unchanged scan puts the same instances back. */
  private emptiedView: { packagers: PackagerDiscovery; publishers: PublisherDiscovery } | null = null;
  /** True while the lists shown are not backed by loaded services; only the first emptying of loaded lists saves a view, so a placeholder or a second failure never does. */
  private listsUnloaded = false;
  private emptyListsKeeping(): void {
    if (!this.listsUnloaded) this.emptiedView = { packagers: this.packagerState, publishers: this.publisherState };
    this.listsUnloaded = true;
  }
  private listsLoaded(): void { this.listsUnloaded = false; this.emptiedView = null; }
  private servicesSync: { work: Promise<void>; deadline: number; onTimeout: () => void; serviceChange: Promise<void> | null } | null = null;
  private servicesCheckedMs = 0;
  private readonly executedPluginCode = new Map<string, string>();
  /**
   * How old the last plugin discovery may be before a page read starts another. Discovery is thousands of awaited file
   * reads (seconds with installed application components), and an open page polls gated reads several times a second,
   * so an age of a second or two keeps discovery running most of the time. Changes the panel makes refresh services at
   * once and every action rescans first, so this only bounds how late a read shows a change made outside the panel.
   */
  discoveryMaxAgeMs = 30_000;
  discoveryTimeoutMs = 10_000;
  discoverPluginServices = pluginDiscoverySnapshot;
  onPluginSourcesInvalidated: () => void = () => {};
  onPluginSourcesChanged: () => Promise<void> = async () => {};
  restartPending = false;
  private quitPending = false;
  warmRestartEnabled = false;
  restartPreparing = false;
  warmRestartFailure: string | null = null;
  warmRestartFailureCode: 'rebuild-required' | null = null;
  private warmRestartAccepted = new Set<string | object>();
  private readonly warmActivityIds = new Map<string, object>();
  private readonly pluginConsumerIds = new Set<object>();
  private markWarmActivity(kind: string) { this.warmActivityIds.set(kind, {}); }
  restartActivities: () => object[] = () => [];
  restartWorkPending = () => this.restartActivities().length > 0 || this.extensions.busy;
  private captureOwner: { label: string } | null = null;
  /** Shared exclusion for explicit acquisition tools and app launch preparation. */
  acquireCapture(label: string): () => void {
    if (this.handSessions.busy || this.captureOwner || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.restartPending || this.changingPlugins || this.maintainingCache || this.pluginConsumers || this.settingsWrites.size || this.jobs.active().length)
      throw new HttpError(409, this.captureOwner ? `${this.captureOwner.label} owns capture. Stop it first.` : 'Another app or panel operation owns acquisition. Stop it first.');
    const owner = { label }; this.captureOwner = owner;
    let released = false;
    return () => { if (!released && this.captureOwner === owner) this.captureOwner = null; released = true; };
  }
  private refuseCaptureConflict(): void {
    if (this.captureOwner) throw new HttpError(409, `${this.captureOwner.label} owns capture. Stop it first.`);
  }
  private readonly restartFileWrites = new Map<AbortController, Promise<void>>();
  private refuseRestartFileWrite(): void {
    if (this.restartPending) throw new HttpError(409, 'The panel is restarting');
    if (this.restartPreparing) throw new HttpError(409, 'Wait for the panel restart before changing runtime files');
  }
  async withRestartFileWrite<T>(work: (check: () => void) => Promise<T>): Promise<T> {
    this.refuseRestartFileWrite();
    const controller = new AbortController();
    const check = () => controller.signal.throwIfAborted();
    const done = Promise.resolve().then(() => { check(); return work(check); });
    this.restartFileWrites.set(controller, done.then(() => {}, () => {}));
    try { return await done; } finally { this.restartFileWrites.delete(controller); }
  }
  private readonly settingsWrites = new Map<string, Set<object>>();
  private async withSettingsWrite<T>(id: string, write: () => Promise<T>): Promise<T> {
    const activity = {}, writes = this.settingsWrites.get(id) ?? new Set<object>();
    writes.add(activity); this.settingsWrites.set(id, writes);
    try { return await write(); }
    finally { writes.delete(activity); if (!writes.size) this.settingsWrites.delete(id); }
  }
  readonly runner = new HostRunner();
  readonly rawHandPublications = new RawHandPublicationBroker();
  readonly deliveredAppInputs = new DeliveredAppInputBroker();
  readonly recordedInputs = new RecordedInputBroker();
  readonly captureTargets: InputCaptureTargets;
  desktopSetup: DesktopSetup;
  /** Test seams for Update (a stubbed Git runner or rebuild); production uses Git and rebuildHost. */
  updateDeps: Partial<UpdateDeps> = {};
  readonly remoteUpdates: RemoteUpdates;
  private updateLast: UpdateStatus | null = null;
  /** A status read already in flight must drain before the reserved Update starts Git mutations. */
  private updateStatusRead: Promise<UpdateStatus> | null = null;
  readonly packages: PackageList;
  readonly hub: EventHub;
  /** Short structured lines (Hands sessions and the Hands page) for the console on every page; see activity-log.ts. */
  readonly activity: ActivityLog;
  /** the core repo (host build, templates) */
  readonly repo: string;
  /** the private integration workspace (plugins, dependencies, packages and generated state) */
  readonly workspace: string;
  /** project repository root (projects, layout and app package workspace) */
  readonly projects: string;
  /** User workspaces created by the panel may create their initial lockfile on first install. */
  readonly bootstrapPackageLock: boolean;
  private packagerState: PackagerDiscovery = { found: [], problems: [] };
  private publisherState: PublisherDiscovery = { found: [], problems: [] };
  /** packager plugins found in the workspace (loadPackagers) */
  get packagers(): PackagerDiscovery { return this.packagerState; }
  set packagers(value: PackagerDiscovery) {
    this.packagerState = value;
    if (!this.swapView) this.headsetStatusRead = null;
    this.retainServices('packager', value.found.map(f => ({ name: f.packager?.name, owner: f.plugin?.meta?.title ?? f.plugin?.key ?? f.dir, loaded: f.loaded, service: f.packager, entry: f })));
  }
  /**
   * While a new generation replaces the loaded one in place, the lists, names, platforms, settings and status read the
   * previous generation's descriptions until every new service has loaded, then switch in one step. Actions never read this.
   */
  private swapView: { packagers: PackagerDiscovery; publishers: PublisherDiscovery; runtime: string | null; extensions: ReturnType<PanelExtensions['statusSnapshot']> } | null = null;
  /** Names the copy whose fields the Plugins page shows now: its sources' revision and the built copy it reads, so a save made from other fields is refused wherever it commits. */
  private shownGeneration(): string { return `${this.servicesRevision}\0${this.swapView ? this.swapView.runtime : this.servicesRuntime}`; }
  private get shownPackagers(): PackagerDiscovery { return this.swapView?.packagers ?? this.packagerState; }
  private get shownPublishers(): PublisherDiscovery { return this.swapView?.publishers ?? this.publisherState; }
  /** publisher plugins found in the workspace (loadPublishers) */
  get publishers(): PublisherDiscovery { return this.publisherState; }
  set publishers(value: PublisherDiscovery) { this.publisherState = value; this.retainServices('publisher', value.found.map(f => ({ name: f.publisher?.name, owner: f.plugin?.meta?.title ?? f.plugin?.key ?? f.dir, loaded: f.loaded, service: f.publisher, entry: f }))); }
  /**
   * Every plugin service instance created and not yet closed, by kind, name and the generation it came from. Lists
   * emptied while services are pending keep them here, so a later swap still closes what the old generation holds.
   */
  private readonly retainedServices = new Map<string, LoadedService>();
  /** When a found service from a generation was loaded: freshness counts that generation's files from then. */
  private readonly serviceLoadedMs = new WeakMap<object, number>();
  /** The plugin services the last swap loaded in place, for the job that ran it. */
  private lastPluginReload: { ctx: JobContext; names: string[] } | null = null;
  /** Why the last plugin services swap fell back to a restart; null when it did not. */
  private reloadFallback: string | null = null;
  private retainServices(kind: LoadedService['kind'], found: Array<{ name: string; owner: string; loaded?: LoadedFrom; service: object; entry: object }>): void {
    const now = Date.now();
    for (const item of found) {
      if (!item.service || typeof item.service !== 'object') continue;
      const runtimeRoot = item.loaded?.runtimeRoot ?? null;
      this.retainedServices.set(`${kind}\0${item.name}\0${runtimeRoot ?? ''}`, { kind, name: item.name, owner: item.owner, ownerKey: (item.entry as { plugin?: { key?: string } }).plugin?.key, declaration: (item.entry as { declaration?: string }).declaration, runtimeRoot, inPlace: !!item.loaded?.inPlace, service: item.service as LoadedService['service'] });
      if (runtimeRoot) this.serviceLoadedMs.set(item.entry, now);
    }
  }
  /** last status and release catalog per publisher and publication (publisher \n id \n slug); see cachedStatus */
  // `generation` counts publication jobs that ended: a status read begun before one ended is never kept as fresh.
  private readonly publicationStatuses = new Map<string, { status: PublisherStatus | null; catalog: PublisherReleaseCatalog | null; catalogError: string | null; checkedMs: number; refresh: Promise<void> | null; generation: number }>();
  /** a cached status older than this is refreshed in the background */
  publicationStatusMaxAgeMs = 15_000;
  /** tests: wait for a refresh instead of answering from the cache */
  awaitPublicationStatus = false;
  /** how many `publication-status` events this panel has sent; see publicationStatusRevision */
  private publicationStatusChanges = 0;
  /**
   * Per-job staging (publication, source and package inputs): the cleanup ledger that records stages a job could not
   * remove, the removal and owner probe (fixtures inject failures), and the explicit debug keep (`XRB_KEEP_STAGING=1`).
   */
  stagingCleanup: StagingCleanup;
  /** Recover finished jobs' leftover stages before the next staging job: at the first one and after a failed removal. */
  private stagingRecovery = true;
  /** Opaque identity for this running panel instance; restart recovery waits for it to change. */
  readonly instanceId = randomUUID();
  private pendingUpdateActivation: { jobId: number; message: string; notBefore: number } | null = null;
  private updateActivationTimer: ReturnType<typeof setTimeout> | null = null;
  private restartRequestedMs = 0;
  /** loopback URL supplied to panel-launched native apps for local workspace navigation */
  panelUrl: string | null = null;
  readonly debugTools: DebugTools;
  readonly extensions: PanelExtensions;
  /** when this process started: code changed on disk after it needs a restart (panelFreshness) */
  startedMs = Math.floor(performance.timeOrigin);
  /** the last panel freshness scan, reused briefly so several open pages do not repeat it */
  private freshness: { value: PanelFreshness; checkedMs: number } | null = null;
  freshnessMaxAgeMs = 5_000;
  onQuit: () => void = () => {};
  onRestart: () => void = () => {};
  launchBrowser: typeof launchPreviewBrowser = launchPreviewBrowser;
  /** Metadata probe injection for device-free fixtures. */
  nativeProviders: typeof listProviders = listProviders;
  /** Screen enumeration injection for device-free fixtures. */
  monitors: typeof listMonitors = listMonitors;
  /** Every app's Run settings, and the one admission of Run, Publish, Build and Export. */
  readonly runSettings: RunSettings;
  readonly appAi: AppAi;
  /** Device-free transport injection for native control/ack fixtures. */
  nativeHandSocket: typeof WebSocket = WebSocket;
  private liveHands: LiveHands | null = null;
  private correctionArtifacts = new HandCorrectionArtifacts();
  private nativeHandObserver: { live: LiveHands; url: string; close: () => void } | null = null;
  private stopPackageWatch: () => void = () => {};
  private previewProjection: { route: string; token: string; session: string; fullscreen: boolean; projection: 'perspective' | 'orthographic'; projectId: string; handPolicy: 'off' | 'webxr'; /** A run on a headset: what its pages are stamped with. */ headset?: { inputs: XrInputs; controllers: StampedControllerMapping | null }; headsetBuilt?: { project: Project; entry: string; timing?: HeadsetRunTiming }; /** The app's address, once the window is proven to be on the chosen screen. */ release?: string } | null = null;
  /** The app that runs, as it was admitted: the base of its live values until the run ends. */
  private activeRun: { projectId: string; manifest: Manifest } | null = null;

  constructor(repo: string, workspace: string, hub: EventHub, projects = workspace, bootstrapPackageLock = false) {
    assertUserRoot(repo, workspace);
    assertUserRoot(repo, projects);
    this.repo = repo;
    this.workspace = workspace;
    // The private ledger of the selected original home, which `pnpm cleanup:pending` reads (never a workspace or sandbox).
    // Inside a managed test run it lives in the run, so tests never write the real home.
    const testRun = process.env.XRB_TEST_RUN && process.env.XRB_TEST_ROOT;
    this.stagingCleanup = { ledger: cleanupLedgerFile(testRun ? path.join(process.env.XRB_TEST_ROOT!, 'xrb-home') : originalXrbuildHome()), keep: process.env.XRB_KEEP_STAGING === '1' };
    this.debugTools = new DebugTools(repo, workspace);
    this.captureTargets = new InputCaptureTargets(this.rawHandPublications, () => [this.runner.captureState(),this.handSessions?.captureState()].filter((t): t is NonNullable<typeof t> => !!t), () => performance.now(), this.deliveredAppInputs);
    this.runner.on('state',()=>this.captureTargets.changed());
    this.extensions = new PanelExtensions(repo, workspace, scope => ({ deliveredAppInputV1: this.deliveredAppInputs.capability(scope), inputCaptureTargetsV1: this.captureTargets.capability(scope), rawHandPublicationsV1: this.rawHandPublications.capability(scope), recordedInputV1: this.recordedInputs.capability(scope), inputActivityV1: this.recordedInputs.activities.capability(scope),
      ...(scope.owner.endsWith(':agents') ? { appAiStorageV1: async (id: string) => {
        try { return (await this.runSettings.appAiSettings(id)).storage; }
        catch (error) { if (error instanceof HttpError && error.status === 404) return undefined; throw error; }
      } } : {}) }));
    this.runner.rawPublications = this.rawHandPublications;
    this.runner.deliveredInputs = this.deliveredAppInputs;
    this.runner.recordedInputs = this.recordedInputs;
    this.desktopSetup = new DesktopSetup(repo, workspace);
    this.projects = projects;
    this.bootstrapPackageLock = bootstrapPackageLock;
    this.hub = hub;
    this.runSettings = new RunSettings({ core: repo, workspace, projects, hub, running: id => this.runner.busy && this.runner.projectId === id, machine: {
      owners: () => this.runRegistry(), hands: () => discoverHandProviders(this.repo, this.workspace, this.nativeProviders), displays: () => this.runDisplays(),
      monitors: () => this.monitors(), debug: () => this.debugTools.operationState() },
      agents: () => this.extensions.agents(), pluginServicesAvailability: () => this.pluginServicesAvailability() });
    this.appAi = new AppAi({ agents: () => this.extensions.agents(), settings: id => this.runSettings.appAiSettings(id, true) });
    this.activity = new ActivityLog(entry => hub.send('activity', entry));
    // Core and plugin code raise toasts on every open page through this one path.
    setPanelNotifier(toast => this.hub.send('toast', toast));
    this.handSessions = new HandSessions({ origin: () => new URL(this.panelUrl!).origin, meshRetirement: this.meshRetirement, rawPublications: this.rawHandPublications, recordedInputs: this.recordedInputs, captureChanged:()=>this.captureTargets.changed(),
      activity: (level, text) => { this.activity.append({ source: 'hands', level, text }); },
      prepare: async request => {
        const prepared = await prepareHandSession(this.repo, this.workspace, request, this.nativeProviders);
        this.sessionHandPresetId = prepared.presetId ?? 'default'; return prepared;
      },
      retireCorrection: runId => this.correctionArtifacts.retire(runId),
      correction: (prepared, runId) => this.correctionArtifacts.prepare(this.repo, this.workspace, prepared.correction, runId, handProviderKey(prepared.source), new URL(this.panelUrl!).origin),
      mesh: prepared => {
        const run = new HandMeshRun(() => [new URL(this.panelUrl!).origin], () => {}, { supervisor: path.join(path.dirname(prepared.workerExe), 'xrb-mesh-supervisor.exe'), beforeProcessor: () => this.meshRetirement.drain() });
        // Gateway opens independently of provider startup; the owner retains it even on failed cleanup.
        void run.start(null, {}, prepared.revision).then(async () => {
          const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
          const latest = (await this.handsPreset(this.sessionHandPresetId)).state;
          if (this.handSessions.meshRun === run && run.state().savedRevision === prepared.revision) {
            // A committed edit while old optional cleanup drained still belongs to this new consumer.
            this.applyMeshChoice(latest.revision === prepared.revision ? { raw: { postprocessing: prepared.postprocessing }, revision: prepared.revision } : latest, registry, run);
          }
        }).catch(() => { void this.meshRetirement.retire(run); });
        return run;
      },
      acquire: () => {
        this.refuseCaptureConflict();
        if (this.savingHands || this.preparingNativeRun || this.preparingPreview || this.changingPlugins || this.maintainingCache || this.restartPending || this.pluginConsumers || this.settingsWrites.size || this.jobs.active().length)
          throw new HttpError(409, 'Wait for app, settings or provider preparation before Hands Start');
        return () => {};
      } });
    this.remoteUpdates = new RemoteUpdates(repo, workspace, () => this.jobs.active().length > 0 || this.runner.busy || this.restartPending,
      status => hub.send('remote-update', status));
    this.jobs.beforeStart = () => this.remoteUpdates.pause();
    this.jobs.on('end', (job: Job) => {
      void this.remoteUpdates.checkWhenStarted(job.kind === 'update');
      // Rebuild, an app's Rebuild (a web build) and Update change which apps are out of date: the next status read is fresh.
      if (['host-rebuild', 'web-build', 'update'].includes(job.kind)) this.appStatus.stale = true;
      // Install, Sign in and Sign out change what a publisher can do: read it again, without a restart.
      if (job.kind === 'publisher-account' || job.kind === 'publisher-setup') void this.rediscoverPublishers();
      // Rebuild and Update finish by bringing existing embedded working copies up to the installed sources.
      if (job.state === 'done' && (job.kind === 'update' || job.kind === 'host-rebuild')) {
        const result = job.kind === 'update' ? job.result as UpdateResult | undefined : undefined;
        if (result?.restartRequired) this.queueUpdateActivation(job.id, result);
        else void this.refreshEmbeddedWorkingCopies(job.kind === 'update' ? 'after Update' : 'after Rebuild');
        // Every route of a Rebuild, explicit or by the keeper, owes the idle restart for newer panel server code.
        if (job.kind === 'host-rebuild' && !result?.restartRequired) void this.oweRestartWhenReady();
      } else if (job.kind !== 'project-refresh') this.retryDeferredWorkingCopyRefresh();
      this.startQueuedUpdate();
      this.scheduleBackgroundCheck();
    });
    this.packages = new PackageList(path.join(workspace, 'builds'));
    this.jobs.on('change', (j: Job) => {
      if (j.state === 'running') this.clearHeadsetWarm();
      const finished = j.state === 'done' || j.state === 'failed' || j.state === 'cancelled';
      if (finished && j.kind === 'update') {
        const tips: Partial<Record<'core' | 'workspace', RemoteTip>> = {};
        for (const repo of (j.result as UpdateResult | undefined)?.repositories ?? []) {
          if (repo.verifiedTip) for (const role of repo.roles) tips[role] = repo.verifiedTip;
        }
        // Job completion can immediately unlock Start. Publish the proven status before notifying the page.
        this.remoteUpdates.recordApplied(tips);
      }
      hub.send('job', jobSummary(j));
      if (finished && j.kind === 'publication') for (const entry of this.publicationStatuses.values()) { entry.checkedMs = 0; entry.generation++; }
      if (finished) hub.send('projects-changed', { projectId: j.projectId });
    });
    this.jobs.on('line', (j: Job, text: string) => hub.send('job-line', { id: j.id, instance: j.instance, text }));
    this.runner.on('state', (s) => {
      // A call still in flight belongs to the run that made it.
      if (s.phase === 'idle' || s.phase === 'stopping') this.retireHeadset?.();
      if (s.phase === 'idle') this.appAi.abort();
      if (s.phase === 'idle') { this.endRun(); void this.stopMesh().catch(() => { this.meshStatus = 'Skeleton fallback: mesh child cleanup failed'; }); }
      this.syncNativeHandObserver(s);
      if (s.phase === 'idle') { void this.remoteUpdates.checkWhenStarted(); this.startQueuedUpdate(); this.scheduleBackgroundCheck(); }
      // What a run reported it uses belongs to that run: once it ends, the Hands section shows the selected values again.
      if (s.phase === 'idle' && this.settingsInUse.size) {
        this.settingsInUse.clear();
        void resolvePluginCatalog(this.workspace, this.repo, true).then(catalog => hub.send('hands-in-use', { handsInUse: this.handsInUse(catalog) })).catch(() => {});
      }
      hub.send('run', s);
      if (this.pendingUpdateActivation) this.hub.send('update-activation', this.updateActivation());
      hub.send('projects-changed', { projectId: s.projectId });
    });
    this.runner.on('status', (s) => {
      if (this.activeHandSource && s?.handState) this.handRuntimeStates.set(handProviderKey(this.activeHandSource), s.handState);
      hub.send('status', { ...s, runEpoch: this.runner.state().capture?.epoch });
    });
    this.runner.on('log', (text) => {
      hub.send('run-log', text);
      // A plugin's hand status line ("[hands] <provider>: <text>") can say what a setting actually uses, e.g. the library version.
      const status = handStatusText(String(text));
      if (status) void this.noteSettingsInUse(status);
    });
  }

  /**
   * Per enabled plugin setting that declares `inUse`: while a run reports it, what it actually uses (`running`);
   * otherwise the selected value, so the Hands section shows the version before anything runs.
   */
  private handsInUse(catalog: PluginCatalog): Array<{ text: string; running: boolean }> {
    const prefs = catalog.prefs;
    return catalog.selected.filter(plugin => pluginEnabled(plugin, prefs)).flatMap(plugin => {
      const fields = plugin.meta?.settings ?? [], values = effectiveSettings(fields, pluginPreferenceValues(plugin, prefs));
      return fields.filter(field => field.inUse && values[field.key] !== undefined && values[field.key] !== '').map(field => {
        const reported = this.settingsInUse.get(`${plugin.key}\u0000${field.key}`);
        return reported ? { text: reported, running: true } : { text: field.inUse!.text.replace('{1}', selectedInUseValue(field, values[field.key])), running: false };
      });
    });
  }

  private async noteSettingsInUse(status: string) {
    try {
      const catalog = await resolvePluginCatalog(this.workspace, this.repo, true);
      for (const plugin of catalog.selected) for (const field of plugin.meta?.settings ?? []) {
        const text = settingInUseText(field, status), key = `${plugin.key}\u0000${field.key}`;
        if (!text || this.settingsInUse.get(key) === text) continue;
        this.settingsInUse.set(key, text);
        this.hub.send('hands-in-use', { handsInUse: this.handsInUse(catalog) });
      }
    } catch { /* The label is advisory: a catalog that cannot be read leaves it unchanged. */ }
  }

  private handsDelivery(presetId = 'default') {
    const targets = [(this.activeHandPresetId === presetId || this.currentRunHands()?.id === presetId) && this.runner.busy && this.liveHands ? { target: 'App', delivery: this.liveHands.delivery, state: this.liveHands.deliveryState } : null,
      this.sessionHandPresetId === presetId && this.handSessions.live ? { target: 'Hands', delivery: this.handSessions.live.delivery, state: this.handSessions.live.deliveryState } : null].filter((v): v is NonNullable<typeof v> => !!v);
    const deliveryState = targets.some(t => t.state === 'failed') ? 'failed' : targets.some(t => t.state === 'pending') ? 'pending' : targets.length ? 'applied' : 'saved';
    return { delivery: targets.length > 1 ? targets.map(t => `${t.target}: ${t.delivery}`).join('; ') : targets[0]?.delivery ?? 'Saved for next launch', deliveryState, targets };
  }

  private correctionDelivery(id: string) {
    const live = this.sessionHandPresetId === id && this.handSessions.live ? this.handSessions.live : isRunHandsId(id) ? this.requireRunHands(id).live : this.activeHandPresetId === id && this.runner.busy ? this.liveHands : null;
    if (!live) return null;
    const e = live.envelope;
    // The layers the run was told to apply, in run order, each by its key; every layer's card reads its own entry.
    return { runId: e.runId, savedRevision: e.revision, layers: e.correction?.layers.map(l => l.key) ?? [],
      outcome: live.correctionState?.status ?? null, requestedGeneration: e.sequence + 1, appliedGeneration: live.deliveryState === 'applied' ? e.sequence + 1 : 0,
      phase: live.deliveryState === 'failed' ? 'Failed' : live.deliveryState === 'pending' ? 'Preparing' : 'Ready', reason: live.deliveryState === 'failed' ? live.delivery : '' };
  }
  private async deliverCorrection(presetId: string, state: import('./hands-state.ts').HandsState): Promise<void> {
    const targets = [this.sessionHandPresetId === presetId ? this.handSessions.live : null, isRunHandsId(presetId) ? this.requireRunHands(presetId).live : this.activeHandPresetId === presetId && this.runner.busy ? this.liveHands : null];
    for (const live of targets) if (live) {
      const source = live === this.liveHands ? this.activeHandSource : this.handSessions.status().source;
      const descriptor = await this.correctionArtifacts.prepare(this.repo, this.workspace, state.raw.correction, live.envelope.runId, source ? handProviderKey(source) : 'native', new URL(this.panelUrl!).origin);
      if (live !== this.liveHands && live !== this.handSessions.live) continue;
      live.update(state.profile, state.revision, descriptor);
      if (isRunHandsId(presetId)) this.meshRun?.bindRevision(state.revision);
      if (live === this.liveHands && this.nativeHandPolicy !== null) {
        try { const url = this.runner.state().channelUrl; if (!url) throw new Error('Saved; running app is unavailable'); live.acknowledge(await sendHandProfile(url, live.envelope, this.nativeHandSocket)); }
        catch (e) { live.fail((e as Error).message); }
      }
    }
  }

  private meshRunForPreset(id: string): HandMeshRun | null {
    if (isRunHandsId(id)) { this.requireRunHands(id); return this.meshRun; }
    return this.handSessions.busy && this.sessionHandPresetId === id ? this.handSessions.meshRun : this.runner.busy && this.activeHandPresetId === id ? this.meshRun : null;
  }
  private setLiveHands(live: LiveHands | null, postprocessing?: unknown, context?: HandsRunContext, correction?: unknown): void {
    if (this.liveHands === live) return;
    if (this.liveHands) this.correctionArtifacts.retire(this.liveHands.envelope.runId);
    this.liveHands?.close(); this.nativeHandObserver?.close(); this.nativeHandObserver = null; this.liveHands = live;
    this.runHands = live ? new HandsRunOverrides(live, this.activeHandSource, postprocessing, context ?? { projectId: '', projectName: 'Running app', presetId: this.activeHandPresetId, presetName: 'Default' }, correction) : null;
  }
  private controllerAssets: { route: string; folder: string } | null = null;
  private controllerAssetsPreparing: Promise<string> | null = null;
  private controllerAssetsCleanup: Promise<void> = Promise.resolve();
  /** What a run was admitted with and every temporary change made in it go with the run. */
  private endRun(): void { const assets = this.controllerAssets; this.controllerAssets = null; if (assets) this.controllerAssetsCleanup = fs.rm(assets.folder, { recursive: true, force: true, maxRetries: 3 }).catch(error => { log(`Controller asset cleanup failed: ${error.message}`); }); this.headsetShot = null; this.nativeHandPolicy = null; this.setLiveHands(null); this.previewProjection = null; this.activeRun = null; this.runtime = null; }
  private async deliverRunHands(live: LiveHands): Promise<void> {
    if (this.nativeHandPolicy === null) return; // Browser consumer polls its existing run-bound channel.
    const expected = live.envelope;
    try {
      const channel = this.runner.state().channelUrl;
      if (!channel) throw new Error('Running host channel is unavailable. Retry or relaunch.');
      live.acknowledge(await sendHandProfile(channel, expected, this.nativeHandSocket));
    } catch (error) { if (live.envelope === expected) live.fail((error as Error).message); }
  }

  private syncNativeHandObserver(state: Pick<RunState, 'phase' | 'channelUrl'>): void {
    const live = this.liveHands;
    const url = live && this.nativeHandPolicy !== null && (state.phase === 'starting' || state.phase === 'running') ? state.channelUrl : null;
    if (this.nativeHandObserver && (this.nativeHandObserver.live !== live || this.nativeHandObserver.url !== url)) {
      this.nativeHandObserver.close(); this.nativeHandObserver = null;
    }
    if (live && url && !this.nativeHandObserver) this.nativeHandObserver = { live, url, close: observeHandProfile(url, live, this.nativeHandSocket) };
  }

  /** Explicit Rebuild and automatic action preparation share this recipe. Discovery never installs. */
  rebuildDeps = { setupServices: setupEmbeddedServices, rebuildNative: rebuildHostInWorker,
    staleContributions: (core: string, workspace: string, signal?: AbortSignal) => staleContributions(core, workspace, signal),
    installWorkspace: (ctx: Pick<JobContext, 'run' | 'line' | 'jobId'>) => this.ensurePackageRoot(this.workspace, ctx) };

  /** The workspace's installed packages no longer match its lockfile or package manifests, so plugin packagers may not load. */
  private async workspacePackagesStale(): Promise<boolean> {
    if (!await fs.access(path.join(this.workspace, 'package.json')).then(() => true, () => false)) return false;
    try { return !await packageGraphReady(this.workspace); } catch { return true; }
  }
  private preparingRebuild = false;
  private exclusivePreparationJob: number | undefined;
  /** Why an existing embedded working copy is still behind its installed source, by stable project key. */
  private workingCopyRefresh = new Map<string, string>();
  /** A busy project skipped a refresh; retry once apps and jobs are idle. */
  private workingCopyRefreshDeferred = false;

  /** Whether the action must prepare entries in its own job first; it refuses with the reason of one it cannot prepare. */
  private async preparationNeeded(request: PanelPreparationRequest, readiness?: Promise<ServiceReadiness>): Promise<boolean> {
    const preparations = readiness ? this.preparationsFor(readiness) : this.preparations;
    const pending = await preparations.pending(request);
    const refused = preparations.refusal(pending, request);
    if (refused) throw new HttpError(409, refused.reason, { needsRebuild: true, preparation: refused.entry.id });
    return pending.length > 0;
  }

  private async actionProjectLock<T>(p: Project, ctx: JobContext | undefined, work: () => Promise<T>): Promise<T> {
    return ctx ? withEmbeddedProjectLock(this.repo, this.projects, p, work, release => this.holdProjectRun(release)) : work();
  }

  private async nativeRebuildNeeded(): Promise<boolean> {
    if (!await fs.access(path.join(this.repo, 'native/host/CMakeLists.txt')).then(() => true, () => false)) return false;
    const fresh = await resolvedHostFreshness(this.repo, this.workspace);
    return !fresh.exists || fresh.outdated;
  }

  /**
   * Everything the panel prepares, in order: workspace packages, application components (services), the native host
   * and selected plugins, then the runtimes and declared plugin dependencies a package needs. Rebuild, the Rebuild needed notice and the checks before
   * Run, browser actions and Build use only this list. Steps go through `rebuildDeps`, the test seam. Built per read,
   * so its entries see the panel that asks (its core, workspace and seams), never one captured at construction.
   */
  get preparations(): PreparationList<JobContext, DeliveryNeeds> { return this.preparationsFor(); }

  private preparationsFor(readiness?: Promise<ServiceReadiness>): PreparationList<JobContext, DeliveryNeeds> {
    return new PreparationList<JobContext, DeliveryNeeds>([
      {
        id: 'workspace-packages', label: 'workspace packages', exclusive: true,
        check: async request => ['notice', 'startup', 'rebuild', 'package'].includes(request.action) && await this.workspacePackagesStale()
          ? { ready: false, reason: 'The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.' } : READY,
        // Rebuild or an explicit isolated startup installs them; startup exits before the serving child loads modules.
        preparedBy: request => request.action === 'rebuild' || request.action === 'startup',
        prepare: async (_request, ctx) => {
          ctx.line('Rebuild: install workspace packages…');
          await this.rebuildDeps.installWorkspace(ctx);
          throwIfJobCancelled(ctx);
          ctx.line('Workspace packages changed: the panel restarts after the rebuild to load plugins that use them.');
          return { restart: true };
        },
      },
      {
        id: 'services', label: 'application components', exclusive: true, current: 'Application components are current: skipped.',
        check: async request => {
          // Unsafe state is diagnosed in a logged job, never silently repaired.
          const services = await (readiness ?? embeddedServiceReadiness(this.repo, this.workspace)).catch((error: Error) => error);
          if (services instanceof Error) return { ready: false, reason: `Application components need Rebuild: ${services.message}` };
          if (services.needsBuild) return { ready: false, reason: 'Application components changed; Rebuild prepares them.' };
          if ((request.action === 'rebuild' || request.action === 'startup') && !services.installed && await this.embeddedServicesDeclared()) return { ready: false, reason: 'Application components are not installed yet.' };
          if (request.force && await this.embeddedServicesDeclared()) return { ready: false, reason: 'Rebuild prepares application components again.' };
          // Plugin code left pending also locks Publish and Build until a rebuild; actions refuse it themselves. A deferred
          // reload loads by itself once running work ends, so the notice does not ask for Rebuild; a Rebuild still loads it.
          const pendingCounts = request.action === 'notice' ? !this.servicesWaiting() : ['startup', 'rebuild'].includes(request.action);
          if (pendingCounts && this.servicesPending) return { ready: false, reason: 'Plugin code changed since the panel started.' };
          return READY;
        },
        preparedBy: request => request.action !== 'notice',
        prepare: async (request, ctx) => {
          const services = await embeddedServiceReadiness(this.repo, this.workspace);
          const build = services.needsBuild || (!!request.force || (request.action === 'rebuild' || request.action === 'startup') && !services.installed) && await this.embeddedServicesDeclared();
          // Rebuild (also when nothing else was stale) and startup restart the panel to load changed plugin code.
          const freshProcessAfter = request.action === 'rebuild' || request.action === 'startup';
          ctx.line('Rebuild: prepare application components…');
          this.markWarmActivity('plugin-change'); this.changingPlugins = true;
          try {
            if (build) await this.rebuildDeps.setupServices(this.repo, this.workspace, ctx, request.recovery ? { recovery: request.recovery } : undefined);
            throwIfJobCancelled(ctx);
            // A new generation's services replace the old ones in place (refreshPluginServices). Code that cannot be
            // swapped is loaded only by a restart: Rebuild goes on and restarts after (below); other jobs refuse.
            this.pluginsSwapped = [];
            await timed(text => ctx.line(text), 'plugin services reload', () => this.refreshPluginServices()).catch((error: unknown) => { if (!(freshProcessAfter && this.servicesPending && this.servicesNeedRestart)) throw error; });
            this.hub.send('plugins-changed', {}); this.hub.send('projects-changed', {});
          } finally { this.changingPlugins = false; }
          if (this.reloadFallback) ctx.line(`Plugin services were not swapped in place: ${this.reloadFallback}.`);
          ctx.line('Application components are ready.');
          if (!this.servicesPending && this.pluginsSwapped.length) {
            if (freshProcessAfter && pluginReloadMode() === 'restart') {
              ctx.line('XRB_PLUGIN_RELOAD=restart: the panel restarts after the rebuild to load the changed plugin code.');
              return { restart: true };
            }
            ctx.line(`Plugin services reloaded in place: ${this.pluginsSwapped.join(', ')}.`);
            this.lastPluginReload = { ctx, names: this.pluginsSwapped };
          }
          if (!this.servicesPending) return {};
          // Rebuild does what it can and then restarts by itself to load changed plugin code, instead of failing with Restart.
          if (!(freshProcessAfter && this.servicesNeedRestart)) throw this.servicesRefusal();
          ctx.line('Plugin code changed since the panel started: the panel restarts after the rebuild to load it.');
          return { restart: true };
        },
      },
      {
        id: 'native', label: 'host and plugins', exclusive: true, current: 'Host and plugins are current: skipped.',
        // Rebuild also brings the plugins' native-rebuild contributions (the camera bridge) up to date: their own
        // recovery points at Rebuild. Only Rebuild asks them; Run and Build keep the host and plugin check alone.
        check: async (request, signal) => {
          if (!request.native || request.action === 'notice') return READY;
          if (request.force) return { ready: false, reason: 'Rebuild compiles the host and selected plugins.' };
          if (await this.nativeRebuildNeeded()) return { ready: false, reason: 'The host or a selected plugin is missing or outdated; Rebuild compiles them.' };
          if (request.action !== 'rebuild') return READY;
          const stale = await this.rebuildDeps.staleContributions(this.repo, this.workspace, signal);
          return stale.length ? { ready: false, reason: `Not current: ${stale.join('; ')}` } : READY;
        },
        preparedBy: request => request.action !== 'notice',
        prepare: async (request, ctx) => {
          // A current host and plugins are not compiled again when only a contribution is stale.
          const contributionsOnly = request.action === 'rebuild' && !request.force && !await this.nativeRebuildNeeded();
          if (contributionsOnly) ctx.line('Host and plugins are current: skipped.');
          ctx.line(contributionsOnly ? 'Rebuild: prepare plugin contributions…' : 'Rebuild: compile the host and selected plugins…');
          const tools = await timed(text => ctx.line(text), 'toolchain', () => this.desktopSetup.deps.tools());
          throwIfJobCancelled(ctx);
          if (!tools.cmake) throw new HttpError(409, 'Desktop prerequisites are missing; open Rebuild to complete Desktop setup.', { needsRebuild: true });
          await this.rebuildDeps.rebuildNative(this.repo, this.workspace, ctx, { cmake: tools.cmake, generator: tools.generator, ...(contributionsOnly ? { contributionsOnly } : {}) });
        },
      },
      {
        // A runtime the package needs that was never prepared on this machine is prepared now, by its plugin. Only a
        // Build knows which runtimes its package needs; one without a plugin preparation stays blocked in resolution.
        id: 'delivery-runtimes', label: 'prepared runtimes',
        check: async (request, signal) => {
          if (!request.delivery) return READY;
          const missing = await pendingDeliveryRuntimes(request.delivery.owners, request.delivery.use, { core: this.repo, workspace: this.workspace, signal });
          return missing.length ? { ready: false, reason: `Not prepared on this machine: ${missing.join(', ')}.` } : READY;
        },
        preparedBy: request => request.action === 'package',
        prepare: async (request, ctx) => prepareDeliveryRuntimes(request.delivery!.owners, request.delivery!.use, { core: this.repo, workspace: this.workspace, log: ctx.line, signal: ctx.signal }),
      },
      {
        // A declared dependency a used plugin's payload projects must match its pins. The declaring plugin prepares a
        // missing one in the Build job; without its preparation the step names the dependency and stops the Build.
        id: 'plugin-dependencies', label: 'plugin dependencies',
        check: async (request, signal) => {
          if (!request.delivery) return READY;
          for (const used of await usedPluginDependencies(dependencyOwners(request.delivery), request.delivery.use, signal)) {
            const check = await checkUsedDependency(used, signal);
            if (!check.ready) return { ready: false, reason: `${used.owner.key}: dependency ${used.dependency.id} is not prepared (${check.reason}).` };
          }
          return READY;
        },
        preparedBy: request => request.action === 'package',
        prepare: async (request, ctx) => prepareDeliveryDependencies(dependencyOwners(request.delivery!), request.delivery!.use, { core: this.repo, workspace: this.workspace, log: ctx.line, signal: ctx.signal }),
      },
    ]);
  }

  private embeddedServicesDeclared(): Promise<boolean> {
    return fs.access(path.join(this.repo, 'embedded/package.json')).then(() => true, () => false);
  }

  /** Prepares the entries a job needs from the list, in order; true when one only takes effect after a panel restart. */
  private async prepareFor(ctx: JobContext, request: PanelPreparationRequest, only?: readonly string[], steps?: StepDuration[]): Promise<boolean> {
    throwIfJobCancelled(ctx);
    // The job's signal reaches the checks too: Cancel during a long check (hashing pinned files) ends the job promptly.
    const preparations = this.preparations, check = () => preparations.pending(request, only, ctx.signal);
    const pending = (await (steps ? timed(text => ctx.line(text), 'checks', check, steps) : check())).filter(item => item.entry.preparedBy(request));
    // A Rebuild names each step it skips because its inputs are current (Rebuild all skips none of them).
    if (request.action === 'rebuild') for (const line of preparations.skipped(pending, only)) ctx.line(line);
    if (!pending.length) return false;
    const exclusive = pending.some(item => item.entry.exclusive);
    if (exclusive && (this.handSessions.busy || this.preparingRebuild || this.pluginConsumers || this.runner.busy || this.preparingNativeRun || this.preparingPreview || this.settingsWrites.size || this.jobs.active().length > 1))
      throw new Error('Stop apps and other jobs, then retry Rebuild.');
    if (exclusive) {
      this.refuseRestartFileWrite();
      this.preparingRebuild = true;
      this.exclusivePreparationJob = ctx.jobId;
    }
    try {
      return await this.preparations.prepare(pending, request, ctx, () => throwIfJobCancelled(ctx), { line: text => ctx.line(text), steps });
    } catch (error) {
      // Keep the recovery instruction with the failed job, not just an HTTP refusal.
      if (error instanceof HttpError && typeof error.details === 'object' && error.details !== null)
        throw new JobFailure(error.message, error.details, error.message);
      throw error;
    } finally { if (exclusive) { this.preparingRebuild = false; this.exclusivePreparationJob = undefined; } }
  }

  private async withPluginServices<T>(work: () => Promise<T>): Promise<T> {
    await this.synchronizePluginServices(true);
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before using plugin services');
    if (this.savingHands || this.restartPending || this.changingPlugins || this.preparingRebuild || this.maintainingCache || this.servicesPending) throw this.servicesRefusal('Plugin services are changing; retry after the update');
    const activity = {}; this.pluginConsumerIds.add(activity); this.pluginConsumers++;
    try { return await work(); } finally { this.pluginConsumerIds.delete(activity); this.pluginConsumers--; }
  }

  /** A plugin-services refusal; when only a restart helps it carries the same reason the UI turns into a Restart action. */
  private servicesRefusal(fallback = 'Plugin services are unavailable'): HttpError {
    if (this.servicesWaiting()) return new HttpError(503, PLUGINS_WAITING_MESSAGE, { code: 'plugin-discovery-pending' });
    return this.servicesPending && this.servicesNeedRestart
      ? new HttpError(409, launchBlocker({ servicesPending: true, servicesNeedRestart: true })!.message, { reason: 'restart-required', restart: true })
      : new HttpError(409, this.servicesProblem ?? this.servicesOutdated ?? fallback, { needsRebuild: true });
  }

  /** The same background-work admission for manual quit/restart and automatic idle restart. */
  private maintenanceActivity(): string[] {
    return [this.runner.busy ? `${this.runner.projectId} is running` : '',
      ...this.jobs.active().map(j => `${j.title} is ${j.state}`),
      this.extensions.busy ? 'Panel extension work is running' : '',
      this.preparingNativeRun || this.preparingPreview || this.pluginConsumers || this.settingsWrites.size || this.changingPlugins || this.maintainingCache || this.workspaceInstalls.size || this.restartFileWrites.size || this.restartActivities().length || this.captureOwner ? 'Panel work is preparing or changing' : '',
    ].filter(Boolean);
  }

  private updateStartup: Promise<LoadedUpdateRevisions> | null = null;

  rememberUpdateStartup(): Promise<LoadedUpdateRevisions> {
    return this.updateStartup ??= loadedUpdateRevisions(this.repo, this.workspace, this.updateDeps.git);
  }

  private async updateActivationOrigin() {
    return this.panelUrl ? { instanceId: this.instanceId, endpoint: new URL(this.panelUrl).origin, loaded: await this.rememberUpdateStartup() } : undefined;
  }

  async resumeActivatedWorkspace(): Promise<void> {
    const replacement = await this.updateActivationOrigin();
    if (!replacement) return;
    const work = await pendingUpdateWorkspace(this.repo, this.workspace, replacement, this.updateDeps);
    if (work) this.startJob('update', null, 'Finish workspace plugins after Update', work);
  }

  /** Only this panel instance can activate its completed Update; a page is just an observer. */
  updateActivation() {
    const pending = this.pendingUpdateActivation;
    if (!pending) return null;
    return { instanceId: this.instanceId, jobId: pending.jobId, message: pending.message, restarting: this.restartPending, restartPreparing: this.restartPreparing, restartFailure: this.warmRestartFailure, restartFailureCode: this.warmRestartFailureCode,
      appRun: this.runner.busy ? this.runner.state().startedMs : null };
  }

  private queueUpdateActivation(jobId: number, result: UpdateResult): void {
    if (this.restartPending) return;
    const changed = result.repositories.flatMap(repo => repo.updateFrom && repo.to && repo.updateFrom !== repo.to
      ? [`${repo.role === 'core' ? 'core' : 'workspace'} ${repo.updateFrom.slice(0, 7)} → ${repo.to.slice(0, 7)}`] : []);
    this.pendingUpdateActivation = { jobId, message: changed.length ? `Updated ${changed.join(' and ')}.` : 'Update installed.', notBefore: Date.now() + 900 };
    this.hub.send('update-activation', this.updateActivation());
    if (this.updateActivationTimer) return;
    const check = () => {
      this.updateActivationTimer = null;
      if (this.restartPending || this.restartPreparing || !this.pendingUpdateActivation) return;
      if (Date.now() >= this.pendingUpdateActivation.notBefore && !this.maintenanceActivity().length) this.beginRestart();
      else this.updateActivationTimer = setTimeout(check, 250).unref();
    };
    this.updateActivationTimer = setTimeout(check, 250).unref();
  }

  private beginRestart(retry = false, confirmed = false, confirmedRun: number | null = null): void {
    this.clearHeadsetWarm();
    if (this.restartPreparing && !retry) {
      if (confirmed) this.warmRestartAccepted = new Set(this.warmTransferActivity());
      else if (confirmedRun !== null) this.warmRestartAccepted.add(`run:${confirmedRun}`);
      return;
    }
    if (this.restartPending && !retry) return;
    if (this.warmRestartEnabled) {
      this.restartPreparing = true;
      this.warmRestartFailure = this.warmRestartFailureCode = null;
      this.warmRestartAccepted = confirmed ? new Set(this.warmTransferActivity()) : new Set(confirmedRun === null ? [] : [`run:${confirmedRun}`]);
    } else this.restartPending = true;
    this.restartRequestedMs = Date.now();
    this.hub.send('update-activation', this.updateActivation());
    log('[panel] restart requested');
    if (this.warmRestartEnabled) void this.prepareWarmRestart(confirmed);
    else setTimeout(() => this.onRestart(), 50);
  }

  private async prepareWarmRestart(confirmed: boolean): Promise<void> {
    // Freeze admission before cancelling anything. A rename already submitted to the OS is a committed step;
    // the replacement must not read its inputs until that step and the writer's cleanup have settled.
    const writers = [...this.restartFileWrites];
    const jobs = this.jobs.active();
    const installs = [...this.workspaceInstalls], installJobs = new Set(installs.map(install => install.jobId));
    // pnpm and plugin callbacks write in place. Wait for the install phase, not for the build that uses it afterward.
    const setups = jobs.filter(job => job.state === 'running' && PLUGIN_SETUP_JOBS.has(job.kind));
    const stopping = jobs.filter(job => !installJobs.has(job.id) && !setups.includes(job)
      && (RUNTIME_FILE_JOBS.has(job.kind) || job.id === this.exclusivePreparationJob));
    try {
      if (confirmed) {
        for (const [controller] of writers) controller.abort(new HttpError(409, 'Save stopped for the panel restart'));
        for (const job of stopping.sort((a, b) => Number(b.state === 'queued') - Number(a.state === 'queued'))) {
          if ((job.state === 'queued' || job.state === 'running') && !cancelBlockedReason(job)) this.jobs.cancel(job.id);
        }
      }
      await Promise.all([
        within(Promise.all([...writers.map(([, done]) => done), ...stopping.map(job => this.jobs.wait(job))]), this.discoveryTimeoutMs, 'stopping runtime file work'),
        within(Promise.all([...installs.map(install => install.done), ...setups.map(async job => {
          const result = await this.jobs.wait(job);
          if (result.state !== 'done') throw new Error(result.error ?? `${result.title} did not finish`);
        })]), RESTART_SETUP_TIMEOUT_MS, 'waiting for package or plugin setup'),
      ]);
      if (!this.disposing && !this.quitPending) this.onRestart();
    } catch (error) { this.failWarmPreparation((error as Error).message); }
  }

  private warmTransferActivity(): (string | object)[] {
    return [
      ...(this.runner.busy ? [`run:${this.runner.state().startedMs}`] : []),
      ...this.jobs.active().map(job => `job:${job.id}`),
      ...this.extensions.activities(),
      ...(this.preparingNativeRun ? [this.warmActivityIds.get('native-prepare')!] : []),
      ...(this.preparingPreview ? [this.warmActivityIds.get('preview-prepare')!] : []),
      ...this.pluginConsumerIds,
      ...[...this.settingsWrites.values()].flatMap(writes => [...writes]),
      ...(this.changingPlugins ? [this.warmActivityIds.get('plugin-change')!] : []),
      ...(this.maintainingCache ? [this.warmActivityIds.get('cache')!] : []),
      ...this.restartActivities(),
      ...(this.captureOwner ? [this.captureOwner] : []),
      ...(this.pluginDiscoveryRunning() && this.servicesSync ? [this.servicesSync.work] : []),
    ];
  }

  canWarmTransfer(): boolean {
    if (!this.restartPreparing || this.restartPending) return false;
    return this.warmTransferActivity().every(activity => this.warmRestartAccepted.has(activity));
  }

  tryWarmTransfer(): boolean {
    if (!this.canWarmTransfer()) return false;
    this.restartPending = true;
    this.restartPreparing = false;
    log('[panel] Warm transfer started');
    this.hub.send('restart-transfer', { instanceId: this.instanceId });
    this.hub.send('update-activation', this.updateActivation());
    return true;
  }

  failWarmPreparation(message: string, code?: 'rebuild-required'): void {
    this.restartPreparing = false;
    this.warmRestartFailure = message;
    this.warmRestartFailureCode = code === 'rebuild-required' ? code : null;
    this.hub.send('update-activation', this.updateActivation());
    if (code === 'rebuild-required') void this.recoveryEligible().then(answer => { if (answer !== 'no') { this.recoveryOwed = true; void this.rebuildThenRestart(); } else void this.resumeReadyHandoff(); });
  }

  /** A replacement panel found no usable component copy: the existing rebuild of the components runs here, then the restart is tried again. */
  private recoveryOwed = false;
  /** One check for cold and warm recovery: only a receipt of the product's own, without a live lock, is rebuilt by itself. */
  private async recoveryEligible(): Promise<'yes' | 'no' | 'wait'> {
    const state = await embeddedServiceReadiness(this.repo, this.workspace).catch(() => null);
    // Another producer's live lock only postpones the answer: when it ends, the copy and receipt are read again.
    return state?.needsBuild && state.held ? 'wait' : state?.needsBuild && state.recoverable ? 'yes' : 'no';
  }
  private recovering = false;
  /** A copy another producer finished before this replacement looked: the waiting handoff continues through the same idle admission. */
  private async resumeReadyHandoff(): Promise<void> {
    if (this.disposing) return;
    // Readiness is read at admission, where a live producer lock keeps the handoff waiting.
    this.restartOwed = true; this.restartIgnoresActivation = true; this.restartNeedsReadyCopy = true;
    await this.startOwedRestart();
  }
  private async rebuildThenRestart(): Promise<void> {
    if (this.recovering) return;
    const answer = await this.recoveryEligible();
    if (answer === 'wait') { this.scheduleOwedRetry(); return; }
    if (answer === 'no') {
      this.recoveryOwed = false;
      await this.resumeReadyHandoff();
      return;
    }
    this.recovering = true;
    const outcome = await this.rebuildInBackground({ label: 'application components', key: 'services', areas: ['core', 'workspace'] }, { ignoreActivation: true, recovery: true }).catch(() => null).finally(() => { this.recovering = false; });
    // A refusal (real activity is running) keeps the recovery owed until the panel is idle; a waiting Update handoff does not count as activity here.
    if (outcome?.state === 'refused' || outcome === null) { this.scheduleOwedRetry(); return; }
    this.recoveryOwed = false;
    if (outcome.state === 'done' && !this.disposing) { this.restartOwed = true; this.restartIgnoresActivation = true; this.restartNeedsReadyCopy = true; await this.startOwedRestart(); }
  }

  private async withPluginMutation<T>(work: (check: () => void) => Promise<T>): Promise<T> {
    this.refuseRestartFileWrite();
    this.refuseCaptureConflict();
    if (this.extensions.busy) throw new HttpError(409, 'Finish the active panel extension operation before changing plugins');
    if (this.handSessions.busy || this.savingHands || this.restartPending || this.changingPlugins || this.pluginConsumers || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.jobs.active().length || this.settingsWrites.size)
      throw new HttpError(409, 'Stop running apps and jobs and wait for launch/settings preparation before changing plugins');
    this.markWarmActivity('plugin-change'); this.changingPlugins = true;
    try { return await this.withRestartFileWrite(work); } finally { this.changingPlugins = false; }
  }

  /** The built copy whose plugins are listed while components are out of date; null when the live sources are what is listed. */
  private servicesRuntime: string | null = null;
  /** The plugin catalog as the Plugins page and Settings show it: bundled plugins as the listed copy knows them, preferences live. */
  /** What a response shows, taken in one synchronous step before it awaits anything: a swap committing meanwhile cannot mix two generations in it. */
  private presentedView() {
    return { packagers: this.shownPackagers, publishers: this.shownPublishers, runtime: this.swapView ? this.swapView.runtime : this.servicesRuntime,
      status: this.pluginServiceStatus(), absent: this.pluginServicesAbsent(), extensions: this.swapView?.extensions ?? this.extensions.statusSnapshot() };
  }
  private async listedCatalog(includeDisabled = true, resolved?: PluginCatalog, view?: { runtime: string | null }): Promise<PluginCatalog> {
    const live = resolved ?? await resolvePluginCatalog(this.workspace, this.repo, includeDisabled);
    const runtime = view ? view.runtime : this.swapView ? this.swapView.runtime : this.servicesRuntime;
    return runtime ? catalogFromGeneration(live, runtime, this.repo, this.workspace, includeDisabled) : live;
  }

  private async catalogFingerprint(catalog: PluginCatalog): Promise<string> {
    const plugins = await Promise.all(catalog.plugins.map(async plugin => {
      const declarations = await Promise.all((await pluginPackageDirs(plugin)).map(async dir => {
        const relative = path.relative(plugin.sourceRoot, path.join(dir, 'package.json')).split(path.sep).join('/');
        const file = await containedPath(plugin.sourceRoot, relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
        // A bundled declaration the sources cannot supply is answered by the verified copy: it must not stop the listing.
        return [relative, file ? await metadataText(file).catch(error => { if (plugin.origin === 'bundled') return 'unreadable'; throw error; }) : null];
      }));
      return [plugin.key, plugin.sourceRoot, plugin.meta, declarations];
    }));
    return createHash('sha256').update(JSON.stringify({ plugins, selected: catalog.selected.map(plugin => plugin.key), problems: catalog.problems })).digest('hex');
  }

  private async pluginSourceRevision(catalog: PluginCatalog): Promise<string> {
    return createHash('sha256').update(`${await pluginPrefsRevision(this.workspace)}\0${await this.catalogFingerprint(catalog)}`).digest('hex');
  }

  /** Changed plugin files that the panel loads by itself once running work ends: a deferred reload, not a problem. */
  /** Whether a discovered snapshot, loaded or not, leaves the components out of date; Build and Publish wait for a rebuild then. */
  private noteOutdated(snapshot: DiscoverySnapshot): void {
    this.servicesOutdated = snapshot.outdated ? OUTDATED_COMPONENTS : null; this.servicesRuntime = snapshot.runtime ?? null;
    if (snapshot.outdated) this.servicesPending = true;
  }
  private servicesWaiting(): boolean { return this.servicesPending && !this.servicesProblem && !this.servicesOutdated; }

  /** True while the packager and publisher lists are empty for a reload, or for a problem only a rebuild or restart clears. */
  pluginServicesAbsent(): boolean { return this.reloadingServices && !this.swapView || this.servicesProblem !== null && !this.packagerState.found.length && !this.publisherState.found.length; }
  private reloadingServices = false;

  pluginServicesAvailability(): PluginServicesAvailability {
    return this.pluginServicesAbsent() ? { servicesAbsent: true, servicesRecovery: this.pluginServiceStatus().recovery } : {};
  }

  /** `recovery` names the action that clears a real `problem`; the page must not guess it from the message. */
  pluginServiceStatus() {
    return {
      pending: this.servicesPending || this.changingPlugins || this.maintainingCache,
      waiting: this.servicesWaiting(),
      problem: this.servicesProblem,
      recovery: this.servicesProblem ? (this.servicesNeedRestart ? 'restart' as const : 'rebuild' as const) : null,
    };
  }

  private codeChanged(snapshot: DiscoverySnapshot): boolean {
    for (const [file, stamp] of snapshot.code) if (this.executedPluginCode.has(file) && this.executedPluginCode.get(file) !== stamp) return true;
    for (const file of this.executedPluginCode.keys()) if (snapshot.roots.some(root => file.startsWith(`${root}${path.sep}`)) && !snapshot.code.has(file)) return true;
    return false;
  }
  private rememberPluginCode(snapshot: DiscoverySnapshot): void {
    for (const [file, stamp] of snapshot.code) this.executedPluginCode.set(file, stamp);
  }
  private preparedInitialServices: DiscoverySnapshot | null = null;
  async prepareInitialServices(): Promise<DiscoverySnapshot> {
    this.preparedInitialServices = null;
    const snapshot = await this.discoverPluginServices(this.repo, this.workspace);
    if (snapshot.problemCode === 'rebuild-required') throw new ServiceRebuildRequired(snapshot.problem ?? 'Components need rebuilding.');
    if (snapshot.problem) throw new Error(snapshot.problem);
    this.preparedInitialServices = snapshot;
    return snapshot;
  }

  async loadInitialServices(): Promise<PluginCatalog | undefined> {
    const prepared = this.preparedInitialServices;
    this.preparedInitialServices = null;
    try {
      await this.refreshPluginServices(undefined, prepared ?? undefined);
      if (prepared) this.firstDiscoverySettled = true;
      return prepared?.catalog;
    } catch (error) {
      // Keep the control panel available for explicit setup/recovery; never activate the previous source.
      this.servicesPending = true; this.servicesProblem = (error as Error).message; this.startupFailed = true; this.listsUnloaded = true;
      this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
      // No usable copy and no keeper to notice it: the one rebuild that gives the panel its services starts by itself.
      const state = await embeddedServiceReadiness(this.repo, this.workspace).catch(() => null);
      if (state?.needsBuild && !state.usable && (state.recoverable || state.held)) { this.coldRecoveryOwed = true; this.scheduleOwedRetry(2_000); }
    }
  }
  /** Set when startup found no services to load; kept until a verified copy is actually loaded, whatever the scans in between report. */
  private startupFailed = false;
  private coldRecoveryOwed = false;
  private async recoverColdStart(): Promise<void> {
    if (!this.coldRecoveryOwed || this.recovering || this.recoveryOwed || this.disposing) return;
    const answer = await this.recoveryEligible();
    if (answer === 'wait') { this.scheduleOwedRetry(); return; }
    if (answer === 'no') { this.coldRecoveryOwed = false; return; }
    this.recovering = true;
    const outcome = await this.rebuildInBackground({ label: 'application components', key: 'services', areas: ['core', 'workspace'] }, { recovery: true }).catch(() => null).finally(() => { this.recovering = false; });
    if (outcome?.state === 'refused' || outcome === null) { this.scheduleOwedRetry(); return; }
    this.coldRecoveryOwed = false;
  }

  pluginDiscoveryRunning(): boolean { return this.servicesSync !== null || this.changingPlugins; }

  private firstDiscoverySettled = false;
  /**
   * True once a plugin discovery has settled since the panel began answering. Asking starts that discovery when none is
   * running: a restarted panel is polled before any page reads from it, so waiting for a page would never end.
   */
  pluginDiscoveryReady(): boolean {
    if (this.firstDiscoverySettled) return true;
    const scan = this.checkPluginServices(false);
    if (scan) { const settle = () => { this.firstDiscoverySettled = true; }; scan.work.then(settle, settle); return false; }
    if (this.changingPlugins) return false;
    // Nothing to scan: one finished moments ago, or capture owns the devices and discovery waits for it.
    return this.firstDiscoverySettled = true;
  }

  /**
   * While a job runs, a discovery check never replaces the loaded plugin services (checkPluginServices leaves that refresh
   * until the job ends), so a read waiting for the check would only hold one of the browser's six connections to the
   * panel. A page polling panel extensions fills all six while a slow check runs, and its own ping can then not reach the
   * panel, so the page shows Session closed. Reads answer from the loaded services instead; mutations keep their gate.
   */
  readsUseLoadedServices(): boolean { return this.jobs.active().length > 0; }

  /**
   * A view can wait for discovery, or render from the loaded service descriptions after a short grace period. True when it
   * answers while a check is still running (see readsUseLoadedServices).
   */
  async readPluginServices({ allowStale = false, afterDiscovery = false } = {}): Promise<boolean> {
    // A read refreshing a flagged response needn't trigger a second scan just to display the one that settled.
    const scan = afterDiscovery ? this.servicesSync : this.checkPluginServices(false);
    if (!scan) return allowStale && this.changingPlugins;
    if (this.readsUseLoadedServices()) return true;
    if (!allowStale) { await scan.work; return false; }
    return within(scan.work, 150, 'Plugin view grace period').then(() => false, () => true);
  }

  /** Mutations must never proceed on a stale scan, even if a read has already rendered from it. */
  async synchronizePluginServices(force = false, readiness?: Promise<ServiceReadiness>, timing?: HeadsetRunTiming): Promise<void> {
    const scan = this.checkPluginServices(force, readiness, timing);
    if (!scan) return;
    const remaining = scan.deadline - performance.now();
    const refuse = () => {
      scan.onTimeout();
      throw new HttpError(503, 'Plugin discovery is still running. Wait for Checking plugins to finish, then retry the action.', { code: 'plugin-discovery-pending' });
    };
    if (remaining <= 0) refuse();
    await within(scan.work, remaining, 'Plugin discovery').catch(refuse);
  }

  private checkPluginServices(force: boolean, readiness?: Promise<ServiceReadiness>, timing?: HeadsetRunTiming): Panel['servicesSync'] {
    if (this.disposing) return null;
    if (this.servicesSync) return this.servicesSync;
    if (this.captureOwner || this.handSessions.busy) return null;
    // While services are pending (a change found during running work waits to load, or discovery reported a problem),
    // reads keep rescanning every second: the change loads soon after the work ends and a fixed problem clears.
    const maxAgeMs = this.servicesPending ? Math.min(this.discoveryMaxAgeMs, PENDING_DISCOVERY_MAX_AGE_MS) : this.discoveryMaxAgeMs;
    if (this.changingPlugins || !force && Date.now() - this.servicesCheckedMs < maxAgeMs) return null;
    const started = performance.now(), slowMs = 2000, timings: string[] = [];
    let stage = 'catalog', stageStarted = started;
    const markStage = (next: string) => {
      if (next === stage) return;
      const now = performance.now();
      timings.push(`${stage}=${Math.round(now - stageStarted)} ms`);
      if (timing && ['catalog', 'declarations', 'runtime lookup', 'source scan', 'configuration', 'revision check', 'extension invalidation', 'tool metadata', 'service refresh'].includes(stage))
        timing.mark(`plugin discovery: ${stage}`, stageStarted, now);
      stage = next; stageStarted = now;
    };
    const warn = (result: string) => {
      const now = performance.now();
      log(`[plugins] Warning: discovery ${result} after ${Math.round(now - started)} ms (${[...timings, `${stage}=${Math.round(now - stageStarted)} ms`].join(', ')})`);
    };
    const slow = setTimeout(() => warn(`still running in ${stage}`), slowMs);
    slow.unref();
    const work = Promise.resolve().then(async () => {
      try {
        const snapshot = await this.discoverPluginServices(this.repo, this.workspace, markStage, readiness);
        if (this.disposing) return;
        markStage('revision check');
        if (this.changingPlugins) return;
        this.servicesCheckedMs = Date.now();
        // While the startup failure stands (startupFailed) nothing is loaded: a copy that appeared since is loaded below, never only recorded.
        if (this.servicesRevision === null && !snapshot.problem && !this.startupFailed) {
          // Embedders/tests may have supplied service objects directly; establish their initial boundary.
          this.servicesRevision = snapshot.revision; this.rememberPluginCode(snapshot); this.noteOutdated(snapshot); return;
        }
        // Lists a failure emptied with no loaded view to put back stay owed: the warning stays until a reload lists them.
        const listsOwed = this.listsUnloaded && !this.emptiedView && !this.servicesNeedRestart;
        if (snapshot.revision === this.servicesRevision && !snapshot.problem && !listsOwed) {
          // A failed scan emptied the lists while the services stayed loaded: show those same instances again, never new ones beside them.
          if (this.emptiedView && !this.servicesNeedRestart) { this.packagers = this.emptiedView.packagers; this.publishers = this.emptiedView.publishers; this.listsLoaded(); this.servicesPending = false; }
          // Sources back to what the loaded copy was built from end the wait by themselves.
          if (this.servicesProblem && !this.servicesNeedRestart) this.servicesProblem = null;
          if (this.servicesOutdated && !snapshot.outdated) { this.servicesOutdated = null; this.servicesRuntime = snapshot.runtime ?? null; this.servicesPending = false; }
          else this.noteOutdated(snapshot);
          return;
        }
        this.servicesPending = true;
        // An owed reload that is deferred below keeps its warning; only a load that lists the plugins ends it.
        this.servicesProblem = snapshot.problem ?? (this.listsUnloaded && !this.servicesNeedRestart ? this.servicesProblem : null);
        const restartRequired = this.codeChanged(snapshot);
        if (restartRequired) {
          markStage('extension invalidation');
          await changeServices(async () => {
            this.onPluginSourcesInvalidated();
            await this.extensions.invalidate();
          });
        }
        if (this.disposing) return;
        markStage('tool metadata');
        await this.onPluginSourcesChanged();
        if (this.disposing) return;
        if (snapshot.problem || restartRequired) {
          this.servicesNeedRestart = !snapshot.problem && restartRequired;
          this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel before using plugins';
          // A restart-only refusal empties the lists too: they are no loaded view a later failure could back up.
          if (this.servicesNeedRestart) this.listsUnloaded = true; else this.emptyListsKeeping();
          this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
          this.publicationStatuses.clear(); clearProviderCache(); return;
        }
        if (this.restartPreparing || this.restartPending || this.pluginConsumers || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.jobs.active().length || this.settingsWrites.size) return;
        markStage('service refresh');
        await changeServices(() => this.withPluginMutation(() => this.loadPluginServices()));
        if (this.disposing) return;
        markStage('tool metadata');
        await this.onPluginSourcesChanged();
        if (!this.disposing) { this.hub.send('plugins-changed', {}); this.hub.send('projects-changed', {}); }
      } catch (error) {
        if (this.disposing) return;
        // A swap that failed for one owner has already recorded its refusal and kept the healthy services listed.
        if (this.reloadFallback && this.servicesNeedRestart) return;
        this.servicesPending = true; this.servicesProblem = `Plugin discovery unavailable: ${(error as Error).message}`;
        this.emptyListsKeeping();
        this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] };
        this.publicationStatuses.clear(); clearProviderCache();
      }
    }).finally(() => {
      clearTimeout(slow);
      this.servicesSync = null;
      if (performance.now() - started > slowMs) warn('settled');
    });
    let deadlineLogged = false;
    const scan: NonNullable<Panel['servicesSync']> = { work, serviceChange: null, deadline: started + this.discoveryTimeoutMs, onTimeout: () => {
      if (!deadlineLogged) { deadlineLogged = true; warn(`deadline exceeded in ${stage}`); }
    } };
    const changeServices = async (change: () => Promise<void>): Promise<void> => {
      const changing = Promise.resolve().then(() => { if (!this.disposing) return change(); });
      scan.serviceChange = changing;
      try { await changing; } finally { scan.serviceChange = null; }
    };
    return this.servicesSync = scan;
  }

  /**
   * The loaded services whose application component generation is no longer the current one: a refresh replaces them
   * with the new generation's services. Unknown when the current generation cannot be read (discovery reports why).
   */
  private async retiringServices(): Promise<LoadedService[]> {
    const current = await embeddedServiceRuntime(this.repo, this.workspace, undefined, { stale: 'allow' }).then(runtime => runtime.root, () => undefined);
    if (current === undefined) return [];
    return [...this.retainedServices.values()].filter(entry => entry.runtimeRoot && entry.runtimeRoot !== current);
  }

  /** A swap that cannot be done safely: the refresh stops and only a restart loads the new generation. */
  private swapFallback(reason: string, keepLoaded = false): HttpError {
    this.reloadFallback = reason;
    this.servicesPending = true; this.servicesNeedRestart = true; this.servicesProblem = `Plugin services could not be swapped in place (${reason}); restart the panel to load them`;
    // Services that did load from the new generation stay listed beside the one that failed; the restart gate still holds every action.
    if (!keepLoaded) { this.listsUnloaded = true; this.packagers = { found: [], problems: [this.servicesProblem] }; this.publishers = { found: [], problems: [this.servicesProblem] }; this.publicationStatuses.clear(); }
    else { this.packagers = { ...this.packagerState, problems: [...this.packagerState.problems, this.servicesProblem] }; this.publishers = { ...this.publisherState, problems: [...this.publisherState.problems, this.servicesProblem] }; }
    this.swapView = null;
    return this.servicesRefusal();
  }

  private async refreshPluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    await this.loadPluginServices(expected, prepared);
    if (!prepared && !this.disposing) await this.onPluginSourcesChanged();
  }

  private async loadPluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    this.reloadingServices = true;
    // Offered from the start so no read sees services absent while the swap is still being worked out; a refresh that turns
    // out not to be a swap withdraws it before the lists are emptied.
    this.swapView = !expected && !prepared && (this.packagerState.found.length || this.publisherState.found.length) ? { packagers: this.packagerState, publishers: this.publisherState, runtime: this.servicesRuntime, extensions: this.extensions.statusSnapshot() } : null;
    try { await this.replacePluginServices(expected, prepared); } finally { this.reloadingServices = false; this.swapView = null; }
  }

  private async replacePluginServices(expected?: string, prepared?: DiscoverySnapshot): Promise<void> {
    this.reloadFallback = null;
    // Services of a previous generation are released before the new generation's are created (plugin-reload.ts).
    const retiring = prepared ? [] : await this.retiringServices(), swap = retiring.length > 0 && pluginReloadMode() === 'in-place';
    if (swap) {
      const undeclared = [...new Set(retiring.filter(entry => !entry.inPlace).map(entry => entry.owner))].sort();
      if (undeclared.length) throw this.swapFallback(`${undeclared.join(', ')} ${undeclared.length === 1 ? 'does' : 'do'} not declare xrBuild.reload "in-place"`);
    }
    // No Headset callback is admitted on a retiring packager once the drain below has been counted; one admitted earlier is in the set.
    if (swap) this.closeHeadsetFence();
    const statusReads = [...this.publicationStatuses.values()].flatMap(entry => entry.refresh ? [entry.refresh] : []).concat([...this.headsetStatusReads]);
    // Only a swap to a new generation of the same plugins keeps showing their descriptions; after a selection change the
    // previous source is never retained as a fallback.
    if (!swap) this.swapView = null;
    // Whatever a failed scan backed up belongs to services this reload retires, so it is never put back.
    this.emptiedView = null; this.listsUnloaded = true;
    this.packagers = { found: [], problems: [REFRESHING_LISTS] };
    this.publishers = { found: [], problems: [REFRESHING_LISTS] };
    // A swap keeps the cached statuses read by the previous generation until the new one commits.
    if (!swap) this.publicationStatuses.clear();
    this.freshness = null; clearProviderCache();
    if (swap) {
      // A status read already started still runs on an old publisher: let it end before that publisher closes.
      try { await within(Promise.allSettled(statusReads), this.statusDrainMs, 'a publication status read'); }
      catch (error) { throw this.swapFallback((error as Error).message); }
      const closeFailure = await closeServices(retiring, this.serviceCloseMs);
      for (const [key, entry] of this.retainedServices) if (retiring.includes(entry)) this.retainedServices.delete(key);
      const roots = [...new Set(retiring.map(entry => entry.runtimeRoot!))];
      for (const file of [...this.executedPluginCode.keys()]) if (roots.some(root => file.startsWith(`${root}${path.sep}`))) this.executedPluginCode.delete(file);
      if (closeFailure) throw this.swapFallback(closeFailure);
    }
    const before = prepared ? null : await this.catalogFingerprint(await resolvePluginCatalog(this.workspace, this.repo, true));
    if (expected && before !== expected) throw new HttpError(409, 'Plugin declarations changed; reload and select the source again');
    const snapshot = prepared ?? await this.discoverPluginServices(this.repo, this.workspace);
    if (snapshot.problem || this.codeChanged(snapshot)) {
      this.servicesPending = true; this.servicesNeedRestart = !snapshot.problem; this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel before using plugins';
      throw this.servicesRefusal();
    }
    this.rememberPluginCode(snapshot);
    // Both loaders list from the catalog this snapshot verified, so they cannot pick different copies, and an out-of-date copy offers only the plugins it contains.
    const catalog = prepared?.catalog ?? snapshot.catalog;
    const [packagers, publishers] = await Promise.all([discoverPackagersWithCatalog(this.repo, this.workspace, catalog), discoverPublishersWithCatalog(this.workspace, this.repo, catalog)]);
    if (!prepared && before !== await this.catalogFingerprint(await resolvePluginCatalog(this.workspace, this.repo, true))) throw new HttpError(409, 'Plugin sources changed during refresh; reload and select the source again');
    const after = prepared ?? await this.discoverPluginServices(this.repo, this.workspace);
    if (after.revision !== snapshot.revision) {
      // Code from the old snapshot has already been loaded. The panel cannot retry this refresh in place safely.
      this.servicesPending = true; this.servicesNeedRestart = true;
      this.servicesProblem = 'Plugin sources changed during refresh; restart or set up services again';
      throw new HttpError(409, this.servicesProblem);
    }
    if (swap) {
      // Every service the previous generation offered must load again from the new one; otherwise only a restart
      // shows the person a clean state (and the same problem lines when the new code is broken).
      const loaded = new Set([...packagers.found.map(f => `packager\0${f.plugin?.key}\0${f.packager.name}`), ...publishers.found.map(f => `publisher\0${f.plugin?.key}\0${f.publisher.name}`)]);
      // Lost means the new generation's loader reported the service's declaration failed; a declaration that is gone or switched off is an intended removal.
      // Each service is judged by its own loader's outcomes: a folder-wide failure of one kind says nothing about the other kind.
      const lost = retiring.filter(entry => !loaded.has(`${entry.kind}\0${entry.ownerKey}\0${entry.name}`) && (!entry.declaration || declarationFailed(entry.declaration, (entry.kind === 'packager' ? packagers : publishers).declarations ?? [])));
      if (lost.length) {
        const owners = new Set(lost.map(entry => entry.owner)), problems = [...packagers.problems, ...publishers.problems].filter(problem => [...owners].some(owner => problem.includes(owner)) || lost.some(entry => problem.includes(entry.name)));
        this.packagers = packagers; this.publishers = publishers;
        // The degraded view is this generation's: the next scan finds nothing new and keeps it, never retrying as a plain refresh that would empty the lists.
        this.listsLoaded(); this.servicesRevision = after.revision; this.servicesRuntime = after.runtime ?? null; this.servicesOutdated = after.outdated ? OUTDATED_COMPONENTS : null;
        // The degraded view commits at the same status boundary as a complete swap: nothing read from the closed generation outlives it.
        await this.extensions.refresh(prepared?.catalog).catch(() => {});
        this.publicationStatuses.clear(); this.headsetStatusRead = null; this.headsetStatusByConnection.clear();
        throw this.swapFallback(`${[...new Set(lost.map(entry => `${entry.kind} ${entry.name}`))].sort().join(', ')} did not load from the new generation${problems.length ? `: ${problems.join('; ')}` : ''}`, true);
      }
    }
    this.packagers = packagers; this.publishers = publishers; this.startupFailed = false;
    this.servicesRevision = after.revision; this.servicesPending = !!after.outdated; this.servicesOutdated = after.outdated ? OUTDATED_COMPONENTS : null; this.servicesRuntime = after.runtime ?? null; this.servicesNeedRestart = false; this.servicesProblem = null; this.listsLoaded();
    this.pluginsSwapped = retiring.length ? [...new Set(retiring.map(entry => entry.owner))].sort() : [];
    await this.extensions.refresh(prepared?.catalog);
    // Statuses read through the previous generation are dropped only now, at the same boundary as the list.
    this.publicationStatuses.clear(); this.headsetStatusRead = null; this.headsetStatusByConnection.clear();
    this.servicesCheckedMs = Date.now();
  }
  /** Owners of the services the last refresh replaced with a new generation's; empty when it replaced none. */
  private pluginsSwapped: string[] = [];
  /** Bounds of a swap: started status reads, then each old service's close. Tests shorten them. */
  statusDrainMs = STATUS_DRAIN_MS;
  serviceCloseMs = 5_000;

  /**
   * A Run being prepared can be cancelled: its current build step stops, and whatever it already started (dev server,
   * host or preview) is stopped too, so a cancelled Run never ends up running.
   */
  private async cancellableLaunch<T>(ctx: JobContext, launch: () => Promise<T>): Promise<T> {
    const stop = () => { this.endRun(); void this.runner.stop().catch(() => {}); };
    ctx.signal?.addEventListener('abort', stop, { once: true });
    try {
      const result = await launch();
      throwIfJobCancelled(ctx);
      return result;
    } finally { ctx.signal?.removeEventListener('abort', stop); }
  }

  /** An Update pressed while an app ran: accepted, fetched at once, and started by itself when the app stops. */
  private updateQueued = false;

  /** An app that is starting or running holds the host and workspace plugin files an Update replaces. */
  private appHoldsHost(): boolean { return this.preparingNativeRun || this.preparingPreview || this.runner.busy; }

  private startUpdateJob(): Job {
    return this.startJob('update', null, 'Update', async ctx => {
      await this.updateStatusRead?.catch(() => {});
      return runUpdate(this.workspace, ctx, { core: this.repo, ...this.updateDeps, activation: await this.updateActivationOrigin() });
    });
  }

  private setUpdateQueued(queued: boolean): void {
    if (this.updateQueued === queued) return;
    this.updateQueued = queued;
    this.hub.send('update-queued', { queued });
  }

  /**
   * Fetch now; checkout, dependency setup, native rebuild and the panel restart wait for the app to stop. Capture and other
   * maintenance keep their own refusals, so a press they would refuse is refused here too.
   */
  private queueUpdate(): { queued: true } {
    this.refuseCaptureConflict();
    if (this.restartPending) throw new HttpError(409, 'The panel is restarting');
    if (this.handSessions.busy) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
    if (this.updateQueued) return { queued: true };
    this.setUpdateQueued(true);
    void fetchUpdateSources(this.workspace, text => log(`[update] ${text}`), { core: this.repo, git: this.updateDeps.git });
    return { queued: true };
  }

  /**
   * Runs a queued Update once nothing holds the host; a refusal keeps it queued for the next idle moment. Quit and
   * shutdown stop the app themselves after cancelling jobs: that stop must not start an Update the closing panel drops.
   */
  private startQueuedUpdate(): void {
    if (!this.updateQueued || this.appHoldsHost() || this.restartPending || this.quitPending || this.disposing) return;
    try { this.startUpdateJob(); this.setUpdateQueued(false); }
    catch (error) {
      // A job or setting write that is still ending refuses this moment; nothing else signals when it clears.
      log(`[update] queued Update waits: ${(error as Error).message}`);
      this.queuedUpdateRetry ??= setTimeout(() => { this.queuedUpdateRetry = null; this.startQueuedUpdate(); }, QUEUED_UPDATE_RETRY_MS).unref();
    }
  }
  private queuedUpdateRetry: NodeJS.Timeout | null = null;

  private startJob(...args: Parameters<JobRunner['start']>): Job {
    return this.startPreparedJob(jobPreparation(args[0]), ...args);
  }

  /** Starts a job that first prepares what `preparation` needs in its own log (startJob uses the kind's usual one). */
  private startPreparedJob(preparation: PanelPreparationRequest | null, ...args: Parameters<JobRunner['start']>): Job {
    return this.admitJob(preparation, undefined, ...args);
  }

  /** `only` limits the preparation to those list entries (a background job prepares one piece, not everything stale). */
  private admitJob(preparation: PanelPreparationRequest | null, only: readonly string[] | undefined, ...args: Parameters<JobRunner['start']>): Job {
    this.refuseCaptureConflict();
    if (this.restartPending) throw new HttpError(409, 'The panel is restarting');
    const [kind, projectId] = args;
    if (RUNTIME_FILE_JOBS.has(kind)) this.refuseRestartFileWrite();
    if (kind === 'publication' && this.quitPending) throw new HttpError(409, 'The panel is quitting');
    if (kind === 'source-export' && (this.runner.busy || this.preparingNativeRun || this.preparingPreview)) throw new HttpError(409, 'Stop the running or starting app before exporting source');
    if (this.handSessions.busy && ['host-rebuild', 'update', 'cache-cleanup', 'desktop-setup'].includes(kind)) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
    const originalWork = args[3];
    const work: typeof originalWork = async ctx => {
      // A Rebuild collects its step durations and ends with one summary line, also when it fails or is cancelled.
      const steps: StepDuration[] | undefined = kind === 'host-rebuild' ? [] : undefined, start = performance.now();
      try {
        const restartRequired = !!preparation && await this.prepareFor(ctx, preparation, only, steps);
        throwIfJobCancelled(ctx);
        const result = await originalWork(ctx);
        // Plugin services this job's preparation swapped in place: the dialog says so instead of restarting.
        const reloaded = this.lastPluginReload?.ctx === ctx ? this.lastPluginReload.names : null;
        if (reloaded) this.lastPluginReload = null;
        const marked = reloaded && !restartRequired && result && typeof result === 'object' ? { ...result, pluginsReloaded: reloaded } : result;
        return restartRequired && marked && typeof marked === 'object' ? { ...marked, restartRequired: true } : marked;
      } catch (error) {
        if (error instanceof HttpError && typeof error.details === 'object' && error.details !== null)
          throw new JobFailure(error.message, error.details, error.message);
        throw error;
      } finally { if (steps) ctx.line(rebuildSummaryLine(performance.now() - start, steps)); }
    };
    args[3] = work;
    // These jobs own explicit preparation; ordinary input staleness must not veto their logs.
    // desktop-setup installs what Rebuild needs first, so a plugin-services problem must not lock it out.
    // Cleaning the working cache runs no plugin code, so a copy that is merely out of date does not hold it back.
    const prepares = ['host-rebuild', 'run', 'preview-run', 'web-build', 'icon-render', 'package'].includes(kind);
    if (this.servicesPending && kind !== 'update' && kind !== 'project-refresh' && kind !== 'desktop-setup' && !(kind === 'cache-cleanup' && !this.servicesProblem) && !prepares) throw this.servicesRefusal('Plugin discovery is awaiting refresh');
    // A Build pressed during a host Rebuild waits behind it (it reads the host when it starts); other jobs are refused.
    if (this.preparingRebuild && !(kind === 'package' && this.jobs.running().some(job => job.kind === 'host-rebuild'))) throw new HttpError(409, 'Rebuild is preparing application components; wait for it to finish.');
    if (this.changingPlugins) throw new HttpError(409, 'Plugin services are changing; retry after the update');
    if (kind === 'update') {
      // Last synchronous admission point: JobRunner.start reserves the job before any status/Git await.
      if (this.preparingNativeRun || this.runner.busy) throw new HttpError(409, 'stop the running or starting host first: its exe must not overlap an update');
      if (this.preparingPreview) throw new HttpError(409, 'stop the starting browser preview before updating');
      if (this.maintainingCache || this.pluginConsumers || this.savingHands || this.settingsWrites.size)
        throw new HttpError(409, 'Wait for cache, plugin or settings work to finish before updating');
    }
    try {
      if (projectId?.startsWith('bundled:') && !['cache-cleanup', 'run', 'preview-run'].includes(kind)) {
        args[3] = async ctx => {
          const p = (await discoverProjectCatalog(this.repo, this.workspace, this.projects)).projects.find(record => record.project.id === projectId)?.project;
          if (!p) throw new HttpError(409, 'Project organization changed before the job started');
          return withEmbeddedProjectLock(this.repo, this.projects, p, async () => {
            // Web/icon jobs resolve their effective project inside the callback. Other
            // jobs already captured validated settings: refuse if that snapshot moved.
            if (!['web-build', 'icon-render'].includes(kind)) {
              const effective = await this.prepareProject(p);
              if (effective.workingRoot !== p.workingRoot) throw new HttpError(409, 'Project code updated before the job started; try the action again');
            }
            return work(ctx);
          });
        };
      }
      const job = this.jobs.start(...args);
      log(`[job ${job.id}] ${job.title}`);
      void this.jobs.wait(job).then((j) => log(`[job ${j.id}] ${j.state}${j.error ? `: ${j.error}` : ''}`));
      return job;
    } catch (e) {
      if (e instanceof JobRefused) throw new HttpError(409, e.message);
      throw e;
    }
  }

  /** A WebXR app's resolved controller mapping (bundled apps: with their personal choice); null for host apps. */
  async appControllerMapping(m: Manifest): Promise<ResolvedControllerMapping | null> {
    return buildTargetOf(m) === 'webxr' ? resolveAppControllerMapping(this.repo, this.workspace, m) : null;
  }

  /** The preview page's controller mapping: the app's effective choice, read at each load. */
  async previewControllerMapping(p: Project): Promise<StampedControllerMapping | null> {
    const settings = p.readOnly ? await readProjectRunSettings(this.repo, this.workspace, p).catch(() => null) : null;
    const m = (settings ? withRunSettings(p, settings) : p).manifest;
    const resolved = m ? await this.appControllerMapping(m) : null;
    return resolved ? stampedControllerMapping(resolved) : null;
  }

  private manifestOf(p: Project): Manifest {
    if (!p.manifest) throw new HttpError(409, `${p.id}: the manifest has errors`, p.errors);
    return p.manifest;
  }

  async prepareProject(p: Project): Promise<Project> {
    const prepared = await prepareEmbeddedProject(this.repo, this.workspace, this.projects, p);
    if (p.origin === 'bundled') this.workingCopyRefresh.delete(p.key ?? p.id); // Run/Build performed the same refresh
    return prepared;
  }

  /** The visible reason an embedded project's working copy did not follow its installed source, or null. */
  workingCopyRefreshProblem(p: Project): string | null {
    return p.origin === 'bundled' ? this.workingCopyRefresh.get(p.key ?? p.id) ?? null : null;
  }

  /**
   * After start, Rebuild and Update: one visible job that refreshes every existing embedded working copy whose
   * installed source changed, through the same locked merge as Run/Build. Never-materialized projects stay so.
   */
  /** Starts the visible refresh job only when an existing working copy is behind its installed sources (or needs its problem shown). */
  async refreshEmbeddedWorkingCopies(reason: string): Promise<Job | null> {
    this.workingCopyRefreshDeferred = false;
    try { if (!await this.workingCopiesNeedRefresh()) return null; }
    catch (error) { log(`[panel] embedded project check failed; the update job reports it: ${(error as Error).message}`); }
    try { return this.startJob('project-refresh', null, `Update embedded projects (${reason})`, ctx => this.refreshWorkingCopies(ctx)); }
    catch (error) {
      // Another job or an app owns the panel now; the refresh follows when it becomes idle.
      this.workingCopyRefreshDeferred = true;
      log(`[panel] embedded project update deferred: ${(error as Error).message}`);
      return null;
    }
  }

  private retryDeferredWorkingCopyRefresh(): void {
    if (!this.workingCopyRefreshDeferred || this.runner.busy || this.preparingNativeRun || this.preparingPreview || this.restartPending || this.jobs.active().length) return;
    void this.refreshEmbeddedWorkingCopies('after the busy project became idle');
  }

  /** Read-only: whether any materialized embedded working copy is behind its installed sources or has a state problem. */
  private async workingCopiesNeedRefresh(): Promise<boolean> {
    const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects);
    let needed = false;
    for (const { project } of catalog.projects) {
      if (project.origin !== 'bundled') continue;
      if (project.stateProblem) { needed = true; continue; }
      if (!project.workingRoot) continue;
      if (await embeddedSourcesChanged(this.repo, this.workspace, this.projects, project)) needed = true;
      else this.workingCopyRefresh.delete(project.key ?? project.id);
    }
    return needed;
  }

  private async refreshWorkingCopies(ctx: JobContext): Promise<{ updated: string[]; deferred: string[]; refused: string[] }> {
    const result = { updated: [] as string[], deferred: [] as string[], refused: [] as string[] };
    const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects);
    for (const { project } of catalog.projects) {
      if (project.origin !== 'bundled') continue;
      const key = project.key ?? project.id, name = project.manifest?.name ?? project.id;
      if (project.stateProblem) {
        // Invalid or interrupted state is already shown with the project; never reset it here.
        this.workingCopyRefresh.delete(key); result.refused.push(name);
        ctx.line(`${name}: not updated: ${project.stateProblem}`); continue;
      }
      if (!project.workingRoot) { this.workingCopyRefresh.delete(key); continue; } // never materialized: nothing to follow
      try {
        if (!await embeddedSourcesChanged(this.repo, this.workspace, this.projects, project)) { this.workingCopyRefresh.delete(key); continue; }
        const busy = this.runner.projectId === project.id && this.runner.busy || this.jobs.active().some(job => job.projectId === project.id);
        if (busy) throw new HttpError(409, 'Embedded project is busy');
        if (await workingCopyPreparedWithOneFingerprint(this.repo, this.workspace, this.projects, project).catch(() => false)) ctx.line(`${name}: the working copy was ${UPGRADE_NOTE}`);
        ctx.line(`${name}: updating to the installed sources…`);
        await refreshEmbeddedProject(this.repo, this.workspace, this.projects, project);
        this.workingCopyRefresh.delete(key); result.updated.push(name);
        ctx.line(`${name}: updated.`);
      } catch (error) {
        const message = (error as Error).message;
        if (/busy|operation lock/i.test(message) && (this.runner.busy || this.jobs.active().some(job => job.kind !== 'project-refresh'))) {
          this.workingCopyRefresh.set(key, 'Installed sources changed while this project was in use; it updates when it is idle, or on its next Run or Build.');
          this.workingCopyRefreshDeferred = true; result.deferred.push(name);
          ctx.line(`${name}: in use; the update follows when it is idle.`);
        } else {
          this.workingCopyRefresh.set(key, `Installed sources changed but this working copy was not updated: ${message}. Your files are unchanged (${project.workingRoot}); resolve this, then Run or Build to retry.`);
          result.refused.push(name);
          ctx.line(`${name}: not updated: ${message}`);
        }
      }
    }
    this.hub.send('projects-changed', {});
    if (!result.updated.length && !result.deferred.length && !result.refused.length) ctx.line('Embedded projects already match the installed sources.');
    if (result.refused.length) throw new JobFailure(`Not updated: ${result.refused.join(', ')}; see each project for how to recover`, result);
    return result;
  }

  private async reloadPreparedProject(p: Project): Promise<Project> {
    const current = (await discoverProjectCatalog(this.repo, this.workspace, this.projects)).projects.find(record => record.project.id === p.id)?.project;
    if (!current || current.key !== p.key) throw new HttpError(409, 'Project organization changed; try again');
    return this.prepareProject(current);
  }

  private writableRoot(p: Project): string { return projectWritableRoot(this.projects, p); }

  private editableManifest(p: Project): Manifest {
    assertEditableProject(this.repo, this.projects, p);
    const m = this.manifestOf(p);
    for (const file of [MANIFEST, m.icon, m.entry ?? defaultEntry(m.kind)].filter((value): value is string => !!value))
      assertWritablePath(this.repo, this.writableRoot(p), path.resolve(p.dir, file));
    return m;
  }

  private entryOf(p: Project, m: Manifest): string {
    return path.resolve(p.dir, m.entry ?? defaultEntry(m.kind));
  }

  /** Re-reads the project (its manifest may have changed during a job) and applies `change`. */
  private async updateManifest(projectId: string, change: (m: Manifest) => Manifest): Promise<void> {
    const p = (await discoverProjectCatalog(this.repo, this.workspace, this.projects)).projects.find(({ project }) => project.id === projectId)?.project;
    if (!p?.manifest) return;
    const next = change(p.manifest);
    if (validateManifest(next, p.dir).length) return;
    this.editableManifest(p);
    await saveManifest(p.dir, next, p.manifestMtimeMs);
  }

  /** Every discovered display provider with the plugin that owns it; one that is disabled or cannot load is not available. */
  private async runDisplays(): Promise<RunDisplay[]> {
    const catalog = await resolvePluginCatalog(this.workspace, this.repo, true), all = await this.nativeProviders(this.repo, this.workspace, true);
    const off = new Set([...catalog.prefs.disabled, ...disabledPluginReferences(catalog, catalog.prefs).map(reference => (pluginByReference(catalog, reference)?.id ?? reference).replace(/^display-/, ''))]);
    return all.providers.filter(provider => provider.role === 'display' && !provider.builtin).map(({ name, path: file }) => {
      const plugin = file ? catalog.selected.find(item => pluginOwnsPath(item, file)) : undefined;
      return { name, owner: plugin?.key ?? `host:${name}`, label: plugin?.meta.panelProviderNames?.[name] ?? plugin?.meta.title ?? name,
        available: !all.unsafe && !off.has(name) && (!plugin || pluginEnabled(plugin, catalog.prefs) && !plugin.nativeProblem) };
    });
  }

  /** A platform whose plugin is off is never left out silently. */
  private async requirePlatform(platform: string): Promise<void> {
    if (platform && (await this.disabledProviders()).has(platform)) throw new HttpError(409, `${platform} (not available): its plugin is disabled. Enable it or choose another platform`, { reason: 'platform-unavailable' });
  }
  private async disabledProviders(): Promise<Set<string>> {
    const catalog = await resolvePluginCatalog(this.workspace, this.repo, true), prefs = catalog.prefs, disabled = new Set(prefs.disabled);
    for (const provider of (await this.nativeProviders(this.repo, this.workspace, true)).providers)
      if (provider.path && catalog.selected.some(plugin => !pluginEnabled(plugin, prefs) && pluginOwnsPath(plugin, provider.path!))) disabled.add(provider.name);
    for (const reference of disabledPluginReferences(catalog, prefs)) {
      const folder = pluginByReference(catalog, reference)?.id ?? reference;
      for (const prefix of ['input-', 'display-', 'platform-']) if (folder.startsWith(prefix)) disabled.add(folder.slice(prefix.length));
    }
    return disabled;
  }
  /** Read-only HTML/launcher preview policy. No provider is started or settings written. */
  async browserHandPolicy(m: Manifest): Promise<'off' | 'webxr'> {
    return selectionOf(m).inputs?.includes('hand') && (await this.savedHandInput(m, 'webxr')).policy !== 'off' ? 'webxr' : 'off';
  }

  /** The page was opened by the active browser run, for its own app or (`child`) for one a launcher opened from it. */
  private inActivePreview(url: URL): boolean {
    const scope = launchParameters(url.searchParams), active = this.previewProjection;
    return !!active && scope.get('app-preview-token') === active.token && scope.get('app-preview-session') === active.session && scope.get('app-preview-route') === active.route;
  }
  /** What a headset run admitted for the page it opened: the XR inputs and controller bindings of its Run values. */
  previewHeadset(p: Project, url: URL): { inputs: XrInputs; controllers: StampedControllerMapping | null } | null {
    const active = this.previewProjection;
    return active?.headset && active.projectId === p.id && this.inActivePreview(url) ? active.headset : null;
  }
  /** The app a served page shows: what its run was admitted with, or, opened without one, its saved Run choices. */
  async previewManifest(p: Project, url: URL): Promise<Manifest> {
    if (this.activeRun?.projectId === p.id && this.inActivePreview(url)) return this.activeRun.manifest;
    return this.runSettings.savedManifest(p);
  }
  /** Managed documents keep their launch decision; unscoped previews use the app's saved inputs. */
  async previewHandPolicy(p: Project, url: URL): Promise<'off' | 'native' | 'webxr'> {
    const active = this.previewProjection, m = await this.previewManifest(p, url), takesHand = selectionOf(m).inputs?.includes('hand');
    if (active && this.inActivePreview(url) && (active.projectId === p.id || launchParameters(url.searchParams).get('app-hand-project') === active.projectId))
      return active.projectId === p.id || takesHand ? active.handPolicy : 'off';
    if (!takesHand) return 'off';
    const nativeActive = this.runner.busy && this.nativeHandPolicy !== null;
    if (isNativeLauncherDocument(url.href, new URL(this.panelUrl ?? url.origin).origin, nativeActive)) {
      if (nativeActive) {
        if (this.nativeHandPolicy === 'off') throw new HttpError(409, 'This native host started without Hand; restart the Launcher with Hand enabled');
        return 'native'; // Reuse the host's captured source, never open or resolve another one mid-run.
      }
      // A read-only native Launcher link can be inspected without a host; it never starts capture.
      return (await this.savedHandInput(m, 'native')).policy === 'off' ? 'off' : 'native';
    }
    return this.browserHandPolicy(m);
  }
  private async savedHandInput(m: Manifest, context: HandContext) {
    const hands = await resolveOperationHands(this.repo, this.workspace, m.handPreset);
    if (!hands) throw new HttpError(409, 'The selected Hands preset was deleted; choose another one in Runtime > Hands', { reason: 'hands-unavailable' });
    return resolveHandInput(selectionOf(m).inputs ?? [], { exists: hands.provider !== null, provider: hands.provider, profile: hands.profile, revision: hands.libraryRevision, raw: {} }, await discoverHandProviders(this.repo, this.workspace, this.nativeProviders), context);
  }

  async previewHandProfile(url: URL, project?: Project): Promise<HandProfile> {
    if (this.liveHands && (this.nativeHandPolicy !== null && isNativeLauncherDocument(url.href, new URL(this.panelUrl ?? url.origin).origin, this.runner.busy)
      || this.inActivePreview(url))) return this.liveHands.envelope.profile;
    const manifest = project ? await this.previewManifest(project, url) : null;
    return (await resolveOperationHands(this.repo, this.workspace, manifest?.handPreset))?.profile ?? handProfile();
  }

  /**
   * A fresh owned staging folder for one job under `build/<kind>-inputs`. Finished jobs' leftover stages are recovered
   * first when due (the first staging job of this panel, and after a removal that did not complete).
   */
  private async openStage(kind: StageKind, line: (text: string) => void): Promise<JobStage> {
    if (this.stagingRecovery) await this.recoverJobStages(line).catch(error => line(`WARNING: staging recovery did not complete: ${(error as Error).message}`));
    assertWritablePath(this.repo, this.workspace, stagingRoot(this.workspace, kind));
    const stage = await openJobStage(this.workspace, kind, this.stagingCleanup, line), dispose = stage.dispose;
    return { ...stage, dispose: async () => { const outcome = await dispose(); if (outcome.result === 'failed') this.stagingRecovery = true; return outcome; } };
  }
  /** Runs `use` with a fresh owned stage and disposes it after `use` has finished, whatever the result. */
  private async withStage<T>(kind: StageKind, line: (text: string) => void, use: (stage: JobStage) => Promise<T>): Promise<T> {
    const stage = await this.openStage(kind, line);
    try { return await use(stage); } finally { await stage.dispose(); }
  }
  /** Removes stages whose marker proves a dead owner; live, unknown and unmarked legacy stages are recorded as kept. */
  async recoverJobStages(line: (text: string) => void = text => log(`[panel] ${text}`)) {
    this.stagingRecovery = false;
    const outcomes = await recoverJobStages(this.workspace, this.stagingCleanup, line);
    if (outcomes.some(outcome => outcome.result === 'failed')) this.stagingRecovery = true;
    return outcomes;
  }
  /**
   * A fresh owned staged copy of the app for one publish; a versioned publish also stamps its release version into the
   * page. The caller owns `dispose`; a failure while staging disposes before it is rethrown.
   */
  private async publicationInputs(p: Project, m: Manifest, selection: PublicationSelection, controllers: ResolvedControllerMapping | null | undefined, version: string | undefined, line: (text: string) => void) {
    const stage = await this.openStage('publication', line);
    try {
      const relay = await this.appAi.relayStamp(p.id, 'page');
      if (relay.note) line(relay.note);
      const staged = await stagePackagerInputs({ app: p.workingRoot ? (await effectiveProjectOutput(this.repo, this.workspace, p)).entry : this.entryOf(p, m),
        runtimeDir: '', plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, handPolicy: selection.handPolicy, handProfile: selection.handProfile!, headsetInputs: selection.headsetInputs,
        ...(controllers ? { controllerMapping: stampedControllerMapping(controllers) } : {}), ...renderDeliveryOptions(m), ...(typeof m.closeButton === 'boolean' ? { closeButton: m.closeButton } : {}), ...(relay.config ? { ai: relay.config } : {}),
        appSettings: m.appSettings?.length ? resolveAppSettings(m.appSettings, m.appSettingValues) : undefined,
        projectName: m.name, identity: {}, out: path.join(stage.root, 'out'), workDir: path.join(stage.root, 'work'), log: () => {},
      }, path.join(stage.root, 'inputs'), this.entryOf(p, m) === p.dir);
      if (version !== undefined) {
        const index = path.join(staged.app, 'index.html');
        await fs.writeFile(index, appVersionDocument(await fs.readFile(index, 'utf8'), version));
      }
      return { app: staged.app, dispose: stage.dispose };
    } catch (error) { await stage.dispose(); throw error; }
  }
  /** Runs one publisher call with staged inputs and disposes them after it has finished reading, whatever the result. */
  /** Records a release mutation's retention report (kept/failed releases stay pending) and returns the result unchanged. */
  private async retained<T>(ctx: JobContext, result: T): Promise<T> {
    await recordReleaseRetention(this.stagingCleanup.ledger, result, ctx.line);
    return result;
  }
  private async withPublicationInputs<T>(ctx: JobContext, p: Project, m: Manifest, selection: PublicationSelection, controllers: ResolvedControllerMapping | null | undefined, version: string | undefined, use: (app: string) => Promise<T>): Promise<T> {
    const inputs = await this.publicationInputs(p, m, selection, controllers, version, ctx.line);
    try { return await use(inputs.app); } finally { await inputs.dispose(); }
  }

  private async runtimeConfig(m: Manifest, selection: RoleSelection, desktop?: { fullscreen: boolean; monitor?: MonitorPlacement }): Promise<RoleSelection & { plugins: Record<string, unknown>; debugTopics: import('./debug-topic-contract.ts').PluginDebugConfig; inUse?: import('./debug-topic-contract.ts').InputInUseConfig }> {
    const plugins = structuredClone(m.plugins ?? {}) as Record<string, unknown>;
    const catalog = await resolvePluginCatalog(this.workspace, this.repo), prefs = catalog.prefs;
    const providers = await this.nativeProviders(this.repo, this.workspace);
    const chosen = new Set([selection.input, ...selection.inputs ?? [], selection.display, selection.platform]);
    for (const provider of providers.providers.filter((p) => !p.builtin && p.path && chosen.has(p.name))) {
      const plugin = catalog.selected.find(plugin => pluginOwnsPath(plugin, provider.path!));
      if (!plugin) continue;
      const fields = plugin.meta.settings ?? [];
      if (fields.length) plugins[provider.name] = { ...effectiveSettings(fields, pluginPreferenceValues(plugin, prefs)), ...((plugins[provider.name] as Record<string, unknown> | undefined) ?? {}) };
    }
    const desktopSettings = { ...plugins.desktop as Record<string, unknown> | undefined };
    // Only an admitted placement names a screen of this machine; an app never does.
    delete desktopSettings.managedMonitor;
    if (desktop && selection.display === 'desktop')
      plugins.desktop = { ...desktopSettings, fullscreen: desktop.fullscreen, monitor: 0, ...(desktop.monitor?.kind === 'bound' ? { managedMonitor: desktop.monitor.targetKey } : {}) };
    const { selectedPluginDebugTopics, selectedInputInUse } = await import('./debug-topic-contract.ts');
    const inUse = selectedInputInUse(catalog, providers.providers, [selection.input, ...selection.inputs ?? []]);
    return { ...selection, plugins, debugTopics: selectedPluginDebugTopics(catalog, providers.providers, chosen), ...(Object.keys(inUse).length ? { inUse } : {}) };
  }

  /**
   * app-host options from the manifest: the providers and their plugin sections as a config file
   * (--config; the host reads `{ input, display, platform, plugins }`), the host section and the icon.
   */
  async hostArgs(p: Project, m: Manifest, desktop: { fullscreen: boolean; monitor?: MonitorPlacement } | undefined, selection: RoleSelection, versionFrom?: string): Promise<string[]> {
    const h = m.host ?? {};
    if (h.args?.some(arg => /^--plugin\.desktop\.managedMonitor/.test(arg))) throw new HttpError(409, 'Choose the monitor in Run, not in the host arguments');
    if (h.args?.some(arg => /^--(?:input|config)=/.test(arg))) throw new HttpError(409, 'Choose the hand provider in Hands, not host input/config arguments');
    const key = projectStateKey(this.repo, p);
    const state = path.join(this.workspace, 'build', 'project-state', key);
    const config = path.join(state, `${this.instanceId}.json`);
    assertWritablePath(this.repo, this.workspace, config);
    await fs.mkdir(state, { recursive: true });
    // A run shows the version its package would be built with (host info `appVersion`): the one app.json gives its Build
    // platform, else the version the Build tab shows for it (the packager's default). None when nothing is packaged.
    const packaging = (versionFrom ? this.packagingChoicesOf(m)[versionFrom] : undefined) ?? this.packagingOf(m);
    const appVersion = packaging.available ? packageIdentityOf(m, packaging.platform, packaging.fields, packaging.publishedOnly).version
      : (m.plugins?.[packaging.platform] as Record<string, unknown> | undefined)?.version;
    await fs.writeFile(config, JSON.stringify({ ...await this.runtimeConfig(m, selection, desktop), ...(isAppVersion(appVersion) ? { appVersion } : {}) }, null, 2));
    const providers = await this.nativeProviders(this.repo, this.workspace);
    if (providers.unsafe || providers.error && (await resolvedPluginBinDirs(this.repo, this.workspace)).length)
      throw new HttpError(409, providers.error ?? 'Native provider discovery is unsafe');
    const args: string[] = [`--config=${config}`, ...(providers.pluginBins ?? []).map((d) => `--plugin-dir=${d}`)];
    if (h.recordHands) {
      const file = p.readOnly ? path.join(state, 'recordings', path.basename(h.recordHands)) : path.resolve(p.dir, h.recordHands);
      assertWritablePath(this.repo, p.readOnly ? this.workspace : this.writableRoot(p), file);
      await fs.mkdir(path.dirname(file), { recursive: true });
      args.push(`--record-hands=${file}`);
    }
    const icon = m.icon ? await projectFile(p, m.icon).catch((error: HttpError) => { if (error.status === 404) return null; throw error; }) : null;
    if (icon && (await fs.access(icon).then(() => true, () => false))) args.push(`--icon=${icon}`);
    else if (!m.icon && ((m.iconColor && m.iconColor !== 'blue') || (m.iconShape && m.iconShape !== 'sphere'))) {
      // The host's built-in icon is the blue sphere; any other generated default goes in as a PNG.
      const file = path.join(state, `default-${m.iconColor ?? 'blue'}-${m.iconShape ?? 'sphere'}.png`);
      assertWritablePath(this.repo, this.workspace, file);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, defaultIcon(256, m.iconColor, m.iconShape));
      args.push(`--icon=${file}`);
    }
    args.push(...(h.args ?? []));
    return args;
  }

  private async finalizeBrowserOutput(p: Project, m: Manifest, checkOnly = false): Promise<boolean> {
    this.editableManifest(p);
    for (const name of ['index.html', APP_FAVICON_FILE]) assertWritablePath(this.repo, this.writableRoot(p), path.join(this.entryOf(p, m), name));
    const finalize = () => finalizeBrowserBuild(this.entryOf(p, m), {
      file: m.icon ? path.resolve(p.dir, m.icon) : undefined,
      color: m.iconColor,
      shape: m.iconShape,
      description: m.description,
    }, { checkOnly });
    return (await (checkOnly ? finalize() : trackSourceFinalization(this.repo, this.projects, p, finalize))).changed;
  }

  /** A current workspace Built run does not need a build job solely to rediscover the service generation. */
  private async currentHeadsetBuilt(p: Project, timing?: HeadsetRunTiming): Promise<boolean> {
    if (p.origin === 'bundled' || p.readOnly || p.workingRoot) return false;
    try {
      const m = this.editableManifest(p), entry = this.entryOf(p, m);
      const inputs = await headsetStep(timing, 'scan build inputs', () => this.buildInputsOf(p, m));
      await headsetStep(timing, 'verify build receipt', () => verifyBuildReceipt(this.workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs));
      if (await headsetStep(timing, 'verify Built document finalization', () => this.finalizeBrowserOutput(p, m, true))) return false;
      timing?.mark('current Built output reused');
      return true;
    } catch { return false; } // Cold or changed inputs must go through the full ordinary Build job.
  }

  /** The app's assets/ folder ships in its build: copies what a Vite config without `appAssets()` left out (app-assets.ts). */
  private async shipAppAssets(p: Project, m: Manifest, ctx: JobContext): Promise<void> {
    if (p.workingRoot) return;  // core projects build with appAssets()
    const output = this.entryOf(p, m);
    const copied = await copyMissingAppAssets(p.dir, output, (file) => assertWritablePath(this.repo, this.writableRoot(p), file));
    if (copied.length) ctx.line(`Copied ${copied.length} file${copied.length === 1 ? '' : 's'} from assets/ into the build. Add appAssets() from '@app/runtime/vite' to vite.config.js so the dev server serves them too.`);
  }

  /** `refresh`: install even when the package graph is unchanged, as after a refreshed core copy. */
  private async executeBrowserBuild(p: Project, m: Manifest, ctx: JobContext, refresh = false, unfrozen = false): Promise<void> {
    const script = m.scripts?.build;
    if (!script) throw new Error(`${p.id} has no build script`);
    if (p.workingRoot) await prepareEmbeddedDependencies(this.repo, this.projects, p, ctx);
    else {
      // pnpm copies `file:` dependencies (an app's runtime and libraries) at install time, so an install is also due when
      // their content changed since the last one; the package graph stamp cannot see that.
      const local = await localDependencyFingerprint(p.dir), stamp = path.join(p.dir, 'node_modules', '.xrb-local-dependencies');
      const installed = await fs.readFile(stamp, 'utf8').then(text => text.trim(), () => null);
      await this.ensureInstalled(ctx, refresh || local !== installed, unfrozen);
      await fs.mkdir(path.dirname(stamp), { recursive: true }); await fs.writeFile(stamp, `${local}\n`);
    }
    // Corepack ships with Node and provides the workspace's pinned pnpm version without requiring
    // a global pnpm command. It runs through cmd.exe; script names are plain names (manifest rules).
    if (p.workingRoot) await runEmbeddedProjectScript(this.repo, this.projects, p, ctx, script);
    else await ctx.run('cmd.exe', ['/d', '/s', '/c', `corepack pnpm run ${script}`], { cwd: p.dir, env: { ...process.env, ...this.appEnv() } });
    await this.shipAppAssets(p, m, ctx);
    if (await this.finalizeBrowserOutput(p, m)) ctx.line('Applied the project icon as the browser favicon.');
  }

  /** The fingerprint of what this app's build is made from (build-inputs.ts), for the receipt and its check. */
  private buildInputsOf(p: Project, m: Manifest): Promise<BuildInputs> {
    const ignoreFrom = [p.dir], relative = path.relative(this.workspace, p.dir);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      let folder = p.dir;
      for (let i = 0; i < relative.split(path.sep).length; i++) { folder = path.dirname(folder); ignoreFrom.unshift(folder); }
    }
    return collectBuildInputs({ dir: p.dir, manifest: m as unknown as Record<string, unknown>, manifestFile: projectManifest(p), entry: this.entryOf(p, m), ignoreFrom,
      packageFiles: [path.join(this.projects, 'package.json'), path.join(this.projects, 'pnpm-workspace.yaml')] });
  }

  private async recordBrowserBuild(p: Project, entry: string, inputs: BuildInputs): Promise<void> {
    const file = path.join(this.workspace, '.xrb', 'state', 'builds', `${p.id.replace(/[^a-zA-Z0-9_.-]/g, '_')}.json`);
    assertWritablePath(this.repo, this.workspace, file);
    await writeBuildReceipt(this.workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs);
    if (p.workingRoot) await publishEffectiveOutput(this.repo, this.workspace, p);
  }

  private async checkEffectiveManifest(p: Project): Promise<void> {
    if (!p.workingRoot) return;
    assertEditableProject(this.repo, this.projects, p);
    const current = await readProject(p.dir, p.id, p.section);
    if (!current || current.manifestMtimeMs !== p.manifestMtimeMs || JSON.stringify(current.manifest) !== JSON.stringify(p.manifest)) throw new HttpError(409, 'Project settings changed before Build');
  }

  private async rebuildBrowserOutput(p: Project, m: Manifest, ctx: JobContext, install: { unfrozen?: boolean; refresh?: boolean } = {}): Promise<void> {
    await this.checkEffectiveManifest(p);
    const before = p.workingRoot ? await effectiveInputFingerprint(this.repo, p) : null;
    // Taken before the build, so an edit made while it runs leaves the receipt behind the files and the app out of date.
    const inputs = await this.buildInputsOf(p, m);
    if (p.workingRoot) await markEffectiveBuildFailed(this.repo, this.workspace, p);
    await this.clearDevDependencyCache(p, ctx);
    await this.executeBrowserBuild(p, m, ctx, install.refresh ?? false, install.unfrozen ?? false);
    if (before && before !== await effectiveInputFingerprint(this.repo, p)) throw new HttpError(409, 'Project source changed during Build; try again');
    const entry = this.entryOf(p, m);
    if (p.workingRoot) {
      const currentMtimeMs = (await fs.stat(path.join(p.dir, projectManifest(p)))).mtimeMs;
      if (currentMtimeMs !== p.manifestMtimeMs) throw new Error('Project settings changed during Build. Review them and try again.');
    } else {
      const current = await readProject(p.dir, p.id, p.section);
      const now = await this.buildInputsOf(p, current?.manifest ?? m);
      if (JSON.stringify(now.manifest) !== JSON.stringify(inputs.manifest)) throw new Error('Project settings changed during Build. Review them and try again.');
    }
    await this.recordBrowserBuild(p, entry, inputs);
    await verifyBuildReceipt(this.workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs);
  }

  /**
   * Vite pre-bundles an app's dependencies once into node_modules/.vite and does not watch them, so a changed local
   * dependency (a vendored runtime or library) would keep serving old code in the dev server. Rebuild clears it; Vite
   * recreates it on the next dev start. Left alone while this app's dev server is running.
   */
  private async clearDevDependencyCache(p: Project, ctx: JobContext): Promise<void> {
    if (this.runner.busy && this.runner.projectId === p.id) return;
    const cache = path.join(p.dir, 'node_modules', '.vite');
    if (!await fs.access(cache).then(() => true, () => false)) return;
    assertWritablePath(this.repo, p.readOnly ? this.workspace : this.writableRoot(p), cache);
    await fs.rm(cache, { recursive: true, force: true });
    ctx.line('Cleared the dev server\'s dependency cache; the next dev start uses the current dependencies.');
  }

  private async ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext, requireScriptOnStale = false, timing?: HeadsetRunTiming): Promise<void> {
    await headsetStep(timing, 'check build manifest', () => this.checkEffectiveManifest(p));
    const entry = this.entryOf(p, m);
    const inputs = await headsetStep(timing, 'scan build inputs', () => this.buildInputsOf(p, m));
    let receiptError: Error | null = null;
    try {
      await headsetStep(timing, 'verify build receipt', () => verifyBuildReceipt(this.workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs));
      if (p.workingRoot) await headsetStep(timing, 'verify effective build output', () => effectiveProjectOutput(this.repo, this.workspace, p));
    } catch (error) {
      receiptError = error as Error;
    }
    if (!receiptError) {
      if (await this.finalizeBrowserOutput(p, m)) {
        await this.recordBrowserBuild(p, entry, inputs);
        ctx.line('Updated the current successful build with the project favicon.');
      } else ctx.line('The current successful build is unchanged; using it.');
      return;
    }
    if (!m.scripts?.build) {
      const exists = await fs.access(path.join(entry, 'index.html')).then(() => true, () => false);
      // A static app has nothing to rebuild: its recorded output is still current when only the manifest changed
      // (a publication draft, for example). Changed or unrecorded output is still refused for publication.
      if (!exists || (requireScriptOnStale && !(await receiptMatchesOutput(this.workspace, p.id, entry)) && !(await staticSourcesMatchBaseline(p)))) throw new Error(`A current build is required, but ${p.id} has no build script.`);
      ctx.line('No build script is configured; using and recording the existing app output.');
      if (await this.finalizeBrowserOutput(p, m)) ctx.line('Applied the project icon as the browser favicon.');
      await this.recordBrowserBuild(p, entry, inputs);
      return;
    }
    ctx.line(`The build is not current (${receiptError.message}). Building now.`);
    await headsetStep(timing, 'rebuild stale output', () => this.rebuildBrowserOutput(p, m, ctx));
  }

  webBuild(p: Project, timing?: HeadsetRunTiming): Job {
    const m = p.origin === 'bundled' ? this.manifestOf(p) : this.editableManifest(p);
    return this.startJob('web-build', p.id, `Build: ${m.name}`, async ctx => {
      timing?.mark('Built job entered');
      const effective = await headsetStep(timing, 'prepare build project', () => this.prepareProject(p));
      return this.ensureBrowserBuild(effective, this.editableManifest(effective), ctx, false, timing);
    });
  }

  rebuildApp(p: Project): Job {
    if (p.origin === 'bundled') {
      const m = this.manifestOf(p);
      if (!m.scripts?.build) throw new HttpError(409, `${p.id} has no build script`);
      this.refuseIfLaunchBlocked(p, { preparingNativeRun: this.preparingNativeRun, preparingPreview: this.preparingPreview });
      // A job of this app that is active does not refuse the Rebuild: the job runner queues it behind that job.
      if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
      if (this.runner.projectId === p.id) throw new HttpError(409, `${p.id} is running: stop it first`);
      return this.startJob('web-build', p.id, `Rebuild: ${m.name}`, async ctx => {
        const effective = await this.prepareProject(p);
        await this.rebuildBrowserOutput(effective, this.editableManifest(effective), ctx);
      });
    }
    const m = this.editableManifest(p);
    if (m.kind !== 'app') throw new HttpError(409, `${p.id} is not an app`);
    if (!m.scripts?.build) throw new HttpError(409, `${p.id} has no build script`);
    return this.startJob('web-build', p.id, `Rebuild: ${m.name}`, async (ctx) => {
      const copies = await this.refreshAppCoreCopies(p, ctx);
      await this.rebuildBrowserOutput(p, m, ctx, { unfrozen: copies.dependenciesChanged, refresh: copies.refreshed.length > 0 });
      // Only now is the install after a refresh done; an interrupted one is repeated (unfrozen if needed) next time.
      if (!p.workingRoot && p.origin !== 'bundled') await completeCoreCopiesInstall(this.repo, this.writableRoot(p), p);
    });
  }

  /** Workspace apps Rebuild looks after: live (not archived), valid, not bundled or embedded working copies. */
  private async workspaceApps(): Promise<Project[]> {
    const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects);
    return catalog.projects.map(record => record.project)
      .filter(p => p.origin !== 'bundled' && !p.workingRoot && p.section !== null && p.manifest?.kind === 'app' && !p.errors.length);
  }

  /**
   * Why a workspace app needs Rebuild; empty when it is current: core copies that differ from this core (or an install
   * an interrupted Rebuild left), or browser output without a matching build receipt (never built, settings or output changed).
   */
  private async appRebuildReasons(p: Project, options: { keepEditedCopies?: boolean; edited?: string[] } = {}): Promise<string[]> {
    let reasons = await coreCopiesOutOfDate(this.repo, p);
    // An automatic rebuild leaves a copy holding the app's own changes alone, so it is no reason for one. An edited copy
    // differs from this core, so classifying only when some copy differs reads the copies once and never when all are current.
    if (options.keepEditedCopies && reasons.length) {
      const edited = await editedCoreCopies(this.repo, p);
      options.edited?.push(...edited);
      const differences = edited.map(copyDifference);
      reasons = reasons.filter(reason => !differences.includes(reason));
    }
    try { await verifyBuildReceipt(this.workspace, p.id, p.manifestMtimeMs, this.entryOf(p, p.manifest!), undefined, await this.buildInputsOf(p, p.manifest!)); }
    catch (error) {
      // Files that cannot be read now say nothing about the build: the check fails rather than ask for Rebuild.
      if (unreadableNow(error)) throw error;
      const message = (error as Error).message;
      reasons.push(message.startsWith('run Build successfully') ? 'not built yet' : message.startsWith('build inputs changed') ? message.replace(/: run Build again$/, '')
        : message.startsWith('build output changed') ? 'its build output changed' : 'its build is not current');
    }
    return reasons;
  }

  /**
   * The apps step of Rebuild and Rebuild all, after the host steps: every workspace app that needs it gets the app's own
   * Rebuild (core copies, install, browser output), one after another. A current app is skipped with a line; a failing app
   * does not stop the others and is listed in the summary and in the result.
   */
  private async rebuildStaleApps(ctx: JobContext, options: { only?: string; background?: boolean } = {}): Promise<{ rebuilt: string[]; current: string[]; failed: { name: string; error: string }[]; deferred: string[] }> {
    const out = { rebuilt: [] as string[], current: [] as string[], failed: [] as { name: string; error: string }[], deferred: [] as string[] };
    const apps = (await this.workspaceApps()).filter(p => !options.only || p.id === options.only);
    if (!apps.length) return out;
    ctx.line(`Rebuild: apps (${apps.length} in the workspace)`);
    for (const p of apps) {
      throwIfJobCancelled(ctx);
      const m = p.manifest!, name = m.name || p.id;
      const line = (text: string) => ctx.line(`${name}: ${text}`);
      try {
        // A static app (no build script) has nothing to rebuild, as the app's own Rebuild refuses it.
        if (!m.scripts?.build) { line('no build script; skipped.'); out.current.push(name); continue; }
        let reasons: string[];
        try { reasons = await this.appRebuildReasons(p, { keepEditedCopies: !!options.background }); } catch (error) {
          // Only this read is retried: a file error once the build work began stays a failure and is held like one.
          if (!options.background || !unreadableNow(error)) throw error;
          line('files cannot be read now; checked again shortly.'); out.deferred.push(name); continue;
        }
        if (!reasons.length) { line('current; skipped.'); out.current.push(name); continue; }
        line(`rebuilding (${reasons.join('; ')}).`);
        const appCtx: JobContext = { ...(ctx.signal ? { signal: ctx.signal } : {}), line, run: (cmd, args, opts) => ctx.run(cmd, args, opts) };
        const copies = await this.refreshAppCoreCopies(p, appCtx, { keepEdited: !!options.background });
        await this.rebuildBrowserOutput(p, this.editableManifest(p), appCtx, { unfrozen: copies.dependenciesChanged, refresh: copies.refreshed.length > 0 });
        await completeCoreCopiesInstall(this.repo, this.writableRoot(p), p);
        line('rebuilt.');
        out.rebuilt.push(name);
      } catch (error) {
        if (ctx.signal?.aborted || (options.background && error instanceof JobIssue && error.failureCode === 'inputs-changed')) throw error;
        const message = (error as Error).message;
        line(`Rebuild failed: ${message}`);
        out.failed.push({ name, error: message });
      }
    }
    const failed = out.failed.length ? `; failed: ${out.failed.map(item => `${item.name} (${item.error})`).join(', ')}` : '';
    ctx.line(`Apps: ${out.rebuilt.length} rebuilt, ${out.current.length} current, ${out.failed.length} failed${failed}.`);
    return out;
  }

  /**
   * Workspace apps that need Rebuild, for the status bar's indicator: read in the background, at most once a minute.
   * A finished Rebuild, app Rebuild or Update marks the list stale (`stale`); the next status read then waits for a fresh
   * list, so the indicator clears as soon as the job ends instead of a minute later.
   */
  private appStatus = {
    apps: [] as { id: string; name: string; reasons: string[] }[],
    at: 0, reading: null as Promise<void> | null, stale: false, fresh: false, incomplete: false,
  };
  private async appsNeedingRebuild(): Promise<string[]> {
    const status = this.appStatus;
    // Filter the cached reasons only for display. Stop restores them immediately; explicit Rebuild still sees them all.
    const names = () => status.apps.filter(app => {
      const covered = this.runner.liveCoreFolders(app.id).map(copyDifference);
      return app.reasons.some(reason => !covered.includes(reason));
    }).map(app => app.name);
    // A read already under way began before the job ended: let it finish, then read again. Several callers can wait on it;
    // the first to wake starts the fresh read and the others then wait for that one, never answering with the old list.
    while (status.reading && status.stale) await status.reading.catch(() => {});
    // A fresh read under way (the first, or after a job) answers every caller that comes meanwhile, never the old list.
    if (status.reading && status.fresh) { await status.reading; return names(); }
    if (!status.reading && (status.stale || Date.now() - status.at > 60_000) && !this.jobs.active().length) {
      // The retry of a read that missed an app is awaited like one after a job: a poll must not answer with the old reason.
      const wait = status.stale || status.at === 0 || status.incomplete;
      let incomplete = false;
      status.stale = false; status.fresh = wait;
      status.reading = (async () => {
        const apps: typeof status.apps = [];
        for (const p of await this.workspaceApps()) if (p.manifest!.scripts?.build) {
          const reasons = await this.appRebuildReasons(p).catch(error => {
            if (!unreadableNow(error)) return [];
            incomplete = true;
            return status.apps.find(app => app.id === p.id)?.reasons ?? [];
          });
          if (reasons.length) apps.push({ id: p.id, name: p.manifest!.name || p.id, reasons });
        }
        status.apps = apps;
      })().catch(() => {}).finally(() => {
        // A read that missed an app keeps its last reasons and is read again after 5 s, not after the normal minute.
        status.incomplete = incomplete;
        status.at = incomplete ? Date.now() - 60_000 + 5_000 : Date.now(); status.reading = null; status.fresh = false;
      });
      // The first list, one marked stale by a finished job and the retry of an incomplete read are awaited; an ordinary periodic re-read answers with the last list.
      if (wait) await status.reading;
    }
    return names();
  }

  // ---- Background rebuilds -------------------------------------------------------------------------------------
  // While the panel is idle, a keeper rebuilds what its content checks report as not current (background-rebuild.ts).
  // The keeper reuses the preparation list and rebuildStaleApps; a person's action cancels its job instead of waiting.

  private keeper: BackgroundKeeper | null = null;
  /** The apps' folders as the last check saw them, so a changed path is credited to its app. */
  private backgroundAppDirs: string[] = [];
  private readonly backgroundNoted = new Set<string>();
  /** Preparation list entries and the watched areas whose change retries them after a failure. */
  private static readonly BACKGROUND_AREAS: Record<string, readonly string[]> = {
    'workspace-packages': ['workspace'], services: ['core', 'plugins', 'workspace'], native: ['core', 'plugins'],
  };
  /** A restart this recent already loaded the code a piece needs: another would only loop. */
  private static readonly BACKGROUND_RESTART_GAP_MS = 2 * 60_000;

  private backgroundSettingFile(): string {
    const testRun = process.env.XRB_TEST_RUN && process.env.XRB_TEST_ROOT;
    return path.join(testRun ? path.join(process.env.XRB_TEST_ROOT!, 'xrb-home') : originalXrbuildHome(), 'panel-background-rebuild.json');
  }
  private backgroundMarkerFile(): string { return `${this.backgroundSettingFile()}.restarted`; }

  /** Whether background rebuilds run, and whether the environment (not the saved setting) decides it. */
  backgroundRebuildState(): { enabled: boolean; forced: boolean } {
    const forced = /^(?:0|1|off|on|true|false|yes|no)$/i.test(process.env.XRB_BACKGROUND_REBUILD?.trim() ?? '');
    return { enabled: backgroundRebuildEnabled(readBackgroundRebuildSetting(this.backgroundSettingFile())), forced };
  }

  setBackgroundRebuild(enabled: boolean): { enabled: boolean; forced: boolean } {
    writeBackgroundRebuildSetting(this.backgroundSettingFile(), enabled);
    const state = this.backgroundRebuildState();
    if (state.enabled) this.startBackgroundRebuilds(); else this.stopBackgroundRebuilds();
    return state;
  }

  /** Starts watching and checks once; nothing happens while the setting (or a test run's default) is off. */
  startBackgroundRebuilds(): void {
    if (this.keeper || this.disposing || !this.backgroundRebuildState().enabled) return;
    const keeper = this.keeper = new BackgroundKeeper(this.keeperHost());
    keeper.watch(this.backgroundWatchRoots());
    keeper.schedule();
  }

  /** Tries again the pieces a background job failed on; false while the setting is off. */
  retryBackgroundRebuild(): boolean {
    if (!this.backgroundRebuildState().enabled) return false;
    if (this.keeper) this.keeper.retry(); else this.startBackgroundRebuilds();
    return true;
  }

  stopBackgroundRebuilds(): void {
    this.keeper?.close(); this.keeper = null;
    void this.jobs.cancelBackground();
  }

  /** Asks the keeper for a content check after its quiet time (a job, a run or an Update ended; a setting was saved). */
  scheduleBackgroundCheck(): void { this.keeper?.schedule(); }

  private personRequests = 0;
  /**
   * A person's request is under way until the returned function runs (once): the panel is not idle meanwhile, since the
   * request's own busy flag may not be set yet. Its end asks for a new check.
   */
  personRequestStarted(): () => void {
    this.personRequests++;
    let ended = false;
    return () => { if (ended) return; ended = true; this.personRequests--; this.scheduleBackgroundCheck(); };
  }

  /** A person's action starts: background work stops first, so no guard of the action ever sees it. */
  async yieldBackground(): Promise<void> {
    if (this.jobs.active().some(job => job.background)) await this.jobs.cancelBackground(15_000);
  }

  private backgroundWatchRoots(): WatchRoot[] {
    const core = () => 'core';
    const apps = (base: string) => (relative: string): string | null => {
      const file = path.join(base, ...relative.split('/'));
      const app = this.backgroundAppDirs.find(dir => file === dir || file.startsWith(dir + path.sep));
      if (app) return this.backgroundAppArea(app);
      return /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/.test(relative) ? 'workspace' : relative.startsWith('plugins/') ? 'plugins' : 'apps';
    };
    return [
      { dir: path.join(this.repo, 'native'), area: core }, { dir: path.join(this.repo, 'embedded'), area: core }, { dir: path.join(this.repo, 'packages'), area: core },
      { dir: this.workspace, area: apps(this.workspace) }, ...(this.projects !== this.workspace ? [{ dir: this.projects, area: apps(this.projects) }] : []),
    ];
  }
  private backgroundAppArea(dir: string): string { return `app:${path.relative(this.workspace, dir).split(path.sep).join('/')}`; }

  private async backgroundIdle(options: { ignoreActivation?: boolean } = {}): Promise<boolean> {
    return !this.backgroundBusy(options) && !await this.desktopSetup.isBusy();
  }

  /** Every idle condition that reads without waiting, so a job is admitted in the same turn it was last read. */
  /** `ignoreActivation`: the restart a waiting Update handoff stands for is the one being prepared, so it does not hold itself back. */
  private backgroundBusy(options: { ignoreActivation?: boolean } = {}): boolean {
    if (this.personRequests > 0) return true;
    if (this.disposing || this.quitPending || this.restartPending || this.restartPreparing || (this.pendingUpdateActivation && !options.ignoreActivation)) return true;
    if (this.appHoldsHost() || this.handSessions.busy || this.handSessions.preparing || this.captureOwner || this.savingHands) return true;
    if (this.jobs.active().some(job => !job.background) || this.updateQueued) return true;
    return !!(this.maintainingCache || this.changingPlugins || this.pluginConsumers || this.settingsWrites.size || this.extensions.busy
      || this.restartActivities().length || this.restartFileWrites.size || this.workspaceInstalls.size || this.pluginDiscoveryRunning());
  }

  private async backgroundStale(): Promise<Piece[]> {
    const pieces: Piece[] = [];
    const request: PanelPreparationRequest = { action: 'rebuild', native: true };
    const restarted = await fs.stat(this.backgroundMarkerFile()).then(stat => Date.now() - stat.mtimeMs < Panel.BACKGROUND_RESTART_GAP_MS, () => false);
    for (const item of await this.preparations.pending(request)) {
      const id = item.entry.id;
      if (!item.entry.preparedBy(request) || !(id in Panel.BACKGROUND_AREAS)) continue;
      if (restarted && id !== 'native') continue;
      // Missing build tools are the person's own action to report; the keeper skips the native step without a message.
      if (id === 'native' && !(await this.desktopSetup.deps.tools().then(tools => !!tools.cmake, () => false))) continue;
      pieces.push({ label: item.entry.label, key: id, areas: Panel.BACKGROUND_AREAS[id]! });
    }
    const apps = await this.workspaceApps();
    this.backgroundAppDirs = apps.map(p => p.dir);
    for (const p of apps) {
      if (!p.manifest!.scripts?.build) continue;
      const edited: string[] = [];
      let unchecked = false;
      const reasons = await this.appRebuildReasons(p, { keepEditedCopies: true, edited }).catch(error => {
        // An app that could not be read is neither current nor stale: it keeps its holds and is looked at again, and the other pieces go on.
        unchecked = unreadableNow(error);
        return [];
      });
      if (reasons.length || unchecked) { const area = this.backgroundAppArea(p.dir); pieces.push({ label: p.manifest!.name || p.id, key: area, areas: [area, 'core', 'workspace'], project: p.id, ...(unchecked ? { unchecked } : {}) }); }
      this.noteEditedCopies(p, edited);
    }
    return pieces;
  }

  /** One log line per app and edited copy: an automatic rebuild leaves it as it is. */
  private noteEditedCopies(p: Project, folders: readonly string[]): void {
    for (const folder of folders) {
      const key = `${p.id}\0${folder}`;
      if (this.backgroundNoted.has(key)) continue;
      this.backgroundNoted.add(key);
      this.activity.append({ source: 'panel', level: 'info', text: `${p.manifest?.name ?? p.id}: ${folder}/ has changes of its own and was left as it is. Rebuild replaces it and keeps a backup.` });
    }
  }

  private async rebuildInBackground(piece: Piece, options: { ignoreActivation?: boolean; recovery?: boolean } = {}): Promise<PieceOutcome> {
    let job: Job;
    // The staleness check took seconds: a person may have started something since idle was read.
    if (this.backgroundBusy(options)) return { state: 'refused' };
    try {
      const background = { background: true };
      if (piece.project) {
        const id = piece.project;
        job = this.admitJob({ action: 'browser' }, undefined, 'web-build', id, `Background: build ${piece.label}`, async ctx => {
          const result = await this.rebuildStaleApps(ctx, { only: id, background: true });
          if (result.failed.length) throw new Error(result.failed.map(item => item.error).join('; '));
          return result;
        }, null, null, null, background);
      } else {
        job = this.admitJob({ action: 'rebuild', native: true, recovery: options.recovery ? 'missing-copy' : 'automatic' }, [piece.key], 'host-rebuild', null, `Background: ${piece.label}`, async () => ({}), null, null, null, background);
      }
    } catch { return { state: 'refused' }; }
    this.activity.append({ source: 'panel', text: `Background rebuild started: ${piece.label}.` });
    const done = await this.jobs.wait(job);
    if (done.superseded) return { state: 'superseded' };
    if (done.state === 'done' && (done.result as { deferred?: string[] } | null)?.deferred?.length) return { state: 'refused' };
    if (done.state === 'failed') this.activity.append({ source: 'panel', level: 'warn', text: `Background rebuild of ${piece.label} failed: ${done.error ?? 'unknown error'}. It is tried again when its inputs change, or by Rebuild.` });
    else if (done.state === 'done') this.activity.append({ source: 'panel', text: `Background rebuild finished: ${piece.label}.` });
    if (done.state === 'done' && (done.result as { restartRequired?: boolean } | null)?.restartRequired) { this.restartOwed = true; await this.startOwedRestart(); }
    return { state: done.state === 'done' ? 'done' : done.state === 'failed' ? 'failed' : 'cancelled', ...(done.cancelledByPerson ? { held: true } : {}) };
  }

  /** A background job changed plugin code the running panel has not loaded: the quiet restart is owed until the panel is idle. */
  private restartOwed = false;
  /** An in-place rebuild reports no restart: newer panel server code is only seen by comparing its sources with this process's start. Plugin services are judged by their own swap, so they never count here. */
  private panelCodeOutdated(): boolean {
    return panelFreshness(panelSourceRoots(this.repo, this.workspace, []), this.startedMs).outdated;
  }
  /** Set for a restart that completes a missing-copy recovery or handoff: a waiting Update is what it satisfies; cleared when that restart starts or is dropped. */
  private restartIgnoresActivation = false;
  private owedRetry: NodeJS.Timeout | null = null;
  /** An owed restart or recovery that found the panel busy is tried again by itself, also when the background keeper is off. */
  private scheduleOwedRetry(delayMs = 15_000): void {
    if (this.owedRetry || this.disposing) return;
    this.owedRetry = setTimeout(() => {
      this.owedRetry = null;
      if (this.coldRecoveryOwed) void this.recoverColdStart();
      if (this.recoveryOwed) void this.rebuildThenRestart();
      if (this.restartOwed) void this.startOwedRestart();
    }, delayMs);
    this.owedRetry.unref();
  }
  /** A finished Rebuild that left newer panel code owes the restart only once the components are ready too. */
  private async oweRestartWhenReady(): Promise<void> {
    if (!this.panelCodeOutdated()) return;
    if (!await this.componentsReady()) return;
    this.restartNeedsReadyCopy = true;
    this.restartOwed = true;
    await this.startOwedRestart();
  }
  /** The components a replacement panel would start from are installed and current: checked again whenever an owed restart is admitted. */
  private async componentsReady(): Promise<boolean> {
    return await this.copyReadiness() === 'ready';
  }
  private async copyReadiness(): Promise<'ready' | 'wait' | 'no'> {
    const state = await embeddedServiceReadiness(this.repo, this.workspace).catch(() => null);
    return state?.installed && !state.needsBuild ? 'ready' : state?.needsBuild && state.held ? 'wait' : 'no';
  }
  /** Set when the restart needs a ready copy at admission: newer panel code or a recovery handoff. */
  private restartNeedsReadyCopy = false;
  private async startOwedRestart(): Promise<void> {
    const options = { ignoreActivation: this.restartIgnoresActivation };
    if (!this.restartOwed) return;
    if (!await this.backgroundIdle(options)) { this.scheduleOwedRetry(); return; }
    this.restartOwed = false;
    await fs.mkdir(path.dirname(this.backgroundMarkerFile()), { recursive: true }).catch(() => {});
    // The last activity read comes after every await, desktop setup and readiness included, and right before the restart: a person who started something meanwhile keeps the restart owed.
    // Readiness is read first: the shared desktop setup lock and the local activity are read after its I/O.
    if (this.restartNeedsReadyCopy) {
      // A pending Update is satisfied by recovery (ignoreActivation); a panel-code restart also needs that code to still be newer.
      const ready = (options.ignoreActivation || this.panelCodeOutdated()) ? await this.copyReadiness() : 'no';
      // Another producer's live lock only postpones the restart: the debt waits for its copy.
      if (ready === 'wait') { this.restartOwed = true; this.scheduleOwedRetry(); return; }
      if (ready === 'no') { this.restartNeedsReadyCopy = false; this.restartIgnoresActivation = false; return; }
    }
    const desktopBusy = await this.desktopSetup.isBusy();
    if (desktopBusy || this.backgroundBusy(options)) { this.restartOwed = true; this.scheduleOwedRetry(); return; }
    // The cooldown marks a restart that is really starting; a refused one must not hold back the rebuild it still needs.
    try { writeFileSync(this.backgroundMarkerFile(), String(Date.now())); } catch { /* the marker only damps repeats */ }
    this.restartIgnoresActivation = false; this.restartNeedsReadyCopy = false;
    this.activity.append({ source: 'panel', text: 'Background rebuild: the panel restarts to load the changed code.' });
    this.beginRestart();
  }

  private keeperHost(): KeeperHost {
    return {
      enabled: () => this.backgroundRebuildState().enabled,
      // The busy retry reaches an owed restart too: a piece the memo settled would otherwise never come back for it.
      idle: async () => {
        if (this.recoveryOwed && await this.backgroundIdle({ ignoreActivation: true })) { void this.rebuildThenRestart(); return false; }
        if (!await this.backgroundIdle()) return false;
        if (!this.restartOwed) return true;
        await this.startOwedRestart();
        return false;
      },
      stale: () => this.backgroundStale(),
      rebuild: piece => this.rebuildInBackground(piece),
      log: line => log(line),
    };
  }

  /**
   * A workspace app's copies of the core runtime and component libraries (core-copies.ts): Rebuild brings every copy
   * that differs to this core's version; a copy with the app's own changes is kept as a timestamped backup beside it.
   */
  private async refreshAppCoreCopies(p: Project, ctx: JobContext, options: { keepEdited?: boolean } = {}) {
    if (p.workingRoot || p.origin === 'bundled') return { refreshed: [], dependenciesChanged: false, backups: [] };
    assertEditableProject(this.repo, this.projects, p);
    const result = await refreshCoreCopies(this.repo, this.writableRoot(p), p, (line) => ctx.line(line), options);
    if (result.dependenciesChanged) ctx.line('The refreshed copies declare different dependencies; the package lock is updated by this install.');
    return result;
  }

  /**
   * An embedded project's dev server follows the core runtime live: its working generation vendors the runtime as
   * RUNTIME_PACKAGE, and that copy is mirrored from the core while the dev server runs. Custom projects (their own
   * runtime/ copy) and projects without a vendored runtime get nothing.
   */
  liveRuntime(p: Project): Promise<{ source: string; target: string } | undefined> {
    return liveRuntimeFor(this.repo, p.workingRoot);
  }

  /** Environment of an app script: the core source tree supplying its SDK. */
  appEnv(): Record<string, string> {
    return { XRB_CORE: this.repo, XRB_PLUGIN_API: pluginApiPath(this.repo) };
  }

  /**
   * Installs the package root when its package graph changed. `refresh` installs anyway: pnpm then copies local
   * file: dependencies again, whose replaced or added files the package.json fingerprint cannot see.
   */
  private async ensurePackageRoot(root: string, ctx: Pick<JobContext, 'run' | 'line' | 'jobId'>, refresh = false, unfrozen = false): Promise<void> {
    if (!refresh && await packageGraphReady(root)) return;
    if (!await fs.access(path.join(root, 'package.json')).then(() => true, () => false)) return;
    const hasLock = await fs.access(path.join(root, 'pnpm-lock.yaml')).then(() => true, () => false);
    // A refreshed core copy that declares different dependencies needs its lock entries updated.
    const lockMode = this.bootstrapPackageLock || unfrozen ? '--no-frozen-lockfile' : '--frozen-lockfile';
    const install = async () => {
      ctx.line(`${this.bootstrapPackageLock && !hasLock ? 'initializing package lock and installing packages' : 'installing packages'} (corepack pnpm install in ${root})`);
      await ctx.run('cmd.exe', ['/d', '/s', '/c', `corepack pnpm install ${lockMode}`], { cwd: root });
      await writePackageGraphStamp(root);
    };
    if (path.relative(this.workspace, root) !== '') return install();
    this.refuseRestartFileWrite();
    const active = { jobId: ctx.jobId, done: Promise.resolve().then(install) };
    this.workspaceInstalls.add(active);
    try { await active.done; } finally { this.workspaceInstalls.delete(active); }
  }

  /** Installs the project repository with its pinned pnpm version when it has never been installed. */
  async ensureInstalled(ctx: Pick<JobContext, 'run' | 'line' | 'jobId'>, refresh = false, unfrozen = false): Promise<void> {
    await this.ensurePackageRoot(this.projects, ctx, refresh, unfrozen);
  }

  /** Sets up a managed workspace tool without accepting a command from tool metadata. */
  async prepareManagedTools(): Promise<void> {
    if (await packageGraphReady(this.workspace)) return;
    if (!await fs.access(path.join(this.workspace, 'package.json')).then(() => true, () => false)) return;
    const job = this.startJob('tool-setup', null, 'Set up workspace tools', (ctx) => this.ensurePackageRoot(this.workspace, ctx));
    const done = await this.jobs.wait(job);
    if (done.state === 'failed') throw new Error(done.error ?? 'Workspace tool setup failed');
  }

  /** Built plugins by the name they report (`app-host --list-plugins`) -> the folder holding their files. */
  async pluginDirs(): Promise<Record<string, string>> {
    const list = await this.nativeProviders(this.repo, this.workspace, false);
    if (list.unsafe) throw new HttpError(409, list.error ?? 'Native provider discovery is unsafe');
    return Object.fromEntries(list.providers.filter((p) => !p.builtin && p.path).map((p) => [p.name, path.dirname(p.path!)]));
  }

  /** Selected plugins the host does not find (not built in the workspace). */
  async missingPlugins(names: string[]): Promise<string[]> {
    const dirs = await this.pluginDirs();
    return names.filter((n) => !dirs[n]);
  }

  /** All workspace plugins, including disabled and packager-only plugins. */
  async managedPlugins(view = this.presentedView()) {
    const shownPackagers = view.packagers, shownPublishers = view.publishers;
    const live = await resolvePluginCatalog(this.workspace, this.repo, true), catalog = await this.listedCatalog(true, live, view), prefs = catalog.prefs;
    const providers = await this.nativeProviders(this.repo, this.workspace, false);
    const presentation = await this.nativeProviders(this.repo, this.workspace, true);
    const freshness = (await resolvedHostFreshness(this.repo, this.workspace)).plugins;
    // Selecting an origin checks this against the live sources, so it is taken from them.
    const sourceRevision = await this.pluginSourceRevision(live);
    const plugins = await Promise.all(catalog.plugins.map(async (plugin) => {
      const meta = plugin.meta;
      if (meta.hidden) return null;
      const selected = catalog.selected.some(item => item.key === plugin.key);
      let problem = selected ? plugin.nativeProblem : 'Plugin origin is conflicting or not selected';
      const id = plugin.origin === 'workspace' && !catalog.plugins.some(item => item.id === plugin.id && item.origin !== plugin.origin) ? plugin.id : plugin.key;
      const listed = pluginEnabled(plugin, prefs) ? providers : presentation;
      const ownProviders = listed.providers.filter((p) => p.path && pluginOwnsPath(plugin, p.path));
      const presentedProviders = ownProviders.map((provider) => {
        const presentedName = meta.panelProviderNames?.[provider.name] ?? provider.name;
        return { name: presentedName, role: provider.role, version: provider.version, ...(presentedName !== provider.name ? { runtimeName: provider.name } : {}),
          ...(meta.panelHiddenProviders?.includes(provider.name) ? { hidden: true } : {}) };
      });
      const native = freshness.filter((p) => p.key === plugin.key);
      problem ??= native.find(p => p.problem)?.problem ?? null;
      if (pluginEnabled(plugin, prefs) && providers.blockedBins?.includes(plugin.binaryRoot)) problem ??= 'Native provider conflict or invalid DLL; see provider diagnostics';
      const packages = await Promise.all((await pluginPackageDirs(plugin)).map(async (dir) => {
        const decl = await fs.readFile(path.join(pluginDeclarationDir(plugin, dir), 'package.json'), 'utf8').catch(() => '{}');
        try { return JSON.parse(decl); } catch { return null; }
      }));
      const packager = packages.find(pkg => pkg?.xrBuild?.packager !== undefined);
      const isPackager = !!packager;
      const ownPublishers = shownPublishers.found.filter(item => item.plugin?.key === plugin.key);
      const publisher = ownPublishers[0]?.publisher;
      // Identity for presentation can also be declared as package data; never import a disabled publisher for its icon.
      const publisherNames = [...new Set([...ownPublishers.map(item => item.publisher.name), ...packages.flatMap(pkg => {
        const config = pkg?.xrBuild;
        return Array.isArray(config?.publishers) ? config.publishers.map((item: { name?: string }) => item?.name)
          : typeof config?.publisher === 'string' ? [config.publisherName] : [];
      })].filter((name): name is string => typeof name === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(name)))];
      const loadedPackager = shownPackagers.found.find(item => item.plugin?.key === plugin.key);
      const packagerLabel = loadedPackager?.packager.label;
      const declaredPackager = packager?.xrBuild?.packagerName;
      const packagerName = loadedPackager?.packager.name ?? (typeof declaredPackager === 'string' ? declaredPackager
        : !isPackager ? null
        : ['station', 'platform-station'].includes(plugin.id) ? 'station'
        : plugin.key === 'bundled:platform-headset' ? 'headset' : null);
      const enabled = selected && pluginEnabled(plugin, prefs), built = !native.length || native.every(p => p.built && !p.outdated);
      const values = effectiveSettings(meta.settings ?? [], pluginPreferenceValues(plugin, prefs));
      const panelPart = !!meta.exports?.['panel-extension'];
      const publisherPart = packages.some(pkg => {
        const config = pkg?.xrBuild;
        return config?.publisher !== undefined || config?.publishers !== undefined && (!Array.isArray(config.publishers) || !config.publishers.length || config.publishers.some((item: any) => !item?.setting || values[item.setting] !== false));
      });
      const needsService = panelPart || isPackager || publisherPart;
      const unavailable = panelPart && !view.extensions.has(plugin.key) || isPackager && !loadedPackager || publisherPart && !publisher;
      const restart = unavailable && ((panelPart && view.extensions.needsRestart(plugin.key)) || view.status.recovery === 'restart');
      const availability = enabled && !problem && built && needsService ? unavailable
        ? { state: 'unavailable' as const, recovery: restart ? 'restart' as const : null, reason: restart ? 'Restart the panel to use this plugin.' : 'Reconnecting.' }
        : { state: 'ready' as const } : undefined;
      const name = meta.name ?? presentedProviders[0]?.name ?? (isPackager ? plugin.id.replace(/^platform-/, '') : plugin.id);
      const derivedType = publisher ? 'publisher' : ownProviders[0]?.role ?? (isPackager ? 'platform' : 'plugin');
      return {
        id, key: plugin.key, logicalId: plugin.id.toLowerCase(), origin: plugin.origin, readOnly: plugin.readOnly, selected,
        sourceRevision, selectedOrigin: Object.hasOwn(prefs.origins ?? {}, plugin.id.toLowerCase()) ? prefs.origins![plugin.id.toLowerCase()] : null,
        availableOrigins: [...new Set(catalog.plugins.filter(item => item.id.toLowerCase() === plugin.id.toLowerCase()).map(item => item.origin))], name, title: meta.title ?? meta.name ?? packagerLabel ?? publisher?.label ?? name, type: meta.handMesh ? 'hand mesh' : meta.type ?? derivedType,
        label: packagerLabel ?? publisher?.label,
        description: meta.description ?? ownProviders[0]?.description ?? (typeof packager?.description === 'string' ? packager.description : ''),
        settingsDescription: meta.settingsDescription ?? '',
        version: meta.version ?? null,
        enabled, ...(availability ? { availability } : {}), icon: await pluginIcon(plugin.workspaceRoot, plugin.id).catch(() => null) ? `/api/plugins/manage/${encodeURIComponent(id)}/icon` : null,
        glyph: meta.glyph ?? null, glyphDetail: meta.glyphDetail === true, providesHands: !!meta.handProviders?.length,
        inputRecordingReader: !!meta.exports?.['input-recording-reader'],
        problem, providers: presentedProviders,
        debugTopics: meta.debugTopics, warnings: meta.debugWarnings ?? [],
        packager: isPackager, packagerName, publisherNames, built,
        schemaRevision: schemaRevision(meta),
        settings: meta.settings?.map(field => field.inUse ? { ...field, inUseText: this.settingsInUse.get(`${plugin.key}\u0000${field.key}`) ?? null } : field), values,
        ...await this.pluginConfigView(plugin),
        // Per enabling setting: whether the publisher it turns on still needs configuration.
        // A publisher without an enabling setting is listed under '' (the plugin's general configuration).
        // Prerequisite and sign-in come from discovery; `publisher` names the target of Install, Sign in and Sign out.
        destinationStatus: Object.fromEntries(ownPublishers.map(item => {
          const problem = publisherUnconfigured(item.publisher);
          return [item.setting ?? '', { ...(problem ? { configured: false, problem } : { configured: true, origin: item.publisher.origin }), publisher: item.publisher.name,
            ...(item.setup ? { setup: item.setup } : {}), ...(item.account ? { account: item.account } : item.publisher.account ? { account: null } : {}) }];
        })),
        panelSettings: meta.panelSettings, panelValues: effectiveSettings(meta.panelSettings ?? [], pluginPreferenceValues(plugin, prefs, 'panelSettings')),
        samples: (meta.panelSamples ?? []).map(({ id: sampleId, name: sampleName, kind, description }) => ({ id: sampleId, name: sampleName, kind, description })),
        dir: `${plugin.origin === 'bundled' ? 'embedded/' : ''}plugins/${plugin.id}`,
      };
    }));
    return plugins.filter((plugin) => plugin !== null);
  }

  async setupDesktop(body: { action?: unknown; revision?: unknown; confirm?: unknown }): Promise<Job> {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['action', 'revision', 'confirm'].includes(key))
      || body.confirm !== true || typeof body.action !== 'string' || !['toolchain', 'native-deps'].includes(body.action)) throw new HttpError(400, 'Confirm a supported desktop setup action before installing');
    const requireIdle = () => {
      this.refuseCaptureConflict();
      if (this.handSessions.busy || this.restartPending || this.changingPlugins || this.pluginConsumers || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.jobs.active().length || this.settingsWrites.size)
        throw new HttpError(409, 'Stop apps/jobs and wait for preparation before desktop setup');
    };
    requireIdle();
    const status = await this.desktopSetup.check();
    requireIdle();
    if (body.revision !== status.revision || status.busy) throw new HttpError(409, 'Desktop setup changed or is busy; refresh the checklist');
    if (!status.supported || !status.steps.some(step => step.action === body.action && step.state === 'missing')) throw new HttpError(409, 'This desktop setup step is unavailable or already ready');
    const job = this.startJob('desktop-setup', null, body.action === 'toolchain' ? 'Install desktop build tools' : 'Install core native libraries', ctx => this.desktopSetup.install(body.action, body.revision, body.confirm, ctx));
    job.setupAction = body.action === 'toolchain' ? 'toolchain' : 'native-deps';
    publishCancelState(job);
    return job;
  }

  cleanupWorkingCache(project: Project | undefined, body: Parameters<typeof cleanWorkingCache>[1]): Job {
    this.refuseCaptureConflict();
    if (this.handSessions.busy || this.maintainingCache || this.changingPlugins || this.pluginConsumers || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.jobs.active().length || this.settingsWrites.size)
      throw new HttpError(409, 'Stop apps/jobs and wait for preparation before cache maintenance');
    return this.startJob('cache-cleanup', project?.id ?? null, 'Remove reviewed working cache', async ctx => {
      this.markWarmActivity('cache'); this.maintainingCache = true;
      try { return await cleanWorkingCache({ core: this.repo, workspace: this.workspace, project }, body, ctx.signal); }
      finally { this.maintainingCache = false; }
    });
  }

  setupBundledServices(): Job {
    this.refuseCaptureConflict();
    if (this.handSessions.busy || this.changingPlugins || this.pluginConsumers || this.preparingNativeRun || this.preparingPreview || this.runner.busy || this.jobs.active().length || this.settingsWrites.size)
      throw new HttpError(409, 'Stop apps/jobs and wait for preparation before setting up bundled services');
    // Setup is the explicit recovery path for a failed/stale installed service snapshot.
    this.refuseRestartFileWrite();
    this.servicesPending = false;
    return this.startJob('tool-setup', null, 'Set up bundled services', async ctx => {
      this.markWarmActivity('plugin-change'); this.changingPlugins = true;
      try {
        const result = await setupEmbeddedServices(this.repo, this.workspace, ctx);
        await this.refreshPluginServices();
        this.hub.send('plugins-changed', {}); this.hub.send('projects-changed', {});
        return result;
      } catch (error) {
        // The failure stays in this job's result. List health comes from the next verified discovery, which still lists the
        // intact copy and reports a missing one itself; a global problem here would hide a copy that works.
        if (!ctx.signal?.aborted) { this.servicesPending = true; this.servicesOutdated ??= OUTDATED_COMPONENTS; this.servicesCheckedMs = 0; }
        throw error;
      } finally { this.changingPlugins = false; }
    });
  }

  async selectPluginSource(reference: string, origin: unknown, revision: unknown): Promise<void> {
    if (origin !== 'bundled' && origin !== 'workspace') throw new HttpError(400, 'Select bundled or workspace origin');
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) throw new HttpError(409, 'Reload plugin sources before selecting an origin');
    await this.withPluginMutation(async check => {
      let expected: string | undefined;
      await updatePluginPrefs(this.workspace, async prefs => {
        const catalog = await resolvePluginCatalog(this.workspace, this.repo, true);
        if (revision !== await this.pluginSourceRevision(catalog)) throw new HttpError(409, 'Plugin sources or preferences changed; reload before selecting an origin');
        const plugin = pluginByReference(catalog, reference);
        if (!plugin) throw new HttpError(404, 'Plugin source is unavailable or ambiguous');
        const id = plugin.id.toLowerCase();
        prefs.origins = { ...prefs.origins, [id]: origin };
        const candidate = await resolvePluginCatalog(this.workspace, this.repo, true, prefs);
        if (!candidate.selected.some(item => item.id.toLowerCase() === id && item.origin === origin)) throw new HttpError(409, 'The selected plugin origin is missing, invalid or ambiguous');
        expected = await this.catalogFingerprint(candidate);
      }, this.repo, () => this.refreshPluginServices(expected), check);
      this.hub.send('plugins-changed', { reference }); this.hub.send('projects-changed', {});
    });
  }

  private async acceptExplicitServiceLoad(): Promise<void> {
    const snapshot = await pluginDiscoverySnapshot(this.repo, this.workspace);
    if (snapshot.problem || this.codeChanged(snapshot)) {
      this.servicesPending = true; this.servicesNeedRestart = !snapshot.problem; this.servicesProblem = snapshot.problem ?? 'Plugin module code or dependencies changed; restart the panel'; return;
    }
    this.servicesRevision = snapshot.revision; this.servicesPending = !!snapshot.outdated; this.servicesOutdated = snapshot.outdated ? OUTDATED_COMPONENTS : null; this.servicesRuntime = snapshot.runtime ?? null; this.servicesNeedRestart = false; this.servicesProblem = null; this.listsLoaded();
    this.rememberPluginCode(snapshot); this.servicesCheckedMs = Date.now();
  }

  /** Finds the packager plugins; problems are logged, never fatal. */
  async loadPackagers(): Promise<void> {
    this.packagers = await discoverPackagers(this.repo, this.workspace);
    await this.acceptExplicitServiceLoad();
    for (const f of this.packagers.found) log(`[panel] packager ${f.packager.name} from ${f.dir}`);
    for (const problem of this.packagers.problems) log(`[panel] packager problem: ${problem}`);
  }

  async loadPublishers(): Promise<void> {
    this.publishers = await discoverPublishers(this.workspace, this.repo);
    await this.acceptExplicitServiceLoad();
    for (const f of this.publishers.found) log(`[panel] publisher ${f.publisher.name} from ${f.dir}`);
    for (const problem of this.publishers.problems) log(`[panel] publisher not loaded: ${problem}`);
  }

  /** Whether panel server code or a loaded packager or publisher changed after this process started. */
  panelFreshness(): PanelFreshness {
    if (this.freshness && Date.now() - this.freshness.checkedMs < this.freshnessMaxAgeMs) return this.freshness.value;
    // A service loaded from an application component generation is judged by that generation from its load on.
    const pluginDirs = [...this.packagers.found, ...this.publishers.found].map((f) => f.loaded?.dir ? { dir: f.loaded.dir, sinceMs: this.serviceLoadedMs.get(f) ?? this.startedMs } : f.dir);
    const value = panelFreshness(panelSourceRoots(this.repo, this.workspace, pluginDirs), this.startedMs);
    this.freshness = { value, checkedMs: Date.now() };
    return value;
  }

  publicationErrors(m: Manifest): FieldError[] {
    const publication = m.publication;
    if (!publication || !publicationTargetOf(m)) return [];
    const found = publisherFor(this.publishers, publication.publisher);
    if (!found) return [];
    return found.publisher.validate(publicationIdentity(publication)).map((error) => ({ field: `publication.${error.field}`, message: error.message }));
  }

  async publicationOf(m: Manifest | null, cachedOnly = false): Promise<{ available: boolean; publishers: Array<{ name: string; label?: string; origin: string; routePrefix?: string; releases: boolean; configured: boolean; configurationProblem?: string; settingsModule?: string }>; status: PublisherStatus | null; releases: PublicationReleases | null; reason: string | null }> {
    const list = this.shownPublishers.found.map(({ publisher, plugin }) => {
      const unconfigured = publisherUnconfigured(publisher);
      // An unconfigured destination's origin is a placeholder: never present it as a destination.
      return { name: publisher.name, label: publisher.label, origin: unconfigured ? '' : publisher.origin, routePrefix: publisher.routePrefix, releases: !!publisher.releases && !unconfigured,
        configured: !unconfigured, ...(unconfigured ? { configurationProblem: unconfigured } : {}), ...(plugin ? { settingsModule: plugin.key } : {}) };
    });
    if (m && !publicationTargetOf(m)) return { available: false, publishers: list, status: null, releases: null, reason: 'publication is available only for app projects' };
    if (!m?.publication) return { available: false, publishers: list, status: null, releases: null, reason: 'publication is not configured' };
    const found = publisherFor(this.shownPublishers, m.publication.publisher);
    if (!found) return { available: false, publishers: list, status: null, releases: null, reason: `publisher "${m.publication.publisher}" is unavailable` };
    const unconfigured = publisherUnconfigured(found.publisher);
    if (unconfigured) return { available: false, publishers: list, status: null, releases: null, reason: unconfigured };
    const identity = publicationIdentity(m.publication);
    const status = await this.cachedStatus(found.publisher, identity, cachedOnly || !!this.swapView);
    return { available: true, publishers: list, status, releases: this.releasesOf(found.publisher, identity, m.publication), reason: null };
  }

  /** Release support of the selected publisher: the last known catalog and the suggested or drafted next version. */
  private releasesOf(publisher: Publisher, identity: PublicationIdentity, publication: PublicationConfig): PublicationReleases | null {
    if (!publisher.releases) return null;
    const entry = this.publicationStatuses.get(`${publisher.name}\n${identity.id}\n${identity.slug}`);
    const catalog = entry?.catalog ?? null;
    const suggested = suggestedVersion(catalog?.releases.map((r) => r.version) ?? []);
    const draft = publication.versions?.[publisher.name];
    const top = catalog ? highestVersion(catalog.releases.map((r) => r.version)) : null;
    // A draft at or below the highest retained version was published (or superseded): suggest the next patch instead.
    const nextVersion = draft && !versionProblem(draft) && (!top || compareReleaseVersions(draft, top) > 0) ? draft : suggested;
    return { supported: true, catalog, error: entry?.catalogError ?? null, nextVersion, suggestedVersion: suggested };
  }

  async publicationDestinationsOf(m: Manifest | null, cachedOnly = false): Promise<Record<string, { slug: string; status: PublisherStatus; liveVersion: string | null }>> {
    if (!m?.publication || !publicationTargetOf(m)) return {};
    const publication = m.publication;
    // An unconfigured destination has no real route to check or show.
    return Object.fromEntries(await Promise.all(this.shownPublishers.found.filter(({ publisher }) => !publisherUnconfigured(publisher)).map(async ({ publisher }) => {
      const slug = publication.routes?.[publisher.name] ?? publication.slug;
      // Retiring publishers are only read from the cache: none of their callbacks run once the swap has begun.
      const status = await this.cachedStatus(publisher, { id: publication.id, slug }, cachedOnly || !!this.swapView);
      // The version live there, from the release list read with that status; null when the publisher keeps no versions,
      // the live deployment is a legacy one, or the list has not been read: never a guess.
      const catalog = this.publicationStatuses.get(`${publisher.name}
${publication.id}
${slug}`)?.catalog ?? null;
      const liveVersion = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId)?.version ?? null : null;
      return [publisher.name, { slug, status, liveVersion }];
    })));
  }

  /**
   * Names the publication statuses served now; it changes with every `publication-status` event, and with the panel
   * instance. A page opens its event stream only after its first reads, so a status refresh can end and be announced
   * before it connects: the page hands back the revision its project list was read at, and a different one means it
   * missed an announcement (see the `events` route).
   */
  get publicationStatusRevision(): string {
    return `${this.instanceId}:${this.publicationStatusChanges}`;
  }

  /**
   * Names the job list served now; it moves with every job change and line, and with the panel instance. A page can
   * open its event stream after its jobs read, and a dropped stream reconnects later still, so a job can change or write
   * a line that reaches no page: the page hands back the revision its jobs were read at (see the `events` route).
   */
  get jobsRevision(): string {
    return `${this.instanceId}:${this.jobs.revision}`;
  }

  /**
   * The jobs a page connecting now has not seen. `seen` is the jobsRevision of its job list: those that changed since,
   * whole. Empty (its jobs read has not answered: the read and the stream race) or another instance's (a restart): every
   * job, as the jobs read lists it, since none of them is known to be on the page.
   */
  missedJobs(seen: string): Job[] {
    const prefix = `${this.instanceId}:`;
    const revision = seen.startsWith(prefix) ? Number(seen.slice(prefix.length)) : NaN;
    return Number.isSafeInteger(revision) ? this.jobs.changedSince(revision) : this.jobs.list();
  }

  /**
   * A publication's status without waiting for its publisher: a status may read remote state (seconds per
   * project), which held the whole project list. Returns the last known status, or `checking` before the first
   * one; a missing or stale entry is read in the background and announced with `publication-status`.
   */
  private async cachedStatus(publisher: Publisher, identity: PublicationIdentity, cachedOnly = false): Promise<PublisherStatus> {
    const selectedUrl = publicationUrl(publisher, identity.slug);
    const key = `${publisher.name}\n${identity.id}\n${identity.slug}`;
    let entry = this.publicationStatuses.get(key);
    // A stale project view may show previously collected status, but may not start work in a stale publisher.
    if (cachedOnly) return entry?.status ?? { state: 'checking', selectedUrl };
    if (!entry) this.publicationStatuses.set(key, entry = { status: null, catalog: null, catalogError: null, checkedMs: 0, refresh: null, generation: 0 });
    if (!entry.refresh && Date.now() - entry.checkedMs >= this.publicationStatusMaxAgeMs) {
      const current = entry, generation = entry.generation;
      const status = publisher.status(identity).then((status) => {
        const deployedUrl = status.deployedUrl && secureAppAddress(status.deployedUrl) ? status.deployedUrl : undefined;
        return { ...status, selectedUrl, deployedUrl };
      }, (error: Error) => {
        log(`[panel] publisher ${publisher.name} status unavailable: ${error.message}`);
        return { state: 'unavailable' as const, selectedUrl, error: 'publisher status unavailable' };
      });
      // The catalog is read-only remote truth too; a malformed or failing catalog is reported, never invented.
      const catalog: Promise<{ catalog: PublisherReleaseCatalog | null; error: string | null }> = publisher.releases
        ? publisher.releases.catalog(identity).then((value) => ({ catalog: normalizeReleaseCatalog(value), error: null }), (error: Error) => {
          log(`[panel] publisher ${publisher.name} release catalog unavailable: ${error.message}`);
          return { catalog: null, error: `release history unavailable: ${error.message}` };
        })
        : Promise.resolve({ catalog: null, error: null });
      current.refresh = Promise.all([status, catalog]).then(([status, releases]) => {
        if (this.publicationStatuses.get(key) !== current) return;
        // A publication job ended while this read ran: what it read may be from before, so the next read starts afresh.
        if (current.generation !== generation) { Object.assign(current, { checkedMs: 0, refresh: null }); return; }
        const changed = JSON.stringify([status, releases]) !== JSON.stringify([current.status, { catalog: current.catalog, error: current.catalogError }]);
        Object.assign(current, { status, catalog: releases.catalog, catalogError: releases.error, checkedMs: Date.now(), refresh: null });
        if (changed) { this.publicationStatusChanges++; this.hub.send('publication-status', { publisher: publisher.name, id: identity.id }); }
      });
    }
    if (this.awaitPublicationStatus && entry.refresh) await entry.refresh;
    return entry.status ?? { state: 'checking', selectedUrl };
  }

  /**
   * Reads the project's publication status and release list afresh (Publish asks this before it shows its question), so a
   * decision is made on what is retained now, not on what the page last saw.
   */
  async refreshPublication(p: Project): Promise<void> {
    let target: ReturnType<Panel['publicationTarget']>;
    try { target = this.publicationTarget(p); } catch { return; }
    const key = `${target.publisher.name}
${target.identity.id}
${target.identity.slug}`;
    await this.publicationStatuses.get(key)?.refresh;
    const entry = this.publicationStatuses.get(key);
    if (entry) entry.checkedMs = 0;
    await this.cachedStatus(target.publisher, target.identity);
    await this.publicationStatuses.get(key)?.refresh;
  }

  /** A fresh catalog for a release decision: validation never trusts the cache or local intent. */
  private async freshCatalog(publisher: Publisher, identity: PublicationIdentity): Promise<PublisherReleaseCatalog> {
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    let catalog: PublisherReleaseCatalog;
    try { catalog = normalizeReleaseCatalog(await publisher.releases.catalog(identity)); }
    catch (error) { throw new HttpError(409, `release history unavailable: ${(error as Error).message}`); }
    const entry = this.publicationStatuses.get(`${publisher.name}\n${identity.id}\n${identity.slug}`);
    if (entry && !entry.refresh) Object.assign(entry, { catalog, catalogError: null });
    return catalog;
  }

  private publicationTarget(p: Project): { m: Manifest; publication: PublicationConfig; publisher: Publisher; identity: PublicationIdentity; snapshot: PublicationConfig } {
    const m = this.editableManifest(p), publication = m.publication;
    if (!publicationTargetOf(m) || !publication) throw new HttpError(409, 'publication is available only for configured app projects');
    const found = publisherFor(this.publishers, publication.publisher);
    if (!found) throw new HttpError(409, `publisher "${publication.publisher}" is unavailable`);
    const snapshot = { ...publication, routes: publication.routes ? { ...publication.routes } : undefined, versions: publication.versions ? { ...publication.versions } : undefined };
    return { m, publication, publisher: found.publisher, identity: publicationIdentity(publication), snapshot };
  }

  /** The launcher card the publisher records with this deployment: the manifest's presentation plus whether the build ships a 3D icon. */
  private async cardOf(p: Project, m: Manifest): Promise<PublicationCard> {
    const hasModel = await fs.access(path.join(this.entryOf(p, m), 'icon.js')).then(() => true, () => false);
    return publicationCard(m, hasModel);
  }

  /**
   * Publish (no deployment) or update (an owned route exists) the current source. A release-capable publisher needs a
   * stable version above its highest retained one; the decision (version, catalog revision) is captured now and
   * rechecked by the publisher before it mutates anything. Legacy publishers keep their unversioned publish.
   */
  async publish(p: Project, body: { version?: unknown; expectedRevision?: unknown } & RunAdmission = {}): Promise<Job> {
    return this.withPluginServices(async () => {
      // A destination that is not set up is the first thing to say, before the settings the request was made with are checked.
      const unconfigured = publisherUnconfigured(this.publicationTarget(p).publisher);
      if (unconfigured) throw new HttpError(409, unconfigured, { configuration: true });
      const admission = await this.admitDelivery(p, 'publish', body);
      return this.preparePublish(await this.prepareProject(p), body, admission);
    });
  }
  private async preparePublish(p: Project, body: { version?: unknown; expectedRevision?: unknown }, admission: DeliveryAdmission): Promise<Job> {
    const { m: own, publisher, identity, snapshot } = this.publicationTarget(p);
    // A destination that is not set up is refused whatever settings come with the request.
    const unconfigured = publisherUnconfigured(publisher);
    if (unconfigured) throw new HttpError(409, unconfigured, { configuration: true });
    const { settings, controllers } = admission;
    // Publish follows the Run platform, on a copy: the app's Build platform, route and saved choices stay as they are.
    const published = projectRunOperation(own, settings), headset = settings.platform === 'headset';
    const packager = headset ? packagerFor(this.packagers, published.platform ?? '')?.packager : undefined;
    if (headset && (!packager || targetOf(packager) !== 'webxr')) throw new HttpError(409, 'Headset (not available): its platform plugin cannot use a published app', { reason: 'platform-unavailable' });
    const m = headset ? published : own;
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const selection = await this.deliverySelection(published, settings);
    const build = async (ctx: JobContext) => {
      await this.runSettings.recheck(settings);
      for (const line of deliveryLines(admission)) ctx.line(line);
      await this.ensureBrowserBuild(p, m, ctx, true);
    };
    if (!publisher.releases) {
      if (body.version !== undefined) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
      return this.startJob('publication', p.id, `Build and publish (${publisher.name}): ${m.name}`, async (ctx) => {
        await build(ctx);
        return this.withPublicationInputs(ctx, p, published, selection, controllers, undefined, async app => publisher.publish({ app, publication: identity, card: await this.cardOf(p, m), log: ctx.line }));
      }, 'publish', snapshot);
    }
    const version = body.version;
    const problem = versionProblem(version);
    if (problem) throw new HttpError(400, `publication ${problem}`, { errors: [{ field: 'publication.version', message: problem }] });
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const catalog = await this.freshCatalog(publisher, identity);
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    const top = highestVersion(catalog.releases.map((r) => r.version));
    if (top && compareReleaseVersions(version as string, top) <= 0) throw new HttpError(409, `Version ${version} is not above ${top}, the highest published version`, { errors: [{ field: 'publication.version', message: `Choose a version above ${top}, the highest published one.` }], revision: catalog.revision });
    const deployed = catalog.liveReleaseId !== null || catalog.legacyLive || catalog.requestedReleaseId !== null;
    const operation = deployed ? 'update' : 'publish';
    const releases = publisher.releases;
    const release = { version: version as string, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Build and ${operation} ${version} (${publisher.name}): ${m.name}`, async (ctx) => {
      await build(ctx);
      return this.withPublicationInputs(ctx, p, published, selection, controllers, release.version, async app => this.retained(ctx, await releases.publish({ app, publication: identity, version: release.version, expectedRevision: release.expectedRevision, card: await this.cardOf(p, m), log: ctx.line })));
    }, operation, snapshot, release);
  }

  /** Make a retained release live: exact retained bytes at the canonical route, no rebuild, after confirmation. */
  async activate(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareActivate(await this.prepareProject(p), body));
  }
  private async prepareActivate(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    const { m, publisher, identity, snapshot } = this.publicationTarget(p);
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    const idProblem = releaseIdProblem(body.releaseId);
    if (idProblem) throw new HttpError(400, idProblem);
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const catalog = await this.freshCatalog(publisher, identity);
    const releaseId = body.releaseId as string;
    const target = catalog.releases.find((r) => r.releaseId === releaseId);
    if (!target) throw new HttpError(409, 'that release is not retained for this publication', { revision: catalog.revision });
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    if (catalog.liveReleaseId === releaseId) throw new HttpError(409, `${target.version ? `Version ${target.version}` : 'The legacy release'} is already live`, { alreadyLive: true, revision: catalog.revision });
    if (body.confirm !== true) throw new HttpError(409, 'making a release live requires confirmation', { needsConfirm: 'activate', revision: catalog.revision });
    const releases = publisher.releases;
    const release = { releaseId, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Make ${target.version ?? 'legacy release'} live (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      ctx.line(`Activating retained release ${target.version ?? 'legacy'} without rebuilding current source.`);
      return this.retained(ctx, await releases.activate({ publication: identity, releaseId: release.releaseId, expectedRevision: release.expectedRevision, card: await this.cardOf(p, m), log: ctx.line }));
    }, 'activate', snapshot, release);
  }

  /** Remove a retained release that is not live or requested, after confirmation: history shrinks, the live route is untouched. */
  async deleteRelease(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareDeleteRelease(await this.prepareProject(p), body));
  }
  private async prepareDeleteRelease(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    const { m, publisher, identity, snapshot } = this.publicationTarget(p);
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    const idProblem = releaseIdProblem(body.releaseId);
    if (idProblem) throw new HttpError(400, idProblem);
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const catalog = await this.freshCatalog(publisher, identity);
    const releaseId = body.releaseId as string;
    const target = catalog.releases.find((r) => r.releaseId === releaseId);
    if (!target) throw new HttpError(409, 'that release is not retained for this publication', { revision: catalog.revision });
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    const label = target.version ?? 'the legacy release';
    if (catalog.liveReleaseId === releaseId) throw new HttpError(409, `${label} is live; activate another version or unpublish before deleting it`, { live: true, revision: catalog.revision });
    if (catalog.requestedReleaseId === releaseId) throw new HttpError(409, `${label} is the requested deployment; activate another version or unpublish before deleting it`, { requested: true, revision: catalog.revision });
    if (body.confirm !== true) throw new HttpError(409, 'deleting a release requires confirmation', { needsConfirm: 'delete-release', revision: catalog.revision });
    const releases = publisher.releases;
    const release = { releaseId, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Delete ${label} (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      ctx.line(`Deleting retained release ${label}; the live route is not changed.`);
      return releases.delete({ publication: identity, releaseId: release.releaseId, expectedRevision: release.expectedRevision, log: ctx.line });
    }, 'delete-release', snapshot, release);
  }

  async unpublish(p: Project, body: { confirm?: boolean; publisher?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareUnpublish(await this.prepareProject(p), body));
  }
  private async prepareUnpublish(p: Project, body: { confirm?: boolean; publisher?: unknown }): Promise<Job> {
    if (!body.confirm) throw new HttpError(409, 'unpublish requires confirmation', { needsConfirm: 'unpublish' });
    if (body.publisher !== undefined && typeof body.publisher !== 'string') throw new HttpError(400, 'publisher must be a publisher name');
    const target = this.publicationTarget(p);
    const { m } = target;
    let { publisher, identity, snapshot } = target;
    // The Publish tab's Live list unpublishes from any publisher where the app is live, not only the selected one:
    // that publisher, at its own route for this app, as the Live list shows it.
    if (typeof body.publisher === 'string' && body.publisher !== target.publication.publisher) {
      const found = publisherFor(this.publishers, body.publisher);
      if (!found || publisherUnconfigured(found.publisher)) throw new HttpError(409, `publisher "${body.publisher}" is unavailable`);
      const slug = target.publication.routes?.[found.publisher.name] ?? target.publication.slug;
      publisher = found.publisher;
      identity = { id: target.publication.id, slug };
      snapshot = { ...snapshot, publisher: found.publisher.name, slug };
    }
    return this.startJob('publication', p.id, `Unpublish (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      return this.retained(ctx, await publisher.unpublish({ publication: identity, log: ctx.line }));
    }, 'unpublish', snapshot);
  }

  packagingOf(m: Manifest | null, metadataOnly = false): Packaging {
    const none = (platform: string, reason: string, channel = platform): Packaging => ({ available: false, platform, channel, packager: null, fields: [], errors: [], reason });
    if (!m) return none('', 'the manifest has errors');
    if (m.kind !== 'app') return none('', 'test projects are not packaged');
    const selectedPlatform = selectionOf(m).platform;
    const target = buildTargetOf(m);
    // Reads during a swap use the previous generation's descriptions; its callbacks never run (validation is skipped).
    const shown = this.shownPackagers, found = selectedPlatform
      ? packagerFor(shown, selectedPlatform)
      : shown.found.find((item) => item.packager.standalone && targetOf(item.packager) === target) ?? null;
    const platform = selectedPlatform || found?.packager.name || '';
    const channel = selectedPlatform || (target === 'host' && found?.packager.standalone ? 'desktop' : found?.packager.name ?? '');
    if (!found) return none(platform, selectedPlatform ? `no packager plugin for platform "${selectedPlatform}"` : 'the app has no standalone packager');
    if (targetOf(found.packager) !== target) return none(platform, `the "${platform}" packager builds for the ${TARGET_LABEL[targetOf(found.packager)]} target, the app is set to ${TARGET_LABEL[target]}`);
    const effectiveIdentity = packageIdentityOf(m, platform, found.packager.identityFields, publishedOnly(found.packager));
    const errors = metadataOnly || this.swapView ? [] : found.packager.validate(effectiveIdentity).map((e) => ({ field: `plugins.${platform}.${e.field}`, message: e.message }));
    return { available: true, platform, channel, packager: found.packager.name, setupSupported: !!found.packager.setup, fields: found.packager.identityFields, fullscreen: found.packager.fullscreen === true, ...(publishedOnly(found.packager) ? { publishedOnly: true } : {}), errors, reason: null };
  }

  /** An explicit save drops the obsolete Embed choice of each published-only platform (Headset); reads never write. */
  withoutObsoleteContentChoices(m: Manifest): Manifest {
    return withoutObsoleteEmbed(m, this.packagers.found.filter(({ packager }) => publishedOnly(packager)).map(({ packager }) => packager.name));
  }

  packagingChoicesOf(m: Manifest | null, metadataOnly = false): Record<string, Packaging> {
    if (!m || m.kind !== 'app') return {};
    const choices: Array<[BuildTarget, string]> = [['host', ''], ['webxr', ''], ...this.shownPackagers.found
      .filter(({ packager }) => !packager.standalone)
      .map(({ packager }): [BuildTarget, string] => [targetOf(packager), packager.name])];
    return Object.fromEntries(choices.map(([target, platform]) => {
      const manifest: Manifest = { ...m };
      if (target === 'webxr') manifest.target = 'webxr'; else delete manifest.target;
      if (platform) manifest.platform = platform; else delete manifest.platform;
      return [`${target}:${platform}`, this.packagingOf(manifest, metadataOnly)];
    }));
  }

  private selectedPackager(m: Manifest) {
    const packaging = this.packagingOf(m);
    if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
    return packagerFor(this.packagers, packaging.platform)!.packager;
  }

  /** The package tools of the platform the app builds for; a Build that is under way asks for the one it was accepted with (`m`). */
  async packageSetupStatus(p: Project, m?: Manifest): Promise<PackagerSetupStatus> {
    return this.withPluginServices(async () => { this.manifestOf(p); return this.checkPackageSetupStatus(m ?? await this.runSettings.deliveryManifest(p)); });
  }
  private async checkPackageSetupStatus(m: Manifest): Promise<PackagerSetupStatus> {
    const packaging = this.packagingOf(m);
    if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
    const packager = packagerFor(this.packagers, packaging.platform)!.packager;
    if (!packager.setupStatus) return { state: 'ready' };
    let status: unknown;
    try { status = await packager.setupStatus({ identity: Object.freeze(packageIdentityOf(m, packaging.platform, packager.identityFields, publishedOnly(packager))) }); }
    catch { return { state: 'unavailable', reason: 'Could not check packaging prerequisites. Try again later.' }; }
    if (!validSetupStatus(status)) return { state: 'unavailable', reason: 'Packager returned an invalid prerequisite status.' };
    // Only the documented fields reach the browser.
    const { state, reason, termsUrl, steps } = status;
    return { state, ...(reason !== undefined ? { reason } : {}), ...(termsUrl !== undefined ? { termsUrl } : {}),
      ...(steps ? { steps: steps.map(({ id, label, state: stepState, detail, installable, termsUrl: stepTerms }) => ({ id, label, state: stepState, ...(detail !== undefined ? { detail } : {}), ...(installable ? { installable } : {}), ...(stepTerms ? { termsUrl: stepTerms } : {}) })) } : {}) };
  }

  async packageSetup(p: Project, acceptTerms: boolean, step?: string): Promise<Job> {
    return this.withPluginServices(async () => this.preparePackageSetup(await this.prepareProject(p), acceptTerms, step));
  }
  private async preparePackageSetup(p: Project, acceptTerms: boolean, step?: string): Promise<Job> {
    this.editableManifest(p);
    const m = await this.runSettings.deliveryManifest(p), packager = this.selectedPackager(m);
    if (!packager.setup || !packager.setupStatus) throw new HttpError(409, 'this packager does not offer setup');
    const status = await this.packageSetupStatus(p, m);
    if (step !== undefined) {
      // One checklist step: only a missing step the packager marked installable, after its own license.
      const target = status.steps?.find(item => item.id === step);
      if (!target || !target.installable || target.state !== 'missing') throw new HttpError(409, 'this setup step cannot be installed now; refresh the checklist');
      if (target.termsUrl && !acceptTerms) throw new HttpError(409, 'accept the license before installing', { termsUrl: target.termsUrl });
      return this.startJob('packager-setup', p.id, `Install ${target.label} (${packager.name})`, async (ctx) => {
        // Cancel aborts the step's own processes (downloads, sdkmanager, npm, Gradle) through this signal.
        try { await packager.setup!({ log: ctx.line, acceptTerms, step, signal: ctx.signal }); }
        catch (error) { throwIfJobCancelled(ctx); throw error; }
        // Ask this packager directly: a step may change plugin configuration (toolchain switch), which marks plugin
        // discovery changed until running jobs end; the shared services gate would refuse this check from inside the job.
        const raw = await packager.setupStatus!();
        const after = validSetupStatus(raw) ? raw.steps?.find(item => item.id === step) : undefined;
        if (after?.state !== 'ready') throw new Error(`${target.label} is not ready after installing`);
        ctx.line(`${target.label} is ready.`);
        return { platform: packager.name, step };
      });
    }
    if (status.state !== 'setup-required') throw new HttpError(409, status.reason ?? `packager is ${status.state}; setup is not available`);
    if (status.termsUrl && !acceptTerms) throw new HttpError(409, 'acknowledge the packager terms before setup', { termsUrl: status.termsUrl });
    return this.startJob('packager-setup', p.id, `Set up package tools (${packager.name})`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      await packager.setup!({ log: ctx.line, acceptTerms });
      const ready = await this.packageSetupStatus(p, m);
      if (ready.state !== 'ready') throw new Error(ready.reason ?? 'packager prerequisites are not ready after setup');
      ctx.line('Package tools are ready. Build package is available.');
      return { platform: packager.name };
    });
  }

  /**
   * Source delivery is independent of any platform packager or publication identity. It runs with the app's Run settings,
   * exactly as Build packages them (deliveryInputs).
   */
  async sourceExport(p: Project, body: RunAdmission = {}): Promise<Job> {
    this.refuseIfBusy(p.id);
    return this.withPluginServices(async () => {
      const admission = await this.admitDelivery(p, 'export', body), { settings } = admission;
      p = await this.prepareProject(p);
      const own = this.editableManifest(p);
      if (own.kind !== 'app') throw new HttpError(409, 'Only apps can be exported');
      const { m, selection, plugins: runPlugins, config, controllers } = await this.deliveryInputs(own, admission);
      return this.startJob('source-export', p.id, `Export source: ${m.name}`, async ctx => {
        await this.checkEffectiveManifest(p);
        await this.runSettings.recheck(settings);
        await this.checkHandPackageSupport(settings);
        for (const line of deliveryLines(admission)) ctx.line(line);
        // Desktop: none; Browser's paired Build platform is Station.
        ctx.line(`Platform: ${selection.platform || 'none (Desktop)'}`);
        const hosted = buildTargetOf(m) !== 'webxr' && (selection.handPolicy === 'native' || selection.display !== 'desktop' || !!selection.platform || (selection.inputs ?? [selection.input]).some(input => !['', 'none', 'mouse', 'keyboard'].includes(input)));
        let native: import('./packagers.ts').PackagerBuildOptions | undefined;
        const out = path.join(this.workspace, 'builds', 'source'), workDir = path.join(this.workspace, 'build', 'source');
        if (hosted) {
          const fresh = await resolvedHostFreshness(this.repo, this.workspace);
          if (!fresh.exists || fresh.outdated) throw new HttpError(409, 'Rebuild the host and selected providers before exporting native source');
          const built = await this.pluginDirs();
          const plugins = [...new Set(runPlugins)];
          if (plugins.some(name => !built[name])) throw new HttpError(409, 'A selected provider is not built; rebuild the host first');
          const pluginDirs = Object.fromEntries(plugins.map(name => [name, built[name]]));
          const catalog = await resolvePluginCatalog(this.workspace, this.repo);
          const pluginPayloads: Record<string, { sourceRoot: string; dependencyRoot: string; owner: string }> = {};
          for (const name of plugins) {
            const owner = catalog.selected.find(plugin => pluginOwnsPath(plugin, built[name]));
            if (owner) pluginPayloads[name] = { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, owner: owner.key };
          }
          await this.ensureBrowserBuild(p, m, ctx);
          const entry = p.workingRoot ? (await effectiveProjectOutput(this.repo, this.workspace, p)).entry : this.entryOf(p, m);
          native = { debug: await this.deliveryDebug(settings), workspace: this.workspace, app: entry, runtimeDir: fresh.runtimeDir, plugins, pluginDirs, pluginPayloads, selection,
            handPolicy: selection.handPolicy, handCorrection: selection.handCorrection,
            handSelection: { presetId: selection.handPresetId, revision: selection.handRevision }, deliveryContext: 'desktop-export', config,
            mesh: selection.handPolicy === 'native' ? await meshPackageInput(this.repo, this.workspace, selection.handPostprocessing) : undefined,
            projectName: m.name, identity: {}, out, workDir, signal: ctx.signal, log: ctx.line };
        }
        if (native) await this.prepareFor(ctx, { action: 'package', delivery: packageDeliveryNeeds(native) }, DELIVERY_PREPARATIONS);
        // Named like the app's package: its package title, else the app name.
        const packageTitle = m.plugins?.[this.packagingOf(m).platform]?.title;
        const title = typeof packageTitle === 'string' && packageTitle.trim() ? packageTitle : m.name;
        const result = await this.withStage('source', ctx.line, stage => exportSource({ sourceDir: p.dir, dependencyRoot: p.workingRoot ?? this.projects, native, title, handPolicy: selection.handPolicy, handProfile: selection.handProfile, headsetInputs: selection.headsetInputs, ...renderDeliveryOptions(m), ...(controllers ? { controllerMapping: stampedControllerMapping(controllers) } : {}), log: ctx.line }, path.join(stage.root, 'inputs'), out, workDir));
        this.openInShell(out);
        return { zip: result.file, sizeBytes: result.sizeBytes };
      });
    });
  }

  /** Hand processing chosen for this delivery can be packaged; a web page never processes hands. */
  private async checkHandPackageSupport({ target, hands }: AdmittedRunSettings) {
    if (!target.startsWith('host:') || !hands) return;
    const catalog = await resolvePluginCatalog(this.workspace, this.repo);
    const support = handPackageSupport(hands.postprocessing, catalog.selected.flatMap(p => p.meta.handMesh ? [{ owner: p.key, id: p.meta.handMesh.id, declaration: p.meta.handMesh }] : []));
    const reason = support.reason;
    if (reason) throw new HttpError(409, reason);
  }

  /** The settings a delivery uses, taken once before it waits or prepares anything. */
  private async admitDelivery(p: Project, operation: 'publish' | 'build' | 'export' | 'headset-run', { settings, receipt }: RunAdmission): Promise<DeliveryAdmission> {
    const admitted = settings ?? await this.runSettings.capture(p, operation, receipt), own = this.manifestOf(p);
    // A page keeps its own bindings. A headset takes those its Run settings carry, else the app's own mapping on that headset.
    const m = operation === 'publish' && admitted.platform !== 'headset' ? own : projectRunOperation(own, admitted);
    const saved = admitted.platform === 'headset' ? (admitted.intent as PortableRunValuesByPlatform['headset']).controllers : undefined;
    const controllers = saved && buildTargetOf(m) === 'webxr'
      ? resolveRunControllerMapping(saved, admitted.choice.kind === 'preset' ? admitted.choice : { id: 'custom', name: 'Custom' }, m)
      : await this.appControllerMapping(m);
    return { settings: admitted, controllers: structuredClone(controllers) };
  }
  /** The admitted inputs as a delivery takes them. A headset uses its own WebXR hands, never a Hands preset or a desktop tracker. */
  private async deliverySelection(m: Manifest, settings: AdmittedRunSettings): Promise<ReturnType<typeof admittedSelection> & { headsetInputs?: XrInputs }> {
    const selection = admittedSelection(settings);
    if (settings.platform !== 'headset') return selection;
    const headsetInputs = headsetInputsOf(m), hands = resolveHeadsetInput(selectionOf(m).inputs ?? [], headsetInputs.hands, { providers: [webxrHandProvider()] });
    return { ...selection, input: hands.input, inputs: hands.inputs, platform: selectionOf(m).platform, handPolicy: hands.policy, headsetInputs };
  }
  /** The admitted Debug overlay with the files it needs offline; nothing when it is off or empty of layouts. */
  /** The Debug overlay shortcut changed: running apps read it again, and the running host listens for it. */
  debugShortcutChanged(): void {
    this.debugTools.sharedOptionsChanged();
    if (this.runner.state().phase !== 'running') return;
    void this.debugTools.shortcut().then(shortcut => this.runner.setDebugShortcut(shortcut),
      (error: Error) => log(`[debug] the running app keeps its overlay shortcut: ${error.message}`));
  }
  private async deliveryDebug({ debug }: AdmittedRunSettings) { return debug?.preset ? this.debugTools.portableConfig(debug, debug.preset) : undefined; }
  /**
   * What a package runs with, for Build and Export alike: the app with its admitted Run settings on a copy, the plugins they
   * need and the host configuration. The platform is the one Build makes from the Run platform; a screen of this machine never ships.
   */
  private async deliveryInputs(own: Manifest, { settings, controllers }: DeliveryAdmission) {
    // A delivery that waited finds here that something it was accepted with is gone.
    await this.runSettings.recheck(settings);
    const m = projectRunOperation(own, settings), packaging = this.packagingOf(m);
    const found = packaging.available ? packagerFor(this.packagers, packaging.platform)?.packager : undefined;
    const headset = buildTargetOf(m) === 'webxr', selection = await this.deliverySelection(m, settings);
    await this.requirePlatform(selection.platform);
    const plugins = headset ? [] : [...selection.inputs ?? [], selection.display, selection.platform].filter((n): n is string => !!n && !BUILTIN_PROVIDERS.has(n));
    const config = headset ? undefined : await this.runtimeConfig(m, selection);
    if (config && found?.standalone) delete config.plugins[packaging.platform];
    if (config) {
      // Only Desktop chooses how a native window opens; built from Browser, the platform keeps its own choice.
      const chosen = settings.platform === 'desktop' ? (settings.intent as PortableRunValuesByPlatform['desktop']).general?.fullscreen : undefined;
      const fullscreen = chosen ?? (settings.fullscreen || m.plugins?.[packaging.platform]?.fullscreen === 'true');
      const runtime = resolveRun({ operation: 'host-runtime', backend: 'package', display: selection.display, run: { fullscreen, flat: settings.flat }, forcedFullscreen: found?.fullscreen });
      const { managedMonitor: _screen, monitor: _index, ...desktop } = (config.plugins.desktop ?? {}) as Record<string, unknown>;
      if (selection.display === 'desktop') config.plugins.desktop = { ...desktop, fullscreen: runtime.desktopFullscreen };
      else if (config.plugins.desktop) config.plugins.desktop = desktop;
      Object.assign(config, runtime.config);
      // The app's cursor style and scale start the package as they start a run; unset, the packaged runtime's defaults.
      if (isCursorStyle(m.cursor)) Object.assign(config, { cursor: m.cursor });
      if (isCursorScale(m.cursorScale)) Object.assign(config, { cursorScale: m.cursorScale });
    }
    return { m, selection, plugins, config, packaging, controllers };
  }
  /** The Run declarations of the platforms discovered now: the built-ins and each available owner's checked one. */
  runRegistry(): RunRegistry { return runRegistryOf(this.shownPackagers.found); }
  async packageBuild(p: Project, body: { version?: string; confirm?: string[] } & RunAdmission): Promise<Job> {
    // During refresh the service catalogs are deliberately empty: refuse admission before inspecting project or publication
    // state, just as the other service consumers do. A host Rebuild running or queued is waited for in the queue instead.
    const waiting = this.jobs.active().some(job => job.kind === 'host-rebuild');
    if (!waiting && (this.changingPlugins || this.preparingRebuild)) throw this.servicesRefusal('Plugin services are changing; retry after the update');
    // What is packaged is decided now, also for a Build that waits; only the host, plugins and compiled output are those found then.
    const admission = await this.admitDelivery(p, 'build', body), { settings } = admission, manifest = projectRunOperation(this.manifestOf(p), settings);
    await this.checkHandPackageSupport(settings);
    const prepare = () => this.withPluginServices(async () => this.preparePackageBuild(await this.prepareProject(p), body, admission));
    if (waiting) return this.startJob('package', p.id, `Build package: ${manifest.name}`, async ctx => (await prepare()).work(ctx));
    // Routing needs only metadata: no packager or publisher callback runs until services are fresh (inside withPluginServices).
    const native = settings.target.startsWith('host:');
    if (await this.preparationNeeded({ action: 'package', native })) {
      p = await this.prepareProject(p);
      return this.startJob('package', p.id, `Build package: ${p.manifest?.name ?? p.id}`, async ctx => {
        await this.prepareFor(ctx, { action: 'package', native });
        return (await prepare()).work(ctx);
      });
    }
    return this.withPluginServices(async () => {
      const platform = this.packagingOf(manifest, true).platform;
      try { await packagePublication(manifest, platform, this.publishers, packagerFor(this.packagers, platform)?.packager.content); }
      catch (error) { throw new HttpError(409, (error as Error).message); }
      const recipe = await this.preparePackageBuild(await this.prepareProject(p), body, admission);
      return this.startJob('package', p.id, recipe.title, recipe.work);
    });
  }
  private async preparePackageBuild(p: Project, body: { version?: string; confirm?: string[] }, admission: DeliveryAdmission) {
    const own = this.editableManifest(p), { settings } = admission;
    const { m, selection, plugins, config, packaging, controllers } = await this.deliveryInputs(own, admission);
    if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
    const packager = packagerFor(this.packagers, packaging.platform)!.packager;
    const setup = await this.packageSetupStatus(p, m);
    if (setup.state !== 'ready') throw new HttpError(409, setup.reason ?? 'package tools are not ready: run Setup before building', { needsSetup: setup.state });
    const baseIdentity = packageIdentityOf(m, packaging.platform, packager.identityFields, publishedOnly(packager));
    const str = (k: string) => baseIdentity[k];
    const entry = this.entryOf(p, m);
    const version = body.version ?? str('version') ?? '0.1.0';
    // Each version publishes into its own folder, builds/<channel>/<version>, so it must be a safe single folder name.
    let out: string;
    try { out = packageOutput(path.join(this.workspace, 'builds'), packaging.channel, version); }
    catch (error) { throw new HttpError(400, (error as Error).message); }
    const identity = { ...baseIdentity, version };
    // The package shows the version it is built with (host info `appVersion`).
    if (config && isAppVersion(version)) Object.assign(config, { appVersion: version });
    // The shared folder the package keeps its data in; read once here so the host gets it from its checked app.json.
    if (config) Object.assign(config, { dataFolder: await readAppDataFolder(this.workspace) });
    const identityErrors = packager.validate(identity).map((e) => ({ field: `plugins.${packaging.platform}.${e.field}`, message: e.message }));
    if (identityErrors.length) throw new HttpError(400, identityErrors.map((e) => e.message).join('; '), { errors: identityErrors });
    const confirm = new Set(body.confirm ?? []);
    // The version the person set is the one built, also below an earlier build they deleted: a package of that exact
    // version still in the list stops it (it would be overwritten) until the person confirms deleting it
    // ('replace-version'); the job then deletes it first and builds that same version.
    const existing = str('id') ? await this.packages.versionsOf(str('id')!, packaging.channel) : [];
    const taken = (v: string) => existing.some((e) => compareVersions(e, v) === 0);
    const replaced = taken(version)
      ? (await this.packages.list()).filter((pkg) => pkg.id === str('id') && pkg.channel === packaging.channel && pkg.version !== null && compareVersions(pkg.version, version) === 0)
      : [];
    if (taken(version) && (!confirm.has('replace-version') || !replaced.length)) {
      let suggested = nextVersion(version);
      while (taken(suggested)) suggested = nextVersion(suggested);
      throw new HttpError(409, `Version ${version} is already packaged. Delete it and build again?`,
        { needsConfirm: 'replace-version', version, suggested, packages: replaced.map((pkg) => ({ file: pkg.file, sizeBytes: pkg.sizeBytes })) });
    }
    // A headset package carries only the web app: no host, no native plugins.
    const headset = buildTargetOf(m) === 'webxr';
    // The host and its plugins as they are when the job starts: a Build queued behind a host Rebuild packages what that
    // Rebuild made, not what was there when Build was pressed.
    const hostInputs = async () => {
      const fresh = await resolvedHostFreshness(this.repo, this.workspace);
      if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
      if (fresh.outdated && !confirm.has('host'))
        throw new HttpError(409, `Host sources or plugins changed (${fresh.newestSource ?? 'source membership'}): the package would ship outdated artifacts. Rebuild the host first?`, { needsConfirm: 'host' });
      const built = await this.pluginDirs();
      const missing = plugins.filter((n) => !built[n]);
      if (missing.length) throw new HttpError(409, `plugin ${missing.join(', ')} is not built in the workspace: rebuild the host first`);
      const pluginPayloads: Record<string, { sourceRoot: string; dependencyRoot: string; owner: string }> = {};
      const catalog = await resolvePluginCatalog(this.workspace, this.repo);
      for (const name of plugins) {
        const owner = catalog.selected.find(plugin => pluginOwnsPath(plugin, built[name]));
        if (owner) pluginPayloads[name] = { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, owner: owner.key };
      }
      return { runtimeDir: fresh.runtimeDir, pluginDirs: Object.fromEntries(plugins.map((n) => [n, built[n]])) as Record<string, string>, pluginPayloads };
    };
    // Asked now, while the person is there; not while a host Rebuild waits in the queue, which makes it current.
    if (!headset && !this.jobs.active().some(job => job.kind === 'host-rebuild')) await hostInputs();
    const mesh = !headset && selection.handPolicy === 'native' ? await meshPackageInput(this.repo, this.workspace, selection.handPostprocessing) : undefined;
    let publication: Awaited<ReturnType<typeof packagePublication>>;
    try { publication = await packagePublication(m, packaging.platform, this.publishers, packager.content); }
    catch (error) { throw new HttpError(409, (error as Error).message); }
    const { embed, launchUrl } = publication;
    // The overlay's files ship beside the app, so a package that opens the published page has none.
    const debug = embed === false ? undefined : await this.deliveryDebug(settings);
    const selectedMesh = meshChoice(mesh?.choice);
    if (!embed && launchUrl && mesh && selectedMesh.selected && selectedMesh.enabled !== false) {
      try { await checkPublishedAddress(launchUrl); }
      catch (error) { throw new HttpError(409, (error as Error).message); }
    }
    const label = str('id') ?? m.name;
    const platform = packaging.platform;
    return { title: `Build and package (${packager.name}): ${label} ${version}`, work: async (ctx: JobContext) => {
      throwIfJobCancelled(ctx);
      await this.runSettings.recheck(settings);
      // Explicit Build only: private machine resources are ready before staging or replacing old output.
      await packager.prepareBuild?.({ identity: Object.freeze({ ...identity }), log: line => ctx.line(line), signal: ctx.signal });
      throwIfJobCancelled(ctx);
      const { runtimeDir, pluginDirs, pluginPayloads } = headset ? { runtimeDir: '', pluginDirs: {} as Record<string, string>, pluginPayloads: {} } : await hostInputs();
      // Confirmed: the existing package of this version goes first, then the same version is built.
      for (const pkg of replaced) {
        ctx.line(`Deleting the existing package of version ${version}: ${pkg.file} (${packageSize(pkg.sizeBytes)})`);
        try { await this.packages.delete(pkg.channel, pkg.file, pkg.folder); }
        catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          const reason = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'it is in use or locked by another program' : (error as Error).message;
          throw new Error(`Could not delete the existing package ${pkg.file}: ${reason}. Close what uses it, then build again.`);
        }
      }
      await this.ensureBrowserBuild(p, m, ctx);
      for (const line of deliveryLines(admission)) ctx.line(line);
      ctx.line(headset
        ? `${packager.name} package of ${p.id} ${version}: WebXR headset app (no host)`
        : `${packager.name} package of ${p.id} ${version}: ${selection.display} + ${(selection.inputs ?? []).join(', ')} + ${selection.platform}; plugins ${plugins.join(', ') || 'none'}`);
      let packageIcon = m.icon ? path.resolve(p.dir, m.icon) : undefined;
      // Materialise non-sphere defaults so all packagers receive the selected thumbnail.
      if (!packageIcon && m.iconShape && m.iconShape !== 'sphere') {
        packageIcon = path.join(os.tmpdir(), 'xrb-icons', `default-${m.iconColor ?? 'blue'}-${m.iconShape}.png`);
        await fs.mkdir(path.dirname(packageIcon), { recursive: true });
        await fs.writeFile(packageIcon, defaultIcon(512, m.iconColor, m.iconShape));
      }
      // A published page is open to anyone, so it is its own platform and always waits for approval at the relay.
      const relay = await this.appAi.relayStamp(p.id, publication.content ? 'page' : headset ? 'headset' : selection.platform ? 'station' : 'desktop');
      if (relay.note) ctx.line(relay.note);
      const options: import('./packagers.ts').PackagerBuildOptions = {
        workspace: this.workspace, app: p.workingRoot ? (await effectiveProjectOutput(this.repo, this.workspace, p)).entry : entry, runtimeDir, ...(headset ? {} : { pluginDirs, pluginPayloads }), plugins, selection, handPolicy: selection.handPolicy, headsetInputs: selection.headsetInputs, ...(controllers ? { controllerMapping: stampedControllerMapping(controllers) } : {}), handCorrection: selection.handCorrection,
        handSelection: { presetId: selection.handPresetId, revision: selection.handRevision }, mesh, debug, projectName: m.name, identity, config, embed, ...(publication.content ? { content: publication.content } : {}), launchUrl, publication: publication.publication,
        appSettings: embed !== false && !publication.content && m.appSettings?.length ? resolveAppSettings(m.appSettings, m.appSettingValues) : undefined,
        icon: packageIcon, iconColor: m.iconColor, signal: ctx.signal, ...renderDeliveryOptions(m), ...(typeof m.closeButton === 'boolean' ? { closeButton: m.closeButton } : {}), ...(relay.config ? { ai: relay.config } : {}),
        out, workDir: path.join(this.workspace, 'build', packaging.channel), log: (msg) => ctx.line(msg),
      };
      if (packager.needs?.source) options.source = { sourceDir: p.dir, dependencyRoot: p.workingRoot ?? this.projects,
        native: !headset && (selection.handPolicy === 'native' || selection.display !== 'desktop' || !!selection.platform || (selection.inputs ?? [selection.input]).some(input => !['', 'none', 'mouse', 'keyboard'].includes(input))) ? { ...options } : undefined,
        handPolicy: selection.handPolicy, handProfile: selection.handProfile, headsetInputs: selection.headsetInputs, rendering: options.rendering, controllerMapping: options.controllerMapping, log: options.log };
      // What the package needs that was never prepared on this machine: runtimes, then declared plugin dependencies, by their plugins.
      if (!headset) await this.prepareFor(ctx, { action: 'package', delivery: packageDeliveryNeeds(options) }, DELIVERY_PREPARATIONS);
      // A build that publishes nothing leaves no empty version folder behind; one holding anything stays.
      // The staged inputs are this job's only: removed once the target has finished, whatever the result.
      const r = await this.withStage('package', ctx.line, stage => buildDelivery(packager, options, path.join(stage.root, 'inputs'), path.resolve(entry) === path.resolve(p.dir)))
        .catch(async (error) => { await fs.rmdir(out).catch(() => {}); throw error; });
      await this.updateManifest(p.id, (cur) => ({ ...cur, plugins: { ...cur.plugins, [platform]: { ...cur.plugins?.[platform], ...identity, lastPackaged: version, version: nextVersion(version) } } }));
      ctx.line(`package ${label} ${version}: ${r.file} (${(r.sizeBytes / 1e9).toFixed(2)} GB). Next version: ${nextVersion(version)}`);
      return { zip: r.file, sizeBytes: r.sizeBytes, version };
    } };
  }

  renderIcon(p: Project): Job {
    const initial = p.origin === 'bundled' ? this.manifestOf(p) : this.editableManifest(p);
    if (p.origin !== 'bundled') assertWritablePath(this.repo, this.projects, path.resolve(p.dir, initial.icon ?? 'icon.png'));
    return this.startJob('icon-render', p.id, `Icon render: ${initial.name}`, async (ctx) => {
      p = await this.prepareProject(p);
      const m = this.editableManifest(p), entry = this.entryOf(p, m);
      const rel = m.icon ?? 'icon.png', output = path.resolve(p.dir, rel);
      assertWritablePath(this.repo, this.writableRoot(p), output);
      if (p.workingRoot) await this.ensureBrowserBuild(p, m, ctx);
      const fresh = await resolvedHostFreshness(this.repo, this.workspace);
      if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
      assertWritablePath(this.repo, this.writableRoot(p), output);
      await ctx.run(process.execPath, [APP_ICON, 'render', '--app', entry, '--out', output, '--runtime', fresh.runtimeDir], { cwd: this.repo });
      if (!m.icon) await this.updateManifest(p.id, (cur) => ({ ...cur, icon: rel }));
    });
  }

  private async ensureEffectiveDevInstalled(p: Project): Promise<void> {
    await prepareEmbeddedDependencies(this.repo, this.projects, p, { line: line => log(`[panel] ${line}`), run: async (cmd, args, options) => {
      const code = await runProcess(cmd, args, line => log(`[panel] ${line}`), options);
      if (code !== 0) throw new HttpError(409, `Embedded dependency preparation failed (${code})`);
    } } as JobContext);
  }

  private async ensureDevInstalled(): Promise<void> {
    const lines: string[] = [];
    try {
      await this.ensureInstalled({ line: (l) => log(`[panel] ${l}`), run: async (cmd, args, opts) => {
        const code = await runProcess(cmd, args, (l) => lines.push(l), opts);
        if (code !== 0) throw new Error(`workspace install failed (code ${code}): ${lines.slice(-5).join(' / ')}`);
      } });
    } catch (e) {
      throw new HttpError(500, (e as Error).message);
    }
  }

  async saveRunSettings(p: Project, overrides: unknown, revision: unknown) {
    this.refuseIfLaunchBlocked(p, { changingPlugins: this.changingPlugins, maintainingCache: this.maintainingCache, preparingNativeRun: this.preparingNativeRun, preparingPreview: this.preparingPreview });
    this.refuseIfBusy(p.id);
    return this.withSettingsWrite(p.id, async () => {
      const settings = await saveProjectRunSettings(this.repo, this.workspace, p, overrides, revision);
      this.hub.send('projects-changed', { projectId: p.id });
      return settings;
    });
  }

  /** The cursor style and scale a running app reads live (GET /api/app-cursor): this run's temporary choice, else the saved one. */
  async appCursor(p: Project): Promise<AppCursor> {
    const cursor = this.runtimeSettings(p.id)?.cursor ?? this.runningManifest(p);
    return { cursor: resolveCursorStyle(cursor.cursor), cursorScale: isCursorScale(cursor.cursorScale) ? cursor.cursorScale : CURSOR_SCALE.default };
  }

  /**
   * Saves an app's cursor style and scale: a save, whenever it arrives. A change while the app runs is temporary and goes
   * through `setRunSettings` instead, so it never lands here. Only these two fields change. A bundled app keeps them
   * with its personal run settings, any other app in its manifest.
   */
  async saveAppCursor(p: Project, body: { cursor?: unknown; cursorScale?: unknown }): Promise<AppCursor> {
    if (!isCursorStyle(body.cursor)) throw new HttpError(400, 'cursor must be one of the cursor styles');
    if (body.cursorScale !== undefined && !isCursorScale(body.cursorScale)) throw new HttpError(400, `cursorScale must be ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`);
    if (!p.manifest) throw new HttpError(409, 'Project manifest unavailable');
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
    const job = this.jobs.active().find(j => j.projectId === p.id);
    if (job) throw new HttpError(409, `${job.title} is ${job.state} for this project`);
    if (this.settingsWrites.has(p.id)) throw new HttpError(409, 'Settings are being saved; retry');
    const cursor = body.cursor, cursorScale = body.cursorScale as number | undefined;
    return this.withSettingsWrite(p.id, async () => {
      if (p.readOnly && p.origin === 'bundled') {
        const current = await readProjectRunSettings(this.repo, this.workspace, p);
        const overrides: Record<string, unknown> = { ...current.overrides, cursor };
        if (cursorScale === undefined) delete overrides.cursorScale; else overrides.cursorScale = cursorScale;
        await saveProjectRunSettings(this.repo, this.workspace, p, overrides, current.revision);
      } else {
        // A running bundled app's own run holds its operation lock; this panel is that holder, and the save is one atomic
        // manifest write of the two fields, so it goes ahead inside the run. Otherwise the lock is taken as for any save.
        const write = async () => {
          const fresh = await readProject(p.dir, p.id, p.section);
          if (!fresh?.manifest) throw new HttpError(409, 'Project manifest unavailable');
          const manifest: Manifest = { ...fresh.manifest, cursor };
          if (cursorScale === undefined) delete manifest.cursorScale; else manifest.cursorScale = cursorScale;
          const r = await saveManifest(p.dir, manifest, fresh.manifestMtimeMs).catch(e => {
            if (e instanceof ManifestConflictError) throw new HttpError(409, e.message, { stale: 'manifest' });
            throw e;
          });
          if (r.errors.length) throw new HttpError(400, 'invalid settings', r.errors);
        };
        if (this.runner.projectId === p.id) await write();
        else await withEmbeddedProjectLock(this.repo, this.projects, p, write);
      }
      this.hub.send('projects-changed', { projectId: p.id });
      return { cursor, cursorScale };
    });
  }

  /**
   * The Render settings a running app reads live (GET /api/app-rendering): this run's temporary choice, else what is
   * saved. An unset saved field stays absent, so the app's own defaults apply to it instead of Auto and 100%.
   */
  appRendering(p: Project): RenderingChoice {
    return renderForRuntime(this.runningManifest(p), this.runtimeSettings(p.id)?.rendering);
  }

  reportRenderingBaseline(query: URLSearchParams, body: unknown): void {
    if (!this.componentSettingsScope(query)) throw new HttpError(404, 'App rendering scope is not active');
    const projectId = query.get('project')!, startedMs = this.runner.state().startedMs;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => k !== 'authored' && k !== 'legacyScale' && k !== 'upscale' && k !== 'eyeWidth' && k !== 'foveation')) throw new HttpError(400, 'Invalid rendering baseline');
    const { authored, legacyScale, upscale, eyeWidth, foveation } = body as Partial<RenderBaseline>;
    if (!authored || renderingChoiceErrors(authored).length || (legacyScale !== undefined && (!Number.isFinite(legacyScale) || legacyScale <= 0 || legacyScale > 16))) throw new HttpError(400, 'Invalid rendering baseline');
    // Who applies Upscale and which types it runs.
    const validUpscale = upscale === undefined || !!upscale && typeof upscale === 'object' && !Array.isArray(upscale)
      && Object.keys(upscale).every(k => k === 'applied' || k === 'types') && (UPSCALE_APPLIED as readonly unknown[]).includes(upscale.applied)
      && Array.isArray(upscale.types) && upscale.types.length <= 8 && upscale.types.every(isUpscalerType);
    if (!validUpscale || eyeWidth !== undefined && !isEyeWidthReport(eyeWidth) || foveation !== undefined && !isFoveationReport(foveation)) throw new HttpError(400, 'Invalid rendering baseline');
    const baseline = { authored: selectRendering(authored), ...(legacyScale !== undefined ? { legacyScale } : {}), ...(upscale ? { upscale: { applied: upscale.applied, types: [...upscale.types] } } : {}),
      ...(eyeWidth ? { eyeWidth: { page: eyeWidth.page, shown: eyeWidth.shown } } : {}), ...(foveation ? { foveation: { supported: foveation.supported, ...(foveation.readback ? { readback: { ...foveation.readback, chosen: { ...foveation.readback.chosen } } } : {}) } } : {}) };
    if (JSON.stringify(this.runtimeSettings(projectId)?.renderingBaseline) === JSON.stringify(baseline)) return;
    this.setRuntimeSettings(projectId, { renderingBaseline: baseline });
    this.hub.send('rendering-baseline', { projectId, startedMs, baseline });
  }

  private renderEdit(body: unknown): RenderEdit {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'rendering must be an object');
    const { preset, ...fields } = body as RenderEdit;
    if (Object.hasOwn(body, 'preset') && (preset !== null && !isQualityPreset(preset) || Object.keys(fields).length)) throw new HttpError(400, 'Choose one rendering preset or reset rendering');
    const errors = renderingChoiceErrors(fields, true);
    if (errors.length) throw new HttpError(400, errors[0].message, errors);
    return body as RenderEdit;
  }

  /**
   * Saves an app's Render settings: a save, whenever it arrives. A change while the app runs is temporary and goes
   * through `setRunSettings` instead. A manifest edit to a bundled app goes into its working copy, never installed sources.
   */
  async saveAppRendering(p: Project, body: unknown): Promise<RenderIntent> {
    const patch = this.renderEdit(body);
    if (!p.manifest) throw new HttpError(409, 'Project manifest unavailable');
    if (p.readOnly) this.assertProjectIdle(p);
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
    const job = this.jobs.active().find(j => j.projectId === p.id);
    if (job) throw new HttpError(409, `${job.title} is ${job.state} for this project`);
    if (this.settingsWrites.has(p.id)) throw new HttpError(409, 'Settings are being saved; retry');
    return this.withSettingsWrite(p.id, async () => {
      const write = async () => {
        const project = p.readOnly ? await this.prepareProject(p) : p;
        assertEditableProject(this.repo, this.projects, project);
        const fresh = await readProject(project.dir, project.id, project.section);
        if (!fresh?.manifest) throw new HttpError(409, 'Project manifest unavailable');
        assertWritablePath(this.repo, this.writableRoot(project), path.join(project.dir, projectManifest(fresh)));
        const rendering = patchRenderIntent(fresh.manifest, renderIntent(fresh.manifest), patch);
        const manifest = withRenderIntent(fresh.manifest, rendering);
        const r = await saveManifest(project.dir, manifest, fresh.manifestMtimeMs).catch(e => {
          if (e instanceof ManifestConflictError) throw new HttpError(409, e.message, { stale: 'manifest' });
          throw e;
        });
        if (r.errors.length) throw new HttpError(400, 'invalid settings', r.errors);
        return rendering;
      };
      const saved = this.runner.projectId === p.id ? await write() : await withEmbeddedProjectLock(this.repo, this.projects, p, write);
      this.hub.send('projects-changed', { projectId: p.id });
      return saved;
    });
  }

  private holdProjectRun(release: () => Promise<void>): boolean {
    if (!this.runner.busy) return false;
    const idle = (state: { phase: string }) => {
      if (state.phase !== 'idle') return;
      this.runner.off('state', idle);
      void release().then(() => this.retryDeferredWorkingCopyRefresh(), error => log(`[panel] Could not release project lock: ${(error as Error).message}`));
    };
    this.runner.on('state', idle);
    return true;
  }

  /** Only an explicit catalog launch may prepare other apps; catalog GETs stay read-only. */
  async prepareCatalogIcons(p: Project, ctx?: JobContext): Promise<void> {
    if (!p.manifest?.catalog) return;
    const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects);
    for (const { project } of catalog.projects) {
      if (project.id === p.id || isArchivedId(project.id) || project.manifest?.kind !== 'app' || !project.manifest.scripts?.build) continue;
      const icon = await projectIconSource(this.repo, project);
      if (!icon.authored || icon.generated) continue;
      // Jobs expose cold preparation in Activity; the managed build lane deduplicates current output.
      if (ctx) {
        try {
          const effective = await this.prepareProject(project);
          await this.ensureBrowserBuild(effective, this.editableManifest(effective), ctx);
        } catch (error) {
          // Other catalog entries are best-effort, just like their standalone icon jobs.
          const warning = `Library icon unavailable for ${project.id}: ${(error as Error).message}`;
          ctx.line(warning); log(`[panel] ${warning}`);
        }
      } else {
        const done = await this.jobs.wait(this.webBuild(project));
        if (done.state === 'failed') log(`[panel] Library icon unavailable for ${project.id}: ${done.error}`);
      }
    }
  }

  /** Starts one panel-owned standalone WebXR browser preview and returns its app URL. */
  async preview(p: Project, mode: RunMode, token: string, options: RunAdmission & { clientPort: number; connection?: HeadsetConnection; timing?: HeadsetRunTiming; preflightChecked?: boolean; servicesChecked?: boolean; warmed?: WarmHeadset }, prepared?: JobContext): Promise<string | Job> {
    // A headset run is a preview whose page opens in Quest Browser instead of a window on this PC.
    const { connection, timing } = options, settings = await this.admitLaunch(p, connection ? 'headset-run' : 'browser-preview', options), launch = { clientPort: options.clientPort, settings, connection, timing };
    if (!prepared && !options.preflightChecked && await headsetStep(timing, 'preview prerequisites', () => this.preparationNeeded({ action: 'browser' })))
      return this.startJob('preview-run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => this.cancellableLaunch(ctx, async () => ({ url: await this.preview(p, mode, token, launch, ctx) })));
    if (mode === 'dev' && !p.manifest?.scripts?.dev) throw new HttpError(409, `${p.id} has no dev script`);
    await headsetStep(timing, 'wait for plugin changes', () => this.waitForPluginChange());
    if (!options.servicesChecked) await headsetStep(timing, 'synchronize plugin services', () => this.synchronizePluginServices(true, undefined, timing));
    this.refuseIfLaunchBlocked(p, this.launchState(p));
    this.refuseDuringUpdate();
    if (p.readOnly && !prepared) this.refuseIfBusy(p.id);
    this.refuseCaptureConflict();
    this.markWarmActivity('preview-prepare'); this.preparingPreview = true;
    const warm = connection ? options.warmed ?? this.takeHeadsetWarm(p.id, mode, connection) : (this.clearHeadsetWarm(), undefined);
    try {
      const lockAt = performance.now();
      return await withEmbeddedProjectLock(this.repo, this.projects, p, async () => {
        timing?.mark('preview project lock', lockAt);
        const effective = mode === 'dev' || p.workingRoot ? await headsetStep(timing, 'app working copy', () => this.prepareProject(p)) : p;
        await headsetStep(timing, 'catalog preparation', () => this.prepareCatalogIcons(effective, prepared));
        return this.preparePreview(effective, mode, settings, token, options.clientPort, connection, timing, warm);
      }, release => this.holdProjectRun(release));
    }
    finally { if (warm && !options.warmed) this.retireHeadsetWarm(warm); this.preparingPreview = false; this.startQueuedUpdate(); }
  }
  /** The settings a launch uses, taken once. While plugins are exchanged nothing can be judged, so that is waited for or refused first. */
  private async admitLaunch(p: Project, operation: RunOperation, { settings, receipt }: RunAdmission): Promise<AdmittedRunSettings> {
    if (settings) return settings;
    this.refuseDuringUpdate();
    this.refuseCaptureConflict();
    await this.waitForPluginChange(undefined, () => this.changingPlugins);
    this.refuseIfLaunchBlocked(p, { restartPending: this.restartPending, changingPlugins: this.changingPlugins, maintainingCache: this.maintainingCache });
    return this.runSettings.capture(p, operation, receipt);
  }
  private refuseDuringUpdate(): void {
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before running');
  }
  /** The app as a launch uses it: its own settings, a bundled app's personal ones, and over them the admitted Run choices. */
  private async launchManifest(p: Project, settings: AdmittedRunSettings): Promise<Manifest> {
    const manifest = projectRunOperation(this.manifestOf(p), settings);
    if (!p.readOnly) return manifest;
    const personal = await readProjectRunSettings(this.repo, this.workspace, p, { selection: { inputs: manifest.inputs, display: manifest.display, handPreset: settings.hands?.presetId } });
    return projectRunOperation(withRunSettings(p, personal).manifest!, settings);
  }

  /**
   * Settings changed while an app runs are temporary, like a play mode: one store for every live-capable kind of
   * setting (`componentSettings` first), reaching that run only, never saved, and dropped when the run ends or another
   * starts (keyed by project and run start). Delivery of each kind reads its part through `runtimeSettings`.
   */
  private runtime: { projectId: string; startedMs: number; values: RuntimeSettings } | null = null;
  runtimeSettings(projectId: string): RuntimeSettings | null {
    const run = this.runner.state(), held = this.runtime;
    if (!held || !this.runner.busy || run.projectId !== held.projectId || run.startedMs !== held.startedMs) { this.runtime = null; return null; }
    return held.projectId === projectId ? held.values : null;
  }
  /**
   * A temporary change for one run (PUT runtime-settings): `run` names the run it was made in (its start time). It
   * applies to that run only and is never saved; once that run has ended, or another has started, it is refused, so an
   * edit still on the way at Stop never becomes permanent. Each kind takes only its changed fields, merged over what the
   * run already uses (its earlier temporary choice, else the saved one), so one field never undoes another.
   */
  async setRunSettings(p: Project, run: unknown, body: { componentSettings?: unknown; rendering?: unknown; cursor?: unknown; appSettings?: unknown; headset?: unknown }): Promise<RuntimeSettings> {
    const state = this.runner.state();
    if (!this.runner.busy || state.projectId !== p.id || state.startedMs === null || run !== state.startedMs)
      throw new HttpError(409, 'That run has ended; the change was not applied');
    const current = this.runtimeSettings(p.id) ?? {}, next: RuntimeSettings = {};
    if (body.rendering !== undefined) {
      const manifest = this.runningManifest(p);
      next.rendering = patchRenderIntent(manifest, current.rendering ?? renderIntent(manifest), this.renderEdit(body.rendering), current.renderingBaseline);
    }
    if (body.cursor !== undefined) {
      const c = body.cursor as { cursor?: unknown; cursorScale?: unknown } | null;
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'cursor must be an object');
      if (c.cursor !== undefined && !isCursorStyle(c.cursor)) throw new HttpError(400, 'cursor must be one of the cursor styles');
      if (c.cursorScale !== undefined && !isCursorScale(c.cursorScale)) throw new HttpError(400, `cursorScale must be ${CURSOR_SCALE.min} to ${CURSOR_SCALE.max} in steps of ${CURSOR_SCALE.step}`);
      const { cursor, cursorScale } = this.runningManifest(p), base = current.cursor ?? { cursor, cursorScale };
      next.cursor = { ...base, ...(c.cursor !== undefined ? { cursor: c.cursor as string } : {}), ...(c.cursorScale !== undefined ? { cursorScale: c.cursorScale as number } : {}) };
    }
    if (body.headset !== undefined) {
      const h = body.headset as Record<string, unknown> | null;
      if (!h || typeof h !== 'object' || Array.isArray(h)) throw new HttpError(400, 'headset must be an object');
      if (!this.previewProjection?.headset || this.previewProjection.projectId !== p.id) throw new HttpError(409, 'This run is not a headset run');
      for (const key of Object.keys(h)) if (!['hands', 'controllers', 'controllerModels', 'handRay', 'pointer'].includes(key)) throw new HttpError(400, `headset.${key} does not change while the app runs`);
      if (h.controllerModels !== undefined && !CONTROLLER_MODES.includes(h.controllerModels as ControllerModelsMode)) throw new HttpError(400, `controllerModels must be one of ${CONTROLLER_MODES.join(', ')}`);
      if (h.handRay !== undefined && typeof h.handRay !== 'boolean') throw new HttpError(400, 'handRay must be true or false');
      for (const key of ['hands', 'controllers'] as const) if (h[key] !== undefined && typeof h[key] !== 'boolean') throw new HttpError(400, `${key} must be true or false`);
      if (h.pointer !== undefined) { const errors = pointerErrors(h.pointer); if (errors.length) throw new HttpError(400, errors[0][1], errors.map(([field, message]) => ({ field: `pointer.${field}`, message }))); }
      const held = current.headset ?? {};
      next.headset = { ...held, ...(h.hands !== undefined ? { hands: h.hands as boolean } : {}), ...(h.controllers !== undefined ? { controllers: h.controllers as boolean } : {}), ...(h.controllerModels !== undefined ? { controllerModels: h.controllerModels as ControllerModelsMode } : {}), ...(h.handRay !== undefined ? { handRay: h.handRay } : {}),
        ...(h.pointer !== undefined ? { pointer: { ...held.pointer, ...h.pointer as Partial<PointerLook> } } : {}) };
    }
    if (body.componentSettings !== undefined) next.componentSettings = body.componentSettings as RuntimeSettings['componentSettings'];
    // Recheck identity and compose the live snapshot after any awaits, so two writes cannot bypass the payload limit.
    const after = this.runner.state();
    if (!this.runner.busy || after.projectId !== p.id || after.startedMs !== run) throw new HttpError(409, 'That run has ended; the change was not applied');
    if (body.appSettings !== undefined) {
      const settings = p.manifest?.appSettings ?? [];
      if (!settings.length) throw new HttpError(400, 'This app does not declare settings');
      const live = this.runtimeSettings(p.id)?.appSettings;
      const errors = appSettingValueErrors(settings, body.appSettings, 'appSettings', live, p.manifest?.appSettingValues);
      if (errors.length) throw new HttpError(400, errors[0].message, errors);
      next.appSettings = { ...live, ...body.appSettings as AppSettingValues };
    }
    return this.setRuntimeSettings(p.id, next);
  }
  /** What a running headset page reads live (GET /api/headset-pointer): this run's temporary choices over what it was admitted with. */
  headsetPointer(p: Project): { hands: boolean; controllers: boolean; controllerModels: ControllerModelsMode; handRay: boolean; pointer: PointerLook } | null {
    const admitted = this.previewProjection?.headset?.inputs;
    if (!admitted || this.previewProjection?.projectId !== p.id) return null;
    const live = this.runtimeSettings(p.id)?.headset ?? {}, look = resolvePointerLook({ ...admitted.pointer, ...live.pointer });
    return { hands: live.hands ?? admitted.hands, controllers: live.controllers ?? admitted.controllers, controllerModels: live.controllerModels ?? admitted.controllerModels, handRay: live.handRay ?? admitted.handRay, pointer: look };
  }
  /** The running app as it was admitted; another app as it is. */
  private runningManifest(p: Project): Manifest { return this.activeRun?.projectId === p.id ? this.activeRun.manifest : this.manifestOf(p); }
  setRuntimeSettings(projectId: string, values: RuntimeSettings): RuntimeSettings {
    const run = this.runner.state();
    if (!this.runner.busy || run.projectId !== projectId || run.startedMs === null) throw new HttpError(409, 'The app is not running; settings save normally');
    const current = this.runtimeSettings(projectId) ?? {};
    this.runtime = { projectId, startedMs: run.startedMs, values: { ...current, ...values } };
    return this.runtime.values;
  }

  /** Reuse existing managed launch identity; never authorize a bare project ID. */
  componentSettingsScope(query: URLSearchParams): boolean {
    if (!this.runner.busy || query.get('project') !== this.runner.projectId) return false;
    const preview = this.previewProjection;
    if (preview) return query.get('token') === preview.token && query.get('session') === preview.session && query.get('route') === preview.route;
    return this.nativeHandPolicy !== null && !!this.liveHands && query.get('run') === this.liveHands.envelope.runId;
  }

  private async preparePreview(p: Project, mode: RunMode, settings: AdmittedRunSettings, token: string, clientPort: number, connection?: HeadsetConnection, timing?: HeadsetRunTiming, warm?: WarmHeadset): Promise<string> {
    const m = await headsetStep(timing, 'launch manifest', () => this.launchManifest(p, settings)), projection = settings.flat ? 'orthographic' : 'perspective', { fullscreen } = settings, placement = settings.bindings.monitor ?? { kind: 'primary' };
    if (p.readOnly && mode !== 'built') throw new HttpError(409, 'Embedded working sources are not prepared');
    const bundledOutput = await headsetStep(timing, 'resolve preview output', () => p.workingRoot && mode === 'built' ? effectiveProjectOutput(this.repo, this.workspace, p) : p.readOnly ? requireProjectOutput(this.repo, this.workspace, p) : null);
    if (!p.readOnly && mode === 'dev') this.editableManifest(p);
    if (buildTargetOf(m) !== 'webxr' || (!connection && selectionOf(m).platform)) throw new HttpError(409, `${p.id} is not a standalone WebXR preview`);
    if (!this.panelUrl) throw new HttpError(500, 'the panel preview address is unavailable');
    if (mode === 'dev') {
      await headsetStep(timing, 'Dev dependencies', () => p.workingRoot ? this.ensureEffectiveDevInstalled(p) : this.ensureDevInstalled());
    }
    const route = projectPreviewRoute(p, bundledOutput ?? undefined);
    if (this.runner.busy) throw new HttpError(409, 'stop the running app first');
    // The app's own cursor style and scale (Runtime > Mouse); unset, the runtime defaults.
    const cursor = resolveCursorStyle(m.cursor), cursorScale = isCursorScale(m.cursorScale) ? m.cursorScale : undefined;
    const session = randomUUID();
    await headsetStep(timing, 'recheck Run capabilities', () => this.runSettings.recheck(settings));
    // A headset takes its own WebXR hands and the controller bindings its Run values carry, as a publication does.
    const delivered = await headsetStep(timing, 'resolve preview inputs', () => this.deliverySelection(m, settings));
    // Input changes while a headset Run plays, so a Run always stamps the WebXR hand policy and prepares the hand correction,
    // whatever Input was saved; the page gates hands and controllers from the live value. Build and Publish keep the saved Input.
    const selection = connection ? { ...delivered, handPolicy: 'webxr' as const } : delivered;
    const controllers = connection ? (await headsetStep(timing, 'resolve controller mapping', () => this.admitDelivery(p, 'headset-run', { settings }))).controllers : null;
    timing?.mark('preview settings checked');
    const headset = connection && selection.headsetInputs ? { inputs: { ...selection.headsetInputs, live: true }, controllers: controllers ? stampedControllerMapping(controllers) : null } : undefined;
    const headsetBuilt = headset && mode === 'built' ? { project: p, entry: bundledOutput?.entry ?? await projectPath(p, m.entry ?? defaultEntry(m.kind)), timing } : undefined;
    const mouseEnabled = selection.inputs.includes('mouse');
    this.activeHandSource = selection.handSource;
    // Settings/provider reads yielded: another request may have reserved the runner meanwhile.
    if (this.runner.busy) throw new HttpError(409, 'stop the running app first');
    this.activeRun = { projectId: p.id, manifest: m };
    this.previewProjection = { route, token, session, fullscreen, projection,
      projectId: p.id, handPolicy: selection.handPolicy === 'off' ? 'off' : 'webxr', headset, headsetBuilt };
    this.activeHandPresetId = selection.handPresetId;
    const previewHands = new LiveHands(selection.handProfile!, selection.handRevision, session);
    previewHands.envelope.correction = selection.handPolicy === 'off' ? null : await this.correctionArtifacts.prepare(this.repo, this.workspace, selection.handCorrection, session, selection.handSource ? handProviderKey(selection.handSource) : 'webxr', new URL(this.panelUrl!).origin);
    this.setLiveHands(previewHands, selection.handPostprocessing,
      { projectId: p.id, projectName: m.name, presetId: selection.handPresetId, presetName: selection.handPresetName }, selection.handCorrection);
    let href = '';
    let checked: ReturnType<Panel['checkHeadsetForRun']> | undefined;
    try {
      const open = async (address: string, started: (child: ChildProcess) => void) => {
        const monitors = () => this.monitors();
        if (placement.kind === 'primary') return this.launchBrowser(address, clientPort, placement, fullscreen, { started, monitors });
        // A chosen screen: the window opens on an empty page and gets the app's address only once it is proven to be there.
        const hold = new URL('/pages/preview-hold.html', this.panelUrl!);
        hold.searchParams.set('token', token);
        hold.searchParams.set('session', session);
        const child = await this.launchBrowser(hold.href, clientPort, placement, fullscreen, { started, monitors, label: settings.bindings.monitorLabel });
        const current = this.previewProjection;
        if (current?.token !== token || current.session !== session) throw new Error('The preview was stopped');
        current.release = address;
        return child;
      };
      await this.runner.startPreview({ screenshotPlatform: connection ? 'headset' : 'browser', captureInputKinds:[...new Set((selection.inputs??[]).filter(n=>n!=='none'))], projectId: p.id, projectName: m.name, ...(settings.notices.length ? { notices: [...settings.notices] } : {}), projectDir: p.dir, devScript: m.scripts?.dev, devEnv: embeddedProjectEnvironment(this.repo, this.projects, p) ?? this.appEnv(), devEnvIsolated: !!p.workingRoot, liveRuntime: await this.liveRuntime(p), flat: settings.flat,
        ...(headset ? { headsetTiming: timing, headsetCleanup: () => this.headsetCleanup,
          // Wi-Fi connect can restart adbd on first setup. Only read-only cable checks run ahead of Vite.
          headsetDev: warm?.dev,
          // A Run can turn Controllers on while it plays, so the model files are staged whatever Input it started with.
          headsetAssetsPrepare: headset.inputs.controllers || headset.inputs.live ? (current: () => boolean) => {
            const pending = (async () => {
              const root = path.join(this.headsetRuntimeRoot(), 'controller-run'); await fs.mkdir(root, { recursive: true });
              const folder = await fs.mkdtemp(path.join(root, 'run-'));
              try {
                await stageControllerModels(folder, { repo: this.repo });
                if (!current() || this.previewProjection?.session !== session) throw new Error('The preview was stopped');
                this.controllerAssets = { route, folder };
                return folder;
              } catch (error) { await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 }); throw error; }
            })();
            this.controllerAssetsPreparing = pending;
            void pending.finally(() => { if (this.controllerAssetsPreparing === pending) this.controllerAssetsPreparing = null; }).catch(() => {});
            return pending;
          } : undefined,
          headsetPrepare: connection && mode === 'dev' && !this.retryHeadsetTab && (connection === 'cable' || warm?.transport) ? current => {
            checked = this.checkHeadsetForRun(connection, current, timing, warm, connection === 'cable');
            void checked.catch(() => {}); // observed by launch, or abandoned if Vite fails/Stop wins
          } : undefined,
          devHead: headsetPreviewHead(true) + handPolicyDocument('', selection.handPolicy, selection.handProfile, false, true, headset.inputs) + (headset.controllers ? controllerMappingDocument('', headset.controllers) : '') } : {}) }, mode, async (devUrl, started, current) => {
        const url = devUrl ? new URL(devUrl) : new URL(route, this.panelUrl!);
        if (devUrl) url.searchParams.set('app-resume', '1');
        url.searchParams.set('app-preview-token', token);
        url.searchParams.set('app-preview-panel', new URL(this.panelUrl!).origin);
        url.searchParams.set('app-panel', this.panelUrl!);
        url.searchParams.set('app-project', p.id);
        url.searchParams.set('app-hand-project', p.id);
        url.searchParams.set('app-camera', projection);
        url.searchParams.set('app-mouse', mouseEnabled ? '1' : '0');
        url.searchParams.set('app-hand', selection.handPolicy);
        url.searchParams.set('app-cursor', cursor);
        if (cursorScale !== undefined) url.searchParams.set('app-cursor-scale', String(cursorScale));
        for (const [key, value] of renderingLaunchParameters(renderForRuntime(m))) url.searchParams.set(key, value);
        for (const [key, value] of appSettingsLaunchParameters(resolveAppSettings(m.appSettings, m.appSettingValues))) url.searchParams.set(key, value);
        url.searchParams.set('app-preview-session', session);
        url.searchParams.set('app-preview-fullscreen', fullscreen ? '1' : '0');
        url.searchParams.set('app-preview-route', route);
        href = compatibleLaunchUrl(url).href;
        if (connection) return this.openOnHeadset(connection, href, [Number(new URL(this.panelUrl!).port), ...(devUrl ? [Number(new URL(devUrl).port)] : [])], started, current, timing, checked, warm);
        if (!devUrl) return open(href, started);
        const wrapper = new URL('/pages/fullscreen-preview.html', this.panelUrl!);
        // The dev URL already contains percent-encoded settings. Keep it out of the wrapper's HTTP request line.
        wrapper.hash = href;
        wrapper.searchParams.set('route', route);
        wrapper.searchParams.set('token', token);
        wrapper.searchParams.set('session', session);
        return open(wrapper.href, started);
      });
    } catch (e) {
      if (this.previewProjection?.token === token && this.previewProjection.session === session) this.endRun();
      throw e instanceof HttpError ? e : new HttpError(e instanceof HeadsetError ? 409 : 400, (e as Error).message);
    }
    return href;
  }

  /** The adb Headset setup installed, found at each use so a tool installed meanwhile counts. Tests replace it. */
  headsetAdb: () => Promise<HeadsetLink> = async () => {
    const exe = await pinnedAdb(this.workspace);
    return new HeadsetLink({ run: exe ? execAdb(exe) : null, hold: exe ? adbHolder(exe) : undefined, wifi: wifiAddressFile(path.join(dataDir(), 'headset-wifi.json')) });
  };
  private headsetStatusByConnection = new Map<string, Promise<HeadsetStatus>>();
  private headsetStatusReads = new Set<Promise<void>>();
  /** Closed when the Headset packager a read captured is retired; a new one stands for the next. `last` holds what that generation's completed reads verified per connection and adb device session, so a newer generation's poll cannot overwrite what a delayed old poll falls back on; it is never sent to a page. */
  private headsetFence: HeadsetFence = { closed: false, last: new Map() };
  private closeHeadsetFence(): void { this.headsetFence.closed = true; this.headsetFence = { closed: false, last: new Map() }; }
  private headsetStatusRead: { connection: HeadsetConnection; availability: string; at: number; status: Promise<HeadsetStatus> } | null = null;
  /** Pages ask every few seconds, so one `adb devices` reading serves them all for a second. */
  headsetStatus(connection: HeadsetConnection): Promise<HeadsetStatus> {
    const services = this.pluginServicesAvailability(), availability = JSON.stringify(services), read = this.headsetStatusRead;
    if (read && read.connection === connection && (this.swapView || read.availability === availability && Date.now() - read.at < 1_000)) return read.status;
    const key = JSON.stringify(connection);
    // During a swap the previous generation's last status of this connection stands; none cached means adb alone is asked, never a retiring service's callback.
    if (this.swapView) return this.headsetStatusByConnection.get(key) ?? this.headsetAdb().then(link => link.status(connection));
    const runtime = this.headsetRuntime(), fence = this.headsetFence;
    let seen: string | null = null;
    const status = this.headsetAdb().then(link => link.status(connection, runtime ? (serial, identity) => { seen = identity; return this.headsetPackagerCall(fence, async () => {
      const state = await this.headsetRuntimeOn(link, serial, runtime).catch(() => null);
      // Only a copy whose build number differs from this PC's runtime is outdated; an unreadable build number is not.
      const build = state?.identity && state.remote ? await link.runtimeVersion(serial, state.remote).catch(() => null) : null;
      const outdated = !!state?.identity && headsetRuntimeOutdated(state.identity.version, build);
      return { installed: !!state?.identity, termsUrl: runtime.termsUrl, ...(state?.foreign ? { reason: FOREIGN_RUNTIME } : {}), ...(outdated ? { outdated: true } : {}) };
    }).then(verified => { if (identity !== null) fence.last.set(key, { identity, runtime: verified }); return verified; }); } : undefined)).then(async found => {
      if (runtime && !found.runtime && !fence.closed) found = { ...found, runtime: { installed: false, termsUrl: runtime.termsUrl } };
      // A poll whose packager was retired mid-read could not ask it: the last runtime status verified for the same adb device stands, never one of another device of the same model.
      if (fence.closed && !found.runtime && seen !== null) {
        const last = fence.last.get(key);
        if (last?.identity === seen) found = { ...found, runtime: last.runtime };
      }
      if (found.tools) return found;
      const step = await this.headsetToolsStep().catch(() => undefined);
      if (step?.state !== 'missing' || !step.installable) return found;
      const setup: HeadsetToolsSetup = { label: step.label, ...(step.detail ? { detail: step.detail } : {}), ...(step.termsUrl ? { termsUrl: step.termsUrl } : {}) };
      return { ...found, reason: HEADSET_ANDROID_TOOLS, setup };
    });
    this.headsetStatusRead = { connection, availability, at: Date.now(), status };
    this.headsetStatusByConnection.set(key, status);
    return status;
  }
  /** A swap lets a call already made on the Headset packager end before that packager closes. Only such calls are drained: the rest of a read may wait for the swap itself. */
  private headsetPackagerCall<T>(fence: HeadsetFence, call: () => Promise<T>): Promise<T> {
    // A read that paused (for example in adb) and reaches its callback after the packager was retired never calls it.
    if (fence.closed) return Promise.reject(new Error('Plugin services were replaced'));
    const running = call(), open = running.then(() => {}, () => {}).finally(() => this.headsetStatusReads.delete(open));
    this.headsetStatusReads.add(open);
    return running;
  }

  /** Headset setup's platform-tools step as the Headset packager reports it; undefined without that packager. */
  private headsetToolsStep(): Promise<PackagerSetupStep | undefined> {
    return this.withPluginServices(async () => {
      const packager = packagerFor(this.packagers, 'headset')?.packager;
      const status = packager?.setupStatus ? await this.headsetPackagerCall(this.headsetFence, async () => packager.setupStatus!()) : undefined;
      return validSetupStatus(status) ? status.steps?.find(step => step.id === HEADSET_TOOLS_STEP) : undefined;
    });
  }

  /** Installs Headset setup's platform-tools step from the Run tab, after its license, as the Build tab's checklist does. */
  async headsetToolsSetup(acceptTerms: boolean) {
    return this.withPluginServices(async () => {
      const packager = packagerFor(this.packagers, 'headset')?.packager, step = await this.headsetToolsStep();
      if (!packager?.setup || !step || step.state !== 'missing' || !step.installable) throw new HttpError(409, 'Android platform-tools cannot be installed here now; open Setup on the Build tab');
      if (step.termsUrl && !acceptTerms) throw new HttpError(409, 'accept the license before installing', { termsUrl: step.termsUrl });
      return jobSummary(this.startJob('packager-setup', null, `Install ${step.label} (${packager.name})`, async ctx => {
        try {
          await packager.setup!({ log: ctx.line, acceptTerms, step: HEADSET_TOOLS_STEP, signal: ctx.signal });
          // Asked of the packager directly: the shared services gate would refuse a check from inside this job.
          const raw = await packager.setupStatus!();
          if ((validSetupStatus(raw) ? raw.steps?.find(item => item.id === HEADSET_TOOLS_STEP) : undefined)?.state !== 'ready') throw new Error(`${step.label} is not ready after installing`);
          ctx.line(`${step.label} is ready.`);
          return { platform: packager.name, step: HEADSET_TOOLS_STEP };
        } catch (error) { throwIfJobCancelled(ctx); throw error; }
        finally { this.headsetStatusRead = null; }
      }));
    });
  }

  private headsetRuntime() { return packagerFor(this.shownPackagers, 'headset')?.packager.developmentRuntime; }
  private previewModels: Promise<string> | null = null;
  /**
   * The verified controller models the Pointer preview draws, staged once into a folder of this panel run and removed when
   * the panel ends. A failed staging is tried again by the next request.
   */
  controllerPreviewFolder(): Promise<string> {
    this.previewModels ??= (async () => {
      const root = path.join(this.headsetRuntimeRoot(), 'controller-preview'); await fs.mkdir(root, { recursive: true });
      const folder = await fs.mkdtemp(path.join(root, 'pv-'));
      try { await stageControllerModels(folder, { repo: this.repo }); return path.join(folder, 'xr-controllers'); }
      catch (error) { await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 }); throw error; }
    })();
    this.previewModels.catch(() => { this.previewModels = null; });
    return this.previewModels;
  }
  private headsetRuntimeRoot() { return path.join(dataDir(), 'headset-development-runtime'); }
  private headsetRuntimeSigners = new Map<string, { remote: string; fingerprint: string }>();
  private headsetRuntimeApks = new Map<string, string>();
  private headsetSignerReads = new Map<string, Promise<string>>();
  private async headsetRuntimeOn(link: HeadsetLink, serial: string, runtime: HeadsetDevelopmentRuntime, timing?: HeadsetRunTiming): Promise<{ remote: string | null; identity?: HeadsetRuntimeIdentity; foreign?: boolean }> {
    const remote = await headsetStep(timing, 'Android runtime package lookup', () => link.runtimePackage(serial));
    if (!remote) return { remote };
    const identity = await headsetStep(timing, 'local runtime identity read', () => runtime.identity(this.headsetRuntimeRoot()));
    if (!headsetRuntimeIdentity(identity)) return { remote, foreign: true };
    const cached = this.headsetRuntimeSigners.get(serial);
    let fingerprint: string;
    if (cached?.remote === remote) fingerprint = cached.fingerprint;
    else {
      const key = `${serial}\0${remote}`, inFlight = this.headsetSignerReads.get(key);
      const verify = inFlight ?? this.inspectHeadsetRuntime(link, serial, remote, runtime, timing).finally(() => this.headsetSignerReads.delete(key));
      if (!inFlight) this.headsetSignerReads.set(key, verify);
      fingerprint = await (inFlight ? headsetStep(timing, 'join runtime verification', () => verify) : verify);
      if (this.headsetRuntimeSigners.size >= 8) this.headsetRuntimeSigners.clear();
      this.headsetRuntimeSigners.set(serial, { remote, fingerprint });
    }
    return fingerprint === identity.fingerprint ? { remote, identity } : { remote, foreign: true };
  }
  private async inspectHeadsetRuntime(link: HeadsetLink, serial: string, remote: string, runtime: HeadsetDevelopmentRuntime, timing?: HeadsetRunTiming): Promise<string> {
    if (this.headsetRuntimeApks.size) {
      const bytes = await headsetStep(timing, 'installed APK digest', () => link.runtimeDigest(serial, remote).catch(() => null));
      const fingerprint = bytes && this.headsetRuntimeApks.get(bytes);
      if (fingerprint && await headsetStep(timing, 'recheck digested APK identity', () => link.runtimePackage(serial)) === remote) {
        timing?.mark('verified APK bytes reused');
        return fingerprint;
      }
    }
    const temporary = await fs.mkdtemp(path.join(this.headsetRuntimeRoot(), '.inspect-'));
    try {
      const apk = path.join(temporary, 'installed.apk');
      await headsetStep(timing, 'pull installed APK for verification', () => link.runtimeSigner(serial, remote, apk));
      const digest = async () => {
        const stat = await fs.stat(apk);
        return stat.isFile() && stat.size <= 16 * 1024 * 1024 ? createHash('sha256').update(await fs.readFile(apk)).digest('hex') : null;
      };
      const before = await digest();
      const fingerprint = await headsetStep(timing, 'inspect installed APK signature', () => runtime.inspect(apk));
      if (before) {
        if (before !== await digest()) throw new HeadsetError('The installed XR Build Dev changed during verification');
        if (this.headsetRuntimeApks.size >= 8) this.headsetRuntimeApks.clear();
        this.headsetRuntimeApks.set(before, fingerprint);
      }
      return fingerprint;
    } finally { await fs.rm(temporary, { recursive: true, force: true }); }
  }
  async headsetRuntimeSetup(connection: HeadsetConnection, acceptTerms: boolean) {
    if (!acceptTerms) throw new HttpError(400, 'Accept the Meta Platform Technologies SDK license before installing XR Build Dev');
    if (this.runner.busy) throw new HttpError(409, 'Stop the current Run before installing XR Build Dev');
    return this.withPluginServices(async () => {
      const runtime = this.headsetRuntime();
      if (!runtime) throw new HttpError(409, 'XR Build Dev is unavailable in this Headset plugin');
      return jobSummary(this.startJob('headset-runtime', null, 'Install XR Build Dev', async ctx => {
        try {
          const link = await this.headsetAdb(), serial = await link.connect(connection, () => {});
          const state = await this.headsetRuntimeOn(link, serial, runtime);
          if (state.foreign) throw new HeadsetError(FOREIGN_RUNTIME);
          if (state.identity) return { installed: true };
          const apk = await runtime.prepare(this.headsetRuntimeRoot(), { acceptTerms, log: ctx.line, signal: ctx.signal });
          ctx.signal?.throwIfAborted();
          if (this.runner.busy) throw new HeadsetError('XR Build Dev is ready on this PC. Stop the current Run and use Install again.');
          if (!headsetRuntimeIdentity(apk)) throw new HeadsetError('XR Build Dev did not produce a verified local APK');
          await link.installRuntime(serial, apk.apk);
          this.headsetRuntimeSigners.delete(serial);
          if (!(await this.headsetRuntimeOn(link, serial, runtime)).identity) throw new HeadsetError('XR Build Dev could not be verified after install');
          ctx.line('XR Build Dev is ready on the selected Quest.');
          return { installed: true };
        } catch (error) {
          if (error instanceof RuntimePackageLookupError) ctx.line(`[Quest] ${error.message}`);
          throw error;
        } finally { this.headsetStatusRead = null; }
      }));
    });
  }

  /** Removes the XR Build Dev copy on the connected Quest, whoever signed it, after the person asked for Remove. */
  async headsetRuntimeRemove(connection: HeadsetConnection) {
    if (this.runner.busy) throw new HttpError(409, 'Stop the current Run before removing XR Build Dev');
    return this.withPluginServices(async () => {
      const runtime = this.headsetRuntime();
      if (!runtime) throw new HttpError(409, 'XR Build Dev is unavailable in this Headset plugin');
      const link = await this.headsetAdb(), serial = await link.connect(connection, () => {});
      const remote = await link.runtimePackage(serial);
      if (!remote) throw new HttpError(409, 'XR Build Dev is not installed on the selected Quest');
      await link.uninstallRuntime(serial, remote);
      this.headsetRuntimeSigners.delete(serial);
      this.headsetStatusRead = null;
      return { removed: true };
    });
  }

  private headsetStartup: ManualHeadsetStartup | null = null;
  private headsetSourceOrigin: string | null = null;
  private headsetCleanup: Promise<void> = Promise.resolve();
  private retireHeadset: (() => void) | null = null;
  private retryHeadsetTab: (() => Promise<unknown>) | null = null;

  headsetFrame(origin: string, input: HeadsetReport | null): number {
    return this.headsetStartup?.receive(origin, input) ?? 404;
  }

  headsetControllerAssets(pathname: string): { folder: string; file: string } | null {
    const active = this.previewProjection, assets = this.controllerAssets;
    if (!active?.headsetBuilt || !assets || assets.route !== active.route) return null;
    const prefix = `${assets.route}xr-controllers/`;
    return pathname.startsWith(prefix) ? { folder: path.join(assets.folder, 'xr-controllers'), file: pathname.slice(prefix.length) } : null;
  }

  headsetBuiltPreview(address: URL) {
    const active = this.previewProjection;
    if (!active?.headsetBuilt || (address.pathname !== active.route && address.pathname !== `${active.route}index.html`)) return undefined;
    return this.headsetPageCurrent(address) ? active.headsetBuilt : undefined;
  }

  headsetPageCurrent(address: URL): boolean {
    if (address.searchParams.has('app-icon') || !this.inActivePreview(address)) return false;
    const fromGateway = this.headsetSourceOrigin === address.origin && address.searchParams.get('app-headset-entry') === 'runtime';
    const target = fromGateway ? new URL(address.pathname + address.search, HEADSET_RUNTIME_ORIGIN) : address;
    return this.headsetStartup?.matches(target) === true;
  }

  private headsetWarm?: WarmHeadset;
  private headsetWarmDrain = Promise.resolve();
  private headsetWarmKey(project: string, mode: RunMode, connection: HeadsetConnection) { return JSON.stringify([project, mode, connection]); }

  clearHeadsetWarm(): void {
    const warm = this.headsetWarm; this.headsetWarm = undefined;
    if (warm) this.retireHeadsetWarm(warm);
  }
  private retireHeadsetWarm(warm: WarmHeadset): void {
    clearTimeout(warm.expires);
    warm.abort.abort();
    this.releaseWarmHeadsetTransport(warm);
  }
  private releaseWarmHeadsetTransport(warm: WarmHeadset): void {
    const transport = warm.transport; warm.transport = undefined;
    const cleanup = Promise.allSettled([warm.mapping, transport?.listener.close(), transport?.release(Date.now() + 850)]);
    this.headsetWarmDrain = Promise.all([this.headsetWarmDrain, cleanup]).then(() => {});
  }
  private takeHeadsetWarm(project: string, mode: RunMode, connection: HeadsetConnection): WarmHeadset | undefined {
    const warm = this.headsetWarm;
    if (!warm || warm.key !== this.headsetWarmKey(project, mode, connection) || (!warm.dev && !warm.transport)) { this.clearHeadsetWarm(); return; }
    this.headsetWarm = undefined;
    if (!warm.transport && warm.mapping) this.releaseWarmHeadsetTransport(warm);
    return warm; // expiry remains in force until the resources are transferred or released
  }

  /** A hint, not an admission: limited to the currently saved Headset selection and already installed tooling. */
  prepareHeadsetWarm(project: string, mode: RunMode, connection: HeadsetConnection): void {
    const key = this.headsetWarmKey(project, mode, connection);
    if (this.headsetWarm?.key === key) return;
    this.clearHeadsetWarm();
    const idle = () => !this.disposing && !this.quitPending && !this.restartPending && !this.restartPreparing && !this.runner.busy
      && !this.preparingPreview && !this.preparingNativeRun && !this.changingPlugins && !this.preparingRebuild && !this.maintainingCache && !this.jobs.active().length;
    if (!idle()) return;
    const abort = new AbortController();
    const warm: WarmHeadset = { key, abort, expires: setTimeout(() => {
      if (this.headsetWarm === warm) this.headsetWarm = undefined;
      this.retireHeadsetWarm(warm);
    }, 60_000).unref() };
    this.headsetWarm = warm;
    const current = () => this.headsetWarm === warm && !abort.signal.aborted && idle();
    void (async () => {
      const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects, scopedProjectFolder(project));
      const p = catalog.projects.find(({ project: app }) => app.id === project)?.project;
      if (!p?.manifest || p.manifest.kind !== 'app' || p.stateProblem || isArchivedId(p.id) || !current() || (await this.runSettings.slot(p)).platform !== 'headset' || !current()) return;
      if (mode === 'dev' && !p.readOnly && p.manifest.scripts?.dev) void prepareHeadsetDev({ projectDir: p.dir, devScript: p.manifest.scripts.dev,
        devEnv: embeddedProjectEnvironment(this.repo, this.projects, p) ?? this.appEnv(), devEnvIsolated: !!p.workingRoot }, abort.signal).then(dev => {
        if (dev && current()) warm.dev = dev;
        else dev?.close();
      }).catch(() => {});
      const capability = this.headsetRuntime();
      if (!capability) return;
      const link = await this.headsetAdb();
      const device = await link.existingTransport(connection);
      if (!device || !current()) return;
      const [browser, runtime] = await Promise.all([link.selectLaunch(device.serial), this.headsetRuntimeOn(link, device.serial, capability)]);
      if (!runtime.remote || !runtime.identity || !current()) return;
      const verified = { remote: runtime.remote, identity: runtime.identity };
      await this.headsetWarmDrain;
      if (!current()) return;
      warm.mapping = (async () => {
        const listener = await reserveHeadsetRuntimeGateway();
        let release: WarmHeadsetTransport['release'] | undefined;
        try {
          if (!current()) return;
          release = await link.reverseRuntime(device.serial, listener.port, 850);
          if (!current()) return;
          warm.transport = { device, browser, runtime: verified, listener, release };
        } finally {
          if (!warm.transport) await Promise.allSettled([listener.close(), release?.(Date.now() + 850)]);
        }
      })().catch(() => {});
      await warm.mapping;
    })().catch(() => {});
  }

  private async checkHeadsetForRun(connection: HeadsetConnection, current: () => boolean, timing?: HeadsetRunTiming, warm?: WarmHeadset, allowConnect = true, previous = this.headsetCleanup) {
    const check = () => { if (!current()) throw new HeadsetError('Headset Run stopped'); };
    await headsetStep(timing, 'previous transport cleanup', () => previous);
    check();
    const retry = this.retryHeadsetTab;
    this.retryHeadsetTab = null;
    if (retry) await headsetStep(timing, 'old browser tab cleanup', retry);
    check();
    if (this.jobs.active().some(job => job.kind === 'packager-setup')) throw new HeadsetError('Wait for headset setup to finish before running');
    const link = await headsetStep(timing, 'Android tools lookup', () => this.headsetAdb());
    check();
    const capability = this.headsetRuntime();
    const prepared = warm?.transport;
    if (prepared && capability) {
      const { device, listener, runtime } = prepared;
      const matches = await Promise.resolve(headsetStep(timing, 'prepared transport recheck', async () => {
        const requireMatch = (match: boolean) => { if (!match) throw new Error('Prepared connection changed'); };
        await Promise.all([
          link.existingTransport(connection).then(attached => requireMatch(attached?.serial === device.serial && attached.id === device.id)),
          link.holdsRuntimeReverse(device.serial, listener.port).then(requireMatch),
          this.headsetRuntimeOn(link, device.serial, capability, timing).then(identity => requireMatch(identity.remote === runtime.remote
            && identity.identity?.fingerprint === runtime.identity.fingerprint)),
        ]);
        return true;
      })).catch(() => false);
      check();
      if (matches && !listener.closed && warm?.transport === prepared) {
        if (connection === 'wifi') await link.rememberWifi(device.serial);
        check();
        return { link, serial: device.serial, browser: prepared.browser, runtime, prepared };
      }
    }
    // Do not change Wi-Fi ADB mode until the normal Play path takes over.
    if (connection === 'wifi' && !allowConnect) return null;
    const serial = await headsetStep(timing, 'Quest connection check', () => link.connect(connection, text => { if (current()) this.runner.note(text); }, timing));
    check();
    const [browser, runtime] = await Promise.all([
      headsetStep(timing, 'fallback browser check', () => link.selectLaunch(serial)),
      capability ? headsetStep(timing, 'signed runtime check', () => this.headsetRuntimeOn(link, serial, capability, timing).catch(() => null)) : null,
    ]);
    check();
    return { link, serial, browser, runtime, prepared: undefined };
  }

  private async openOnHeadset(connection: HeadsetConnection, address: string, ports: number[], started: (child: ChildProcess) => void, current: () => boolean, timing?: HeadsetRunTiming, checked?: ReturnType<Panel['checkHeadsetForRun']>, warm?: WarmHeadset): Promise<ChildProcess> {
    const defer = <T,>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>(done => { resolve = done; });
      return { promise, resolve };
    };
    const previous = this.headsetCleanup;
    const transport = checked ?? this.checkHeadsetForRun(connection, current, timing, warm);
    const cleanup = defer<void>();
    this.headsetCleanup = cleanup.promise;
    let holder: ChildProcess | undefined;
    const mappings: ((deadline?: number) => Promise<void>)[] = [];
    const stopped = () => new HeadsetError('Headset Run stopped');
    const note = (text: string) => this.runner.note(text);
    try {
      const result = await transport;
      if (!current()) throw stopped();
      const { link, serial, browser, runtime, prepared } = result ?? (await this.checkHeadsetForRun(connection, current, timing, undefined, true, previous))!;
      this.headsetShot = { link, serial };
      const reserved = prepared && warm?.transport === prepared && !prepared.listener.closed ? prepared : undefined;
      if (warm?.transport && !reserved) this.releaseWarmHeadsetTransport(warm);
      if (!current()) throw stopped();
      if (this.jobs.active().some(job => job.kind === 'packager-setup')) throw new HeadsetError('Wait for headset setup to finish before running');
      const dev = ports.length > 1, upstream = new URL(address);
      const panelPorts = ports.slice(0, 1);
      await headsetStep(timing, 'panel reverse mapping', () => link.reverse(serial, panelPorts));
      mappings.push(until => link.unreverse(serial, panelPorts, until));
      if (!current()) throw stopped();
      const child = holder = link.hold(serial);
      if (!child.pid) child.once('error', () => {});
      let closed = false, retired = false, devMapped = false, switching = false;
      let gateway: Awaited<ReturnType<typeof openHeadsetRuntimeGateway>> | undefined;
      let releaseGateway: ((deadline?: number) => Promise<void>) | undefined;
      let operation: Promise<void> | undefined;
      let preparingAt = 0;
      let preparation = 'opening the loopback gateway';
      const live = () => current() && !closed && !retired;
      class RuntimeLaunchCrash extends HeadsetError {
        constructor() { super('Meta Browser crashed before loading XR Build Dev'); }
      }
      type Attempt = { startup: ManualHeadsetStartup; lane: HeadsetLaunch; companions: AbortController; ready: ReturnType<typeof defer<string | null>>; progress?: HeadsetRuntimeProgress; command?: Promise<void>; sent: boolean; settled: boolean; tidying?: Promise<void>; drew: boolean };
      let active: Attempt | undefined, retriedCrash = false;
      const warn = (message: string) => { note(message); this.runner.previewFailure(child, message); };
      const finish = async (item: Attempt, deadline: number, crashed = false) => {
        item.ready.resolve('Headset Run stopped');
        item.startup.revoke(); item.companions.abort();
        await Promise.all([item.tidying, item.startup.drained(950), item.command && within(item.command, 650, 'Headset launch reply').catch(() => {})]);
        if (this.headsetStartup === item.startup) { this.headsetStartup = null; this.headsetSourceOrigin = null; }
        if (!item.sent || crashed) return;
        const close = (until: number) => link.closeOwnedPage(serial, item.startup.address, item.lane, until);
        if (item.lane.entry === 'runtime' && runtime?.remote) {
          // End the SDK lease/session and close the exact page first. Killing the signed launcher can tear down a
          // Custom Tab, so use it only if the owned run could not be closed cleanly, never before a new VIEW.
          const result = await close(deadline - 700).catch(() => 'unavailable');
          if (result === 'unavailable' || (result === 'absent' && !item.progress?.pageStarted))
            await link.resetRuntime(serial, runtime.remote).catch(() => {});
        } else {
          const result = await close(deadline);
          if (result === 'unavailable' || (result === 'absent' && !item.settled)) this.retryHeadsetTab = () => close(Date.now() + 2_500);
        }
      };
      const releaseRuntime = async (deadline?: number) => {
        const unmap = releaseGateway; releaseGateway = undefined;
        const owned = gateway; gateway = undefined;
        await Promise.allSettled([unmap?.(deadline), owned?.close()]);
      };
      const start = async (lane: HeadsetLaunch) => {
        if (!live()) throw stopped();
        const automatic = lane.entry === 'runtime';
        if (!automatic && dev && !devMapped) {
          const devPorts = ports.slice(1);
          await headsetStep(timing, 'Dev reverse mapping', () => link.reverse(serial, devPorts));
          if (!live()) { await link.unreverse(serial, devPorts).catch(() => {}); throw stopped(); }
          mappings.push(until => link.unreverse(serial, devPorts, until));
          devMapped = true;
        }
        const launchAddress = automatic ? new URL(upstream.pathname + upstream.search, HEADSET_RUNTIME_ORIGIN) : new URL(upstream);
        launchAddress.searchParams.set('app-headset-entry', lane.entry);
        if (automatic) launchAddress.searchParams.set('app-xr', 'enter');
        const ready = defer<string | null>();
        const progress = automatic ? new HeadsetRuntimeProgress(dev ? 'dev' : 'built') : undefined;
        let item: Attempt | undefined;
        const startup = new ManualHeadsetStartup(launchAddress.href, readiness => {
          if (!item || active !== item || !live()) return;
          this.runner.headsetReadiness(child, automatic ? { ...readiness, automatic: true } : readiness);
          if (!automatic && readiness.pageLoaded && !item.tidying) {
            timing?.mark('manual page ready');
            item.tidying = link.closeEmptyCompanions(serial, startup.address, lane, Date.now() + 1_800, item.companions.signal);
          }
          if (readiness.frameReady && !item.drew) {
            item.drew = true; ready.resolve(null);
            progress?.mark('frame');
            timing?.mark('first immersive frame');
            timing?.finish?.('first frame');
            note(progress ? `Headset app drew its first immersive frame (XR Build Dev: ${progress.describe()})` : 'Headset app drew its first immersive frame');
          }
          if (readiness.stage === 'enter' || readiness.stage === 'opening') item.drew = false;
        }, message => {
          if (!item || active !== item || !live()) return;
          if (automatic) { ready.resolve(message); if (!switching) change(false, new HeadsetError(message)); return; }
          warn(message); retire(); child.kill();
        }, automatic && dev ? 45_000 : undefined);
        item = active = { startup, lane, companions: new AbortController(), ready, progress, sent: false, settled: false, drew: false };
        this.headsetStartup = startup;
        this.headsetSourceOrigin = automatic ? upstream.origin : null;
        this.runner.headsetReadiness(child, { stage: 'opening', pageLoaded: false, frameReady: false, ...(automatic ? { automatic: true } : {}) });
        const attempt = item, crash = defer<RuntimeLaunchCrash>();
        const launch = async () => {
          const waiting = () => live() && active === attempt && !progress?.pageStarted;
          const sent = (deviceTime: number | null = null) => {
            attempt.sent = true;
            timing?.mark('VIEW sent');
            if (automatic && deviceTime !== null) void link.runtimeLaunchCrashed(serial, deviceTime, attempt.companions.signal, waiting).then(confirmed => {
              if (confirmed && waiting()) crash.resolve(new RuntimeLaunchCrash());
            });
          };
          if (automatic) await link.openRuntime(serial, startup.address, runtime!.remote!, () => live() && active === attempt, sent);
          else { sent(); await link.open(serial, startup.address, lane); }
        };
        attempt.command = Promise.resolve(headsetStep(timing, 'Android launch reply', launch)).finally(() => { attempt.settled = true; });
        if (!automatic) { await attempt.command; return; }
        try {
          const result = await progress!.wait(Promise.race([ready.promise, attempt.command.then(() => ready.promise), crash.promise.then(error => { throw error; })]));
          if (result) throw new HeadsetError(result);
        } finally { attempt.companions.abort(); }
      };
      const startRuntime = async () => {
        try { await start(XR_BUILD_DEV); }
        catch (error) {
          if (!(error instanceof RuntimeLaunchCrash) || retriedCrash || !live() || !active) throw error;
          retriedCrash = true;
          const item = active; active = undefined;
          timing?.mark('XR Build Dev crash confirmed');
          await finish(item, Date.now() + 1_000, true);
          if (!live()) throw stopped();
          note('XR Build Dev: Meta Browser crashed before loading; retrying once.');
          await start(XR_BUILD_DEV); // A fresh lease; the retired address can never enter XR.
        }
      };
      const fallback = async (error: unknown) => {
        const item = active; active = undefined;
        const reason = error instanceof HeadsetError || error instanceof HeadsetRuntimeTimeout ? error.message : 'could not prepare the local launcher or gateway';
        const lastStage = item?.progress?.describe() ?? `${preparation} after ${((performance.now() - preparingAt) / 1000).toFixed(1)}s`;
        note(`XR Build Dev fallback: ${reason}; last stage: ${lastStage}`);
        if (item) await finish(item, Date.now() + 3_000, error instanceof RuntimeLaunchCrash);
        await releaseRuntime();
        if (!live()) throw stopped();
        warn(error instanceof RuntimeLaunchCrash
          ? 'Meta Browser crashed. Close its error dialog in the headset if it is still open.'
          : 'XR Build Dev could not start immersive mode. Switching to Meta Browser.');
        await start(browser);
      };
      function change(reload: boolean, reason?: HeadsetError) {
        if (!live() || switching || active?.lane.entry !== 'runtime') return;
        switching = true;
        operation = (async () => {
          if (!reload) { await fallback(reason); return; }
          const item = active!; active = undefined;
          await finish(item, Date.now() + 3_000);
          if (!live()) throw stopped();
          try { await startRuntime(); }
          catch (error) { if (live()) await fallback(error); }
        })().catch(() => { if (live()) { warn('Could not reopen the headset app'); child.kill(); } }).finally(() => { switching = false; });
      }
      const retire = () => {
        if (retired) return;
        retired = true;
        if (active) { active.startup.revoke(); active.ready.resolve('Headset Run stopped'); active.companions.abort(); }
        void (async () => {
          const item = active; active = undefined;
          const deadline = Date.now() + 3_000;
          await Promise.allSettled([item && finish(item, deadline - 300), operation && within(operation, 800, 'Headset launch cleanup')]);
          await releaseRuntime(deadline);
          await Promise.allSettled(mappings.map(release => release(deadline)));
        })().finally(() => {
          if (this.retireHeadset === retire) this.retireHeadset = null;
          cleanup.resolve();
        });
      };
      child.once('close', () => {
        closed = true;
        if (current()) this.runner.previewFailure(child, this.runner.state().warning ?? 'Lost the connection to the headset');
        retire();
      });
      this.retireHeadset = retire;
      started(child);
      switching = true;
      operation = (async () => {
        if (runtime?.identity && runtime.remote) {
          preparingAt = performance.now();
          try {
            const identity = runtime.identity;
            if (reserved && warm?.transport === reserved) {
              warm.transport = undefined;
              gateway = reserved.listener;
              releaseGateway = reserved.release;
              timing?.mark('prepared gateway reused');
            }
            gateway = await headsetStep(timing, 'gateway listening', () => openHeadsetRuntimeGateway({ identity, upstream, dev,
              matchLaunch: url => active?.lane.entry === 'runtime' && active.startup.matches(url),
              documentHeaders: () => timing?.mark('gateway received document headers'),
              transfer: timing ? (bytes, compressed, notModified) => timing.transfer(bytes, compressed, notModified) : undefined,
              progress: (stage, module) => {
                if (active?.progress?.mark(stage, module) && (stage === 'document' || stage === 'html' || stage === 'module' || stage === 'dal')) timing?.mark(stage === 'module' ? 'first Dev script served' : stage);
              },
              frame: report => {
                const result = this.headsetFrame(HEADSET_RUNTIME_ORIGIN, report);
                if (result === 204) switch (report?.stage) {
                  case 'boot': case 'loaded': case 'xr-requested': case 'session': case 'script-error': case 'page-error': case 'page-rejection':
                    if (active?.progress?.mark(report.stage)) timing?.mark(report.stage);
                    break;
                }
                return result;
              }, reload: () => change(true) }, releaseGateway ? reserved?.listener : undefined));
            if (!live()) { await releaseRuntime(); throw stopped(); }
            if (!releaseGateway) {
              preparation = 'mapping the device gateway port';
              const port = gateway.port;
              await this.headsetWarmDrain;
              if (!live()) throw stopped();
              releaseGateway = await headsetStep(timing, 'gateway reverse mapping', () => link.reverseRuntime(serial, port));
            }
            if (!live()) { await releaseRuntime(); throw stopped(); }
            await startRuntime();
          } catch (error) { if (!live()) throw stopped(); await fallback(error); }
        } else {
          if (runtime && 'foreign' in runtime && runtime.foreign) warn(FOREIGN_RUNTIME);
          await start(browser);
        }
      })().finally(() => { switching = false; });
      await operation;
      if (!live()) throw stopped();
      return child;
    } catch (error) {
      if (holder) holder.kill();
      else { await Promise.allSettled(mappings.map(release => release())); cleanup.resolve(); }
      throw error;
    }
  }

  /** flat: Orthographic managed camera; non-desktop displays also start mono and may switch live. */
  async run(p: Project, mode: RunMode, options: RunOptions = {}, prepared?: JobContext): Promise<void | Job> {
    const settings = await this.admitLaunch(p, 'native-run', options), launch = { ...options, settings };
    if (!prepared && await this.preparationNeeded({ action: 'run', native: true })) {
      if (await this.desktopSetup.isBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before running.');
      return this.startJob('run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => this.cancellableLaunch(ctx, async () => {
        await this.run(p, mode, launch, ctx);
        return { launched: true };
      }));
    }
    if (mode === 'dev' && !p.manifest?.scripts?.dev) throw new HttpError(409, `${p.id} has no dev script`);
    await this.waitForPluginChange();
    await this.synchronizePluginServices(true);
    const desktopSetupBusy = await this.desktopSetup.isBusy();
    this.refuseIfLaunchBlocked(p, this.launchState(p));
    if (this.jobs.active().some(job => job.kind === 'host-rebuild' || job.kind === 'run' && !prepared)) throw new HttpError(409, 'wait for the native rebuild to finish before running');
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before running');
    if (this.jobs.active().some(job => job.kind === 'desktop-setup') || desktopSetupBusy) throw new HttpError(409, 'wait for desktop setup to finish before running');
    if (p.readOnly && !prepared) this.refuseIfBusy(p.id);
    this.refuseCaptureConflict();
    this.clearHeadsetWarm();
    this.markWarmActivity('native-prepare'); this.preparingNativeRun = true;
    try {
      await withEmbeddedProjectLock(this.repo, this.projects, p, async () => {
        // Custom arguments run from editable sources, even when starting from a shipped build. Dev already needs those sources.
        const useWorkingSources = p.readOnly && !!p.manifest?.host?.args?.length;
        if (mode === 'dev' || p.workingRoot || useWorkingSources) p = await this.prepareProject(p);
        if (mode === 'built' && useWorkingSources) {
          if (prepared) await this.ensureBrowserBuild(p, this.editableManifest(p), prepared);
          else {
            const done = await this.jobs.wait(this.webBuild(p));
            if (done.state === 'failed') throw new HttpError(409, done.error ?? 'Project build failed');
          }
        }
        await this.prepareCatalogIcons(p, prepared);
        await this.runNative(p, mode, launch);
      }, release => this.holdProjectRun(release));
    }
    finally { this.preparingNativeRun = false; this.startQueuedUpdate(); }
  }

  private async nativeRecordedDocument(url: string, root: ManagedInputRoute): Promise<ManagedInputRoute | null> {
    if (!this.panelUrl) return null;
    const origin = new URL(this.panelUrl).origin;
    const ownRoot = nativeInputDocumentPolicy(url, root, origin, []); if (ownRoot) return ownRoot;
    const page = new URL(url); if (page.origin !== origin || !page.pathname.startsWith('/preview/')) return null;
    const catalog = await discoverProjectCatalog(this.repo, this.workspace, this.projects);
    const children = [];
    for (const { project: p } of catalog.projects) {
      if (isArchivedId(p.id) || !p.manifest || p.stateProblem || buildTargetOf(p.manifest) === 'webxr') continue;
      const prefix = projectPreviewRoute(p);
      let enabledKinds: string[] = [], label = p.manifest.name;
      if (page.pathname.startsWith(prefix)) {
        const m = await this.runSettings.savedManifest(p); enabledKinds = nativeInputKinds(selectionOf(m).inputs ?? []); label = m.name;
      }
      children.push({ prefix, generations: p.origin === 'bundled', appId: p.id,
        label: label.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 160).trim() || 'App', enabledKinds });
    }
    return nativeInputDocumentPolicy(url, root, origin, children);
  }

  private async runNative(p: Project, mode: RunMode, { settings, cameraView = false, handTimeline = false, hostLaunch, versionFrom }: RunOptions & { settings: AdmittedRunSettings }): Promise<void> {
    const m = await this.launchManifest(p, settings), { flat } = settings;
    if (p.readOnly && mode !== 'built') throw new HttpError(409, 'Embedded working sources are not prepared');
    const bundledOutput = p.workingRoot && mode === 'built' ? await effectiveProjectOutput(this.repo, this.workspace, p) : p.readOnly ? await requireProjectOutput(this.repo, this.workspace, p) : null;
    if (!p.readOnly && mode === 'dev') this.editableManifest(p);
    if (buildTargetOf(m) === 'webxr') throw new HttpError(409, `${p.id} is a WebXR headset app: open it in a browser, or build a package for the headset`);
    const fresh = await resolvedHostFreshness(this.repo, this.workspace);
    if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
    if (this.runner.busy) throw new HttpError(409, `${this.runner.projectId} is running: stop it first`);
    await this.runSettings.recheck(settings);
    const selection: ReturnType<typeof admittedSelection> & { handProfileRun?: RoleSelection['handProfileRun'] } = admittedSelection(settings);
    await this.requirePlatform(selection.platform);
    const runtime = resolveRun({ operation: 'host-runtime', backend: 'native', display: selection.display, flat });
    const debug = settings.debug && this.debugTools.managedConfig(settings.debug, settings.debug.preset, this.panelUrl ?? 'http://127.0.0.1:5180/');
    this.activeHandSource = selection.handSource;
    const chosen = [...selection.inputs ?? [], selection.display, selection.platform].filter((n) => n && !BUILTIN_PROVIDERS.has(n));
    const missing = await this.missingPlugins(chosen);
    if (missing.length) throw new HttpError(409, `plugin ${missing.join(', ')} is not built in the workspace: rebuild the host first`, { needsRebuild: true });
    if (mode === 'dev') {
      if (p.workingRoot) await this.ensureEffectiveDevInstalled(p); else await this.ensureDevInstalled();
    }
    const attemptedAt = Date.now();
    // The app's own cursor style and scale (Runtime > Mouse); unset, the runtime defaults.
    const cursor = resolveCursorStyle(m.cursor), cursorScale = isCursorScale(m.cursorScale) ? m.cursorScale : undefined;
    this.activeRun = { projectId: p.id, manifest: m };
    this.nativeHandPolicy = selection.handPolicy === 'off' ? 'off' : 'native';
    this.activeHandPresetId = selection.handPresetId;
    const nativeHands = new LiveHands(selection.handProfile!, selection.handRevision);
    nativeHands.envelope.correction = selection.handPolicy === 'off' ? null : await this.correctionArtifacts.prepare(this.repo, this.workspace, selection.handCorrection, nativeHands.envelope.runId, selection.handSource ? handProviderKey(selection.handSource) : 'native', new URL(this.panelUrl!).origin);
    this.setLiveHands(nativeHands, selection.handPostprocessing,
      { projectId: p.id, projectName: m.name, presetId: selection.handPresetId, presetName: selection.handPresetName }, selection.handCorrection);
    selection.handProfileRun = nativeHands.envelope;
    this.meshStatus = 'None';
    let meshRuntime: import('@app/runtime/core').MeshRuntime | null = null;
    if (selection.handPolicy !== 'off') {
      try {
        const state = { raw: { postprocessing: selection.handPostprocessing }, revision: selection.handRevision };
        const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
        const run = new HandMeshRun(() => ['https://app.local', ...(this.panelUrl ? [new URL(this.panelUrl).origin] : []), ...(this.runner.state().devUrl ? [new URL(this.runner.state().devUrl!).origin] : [])], status => { if (this.meshRun === run) this.meshStatus = status; }, { supervisor: path.join(path.dirname(fresh.exe), 'xrb-mesh-supervisor.exe'), beforeProcessor: () => this.meshRetirement.drain() });
        this.meshRun = run; this.meshStatus = 'Starting';
        meshRuntime = await run.start(null, {}, state.revision);
        this.applyMeshChoice(state, registry);
      } catch (error) { this.meshStatus = `Skeleton fallback: ${(error as Error).message}`; await this.stopMesh(); }
    }
    const nativeSelection = { ...selection, ...(debug ? { debug } : {}), ...(meshRuntime ? { handMeshRuntime: meshRuntime } : {}) };
    let rawSources: RawSource[] = [];
    if (selection.handPolicy === 'native') {
      try {
        const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
        rawSources = (selection.inputs ?? []).filter(name => !['none', 'mouse', 'keyboard'].includes(name)).map(runtimeName => {
          const rows = registry.providers.filter(row => row.available && row.runtimeName === runtimeName);
          if (rows.length !== 1) throw new Error('Unresolved raw source');
          const row = rows[0]; return { owner: row.owner, id: row.id, runtimeName, label: row.label, version: row.version };
        });
      } catch { /* Missing optional source proof leaves observation unavailable, never substitutes a provider. */ }
    }
    try {
      await this.runner.start({
        screenshotPlatform: selection.platform ? 'station' : 'desktop',
        projectId: p.id, projectName: m.name, logDir: appLogDir(this.workspace, p.id), ...(settings.notices.length ? { notices: [...settings.notices] } : {}), mode, debugLayoutIds: [...settings.debug?.layoutIds ?? []], handTimeline, hostLaunch, hostExe: fresh.exe, projectDir: p.dir, entryDir: bundledOutput?.entry ?? this.entryOf(p, m),
        acquisitionHelper: selection.handPolicy === 'native' ? path.join(path.dirname(fresh.exe), 'xrb-acquisition.exe') : undefined,
        rawSources,
        recordedInput: { enabledKinds: nativeInputKinds(selection.inputs ?? [], selection.handPolicy === 'native'), approveDocument: (url, root) => this.nativeRecordedDocument(url, root) },
        captureInputKinds:[...new Set((selection.inputs??[]).filter(n=>n!=='none').map(n=>rawSources?.some(s=>s.runtimeName===n)?'hands':n))],
        builtUrl: mode === 'built' && this.panelUrl
          ? compatibleLaunchUrl(`https://app.local/index.html?app-panel=${encodeURIComponent(this.panelUrl)}&app-project=${encodeURIComponent(p.id)}&app-mouse=${selection.inputs?.includes('mouse') ? '1' : '0'}&app-cursor=${cursor}${cursorScale !== undefined ? `&app-cursor-scale=${cursorScale}` : ''}${renderingLaunchParameters(renderForRuntime(m)).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}${appSettingsLaunchParameters(resolveAppSettings(m.appSettings, m.appSettingValues)).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}${closeButtonLaunchParameters(m.closeButton).map(([key, value]) => `&${key}=${value}`).join('')}&app-hand=${selection.handPolicy}&app-hand-profile-run=${nativeHands.envelope.runId}`).href : undefined,
        devScript: m.scripts?.dev, devEnv: embeddedProjectEnvironment(this.repo, this.projects, p) ?? this.appEnv(), devEnvIsolated: !!p.workingRoot, liveRuntime: await this.liveRuntime(p), panelUrl: this.panelUrl ?? undefined, mouseEnabled: selection.inputs?.includes('mouse') ?? true, handPolicy: selection.handPolicy, handPresetId: selection.handPresetId, handProfileRunId: nativeHands.envelope.runId, cursor, cursorScale, appSettings: resolveAppSettings(m.appSettings, m.appSettingValues), rendering: renderForRuntime(m), ...(typeof m.closeButton === 'boolean' ? { closeButton: m.closeButton } : {}), flat, switchView: runtime.external, cameraView,
        cameraAvailable: (selection.inputs ?? []).some((name) => !BUILTIN_PROVIDERS.has(name)),
        hostArgs: [`--title=${m.name}`, `--camera-projection=${runtime.cameraProjection}`, ...(await this.hostArgs(p, m, { fullscreen: settings.fullscreen, monitor: settings.bindings.monitor }, nativeSelection, versionFrom)), ...(runtime.view ? [`--view=${runtime.view}`] : [])],
        ...(settings.bindings.monitor?.kind === 'bound' ? { placement: { label: settings.bindings.monitorLabel } } : {}),
      });
      // start() includes dev-server preparation; sidecar readiness must not start the SDK deadline.
      this.meshRun?.appStarted();
    } catch (e) {
      if (!this.activeRun || this.activeRun.manifest === m) { this.endRun(); await this.stopMesh(); }
      const last = this.runner.state().last;
      const output = last?.projectId === p.id && last.endedMs >= attemptedAt ? last.lines : null;
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, (e as Error).message, output?.length ? output.join('\n') : undefined);
    }
  }

  /**
   * A plugin services update in flight (after a plugin setting or enable change) ends within moments: Run and Preview
   * wait for it instead of refusing. A restart, or an update still running after the limit, is refused as before.
   */
  pluginChangeWaitMs = PLUGIN_CHANGE_WAIT_MS;
  private async waitForPluginChange(limitMs = this.pluginChangeWaitMs, changing = () => this.changingPlugins || this.preparingRebuild): Promise<void> {
    const until = Date.now() + limitMs;
    while (changing() && !this.restartPending && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 200));
  }

  private launchState(p: Project): LaunchState {
    return {
      restartPending: this.restartPending, changingPlugins: this.changingPlugins || this.preparingRebuild, maintainingCache: this.maintainingCache,
      servicesPending: this.servicesPending, servicesProblem: this.servicesProblem ?? this.servicesOutdated, servicesNeedRestart: this.servicesNeedRestart,
      preparingNativeRun: this.preparingNativeRun, preparingPreview: this.preparingPreview, settingsSaving: this.settingsWrites.has(p.id),
    };
  }

  /** Refuses with the first specific cause; `details.reason` lets the UI offer Restart when only a restart helps. */
  private refuseIfLaunchBlocked(p: Project, state: LaunchState): void {
    const blocked = launchBlocker({ ...state, settingsSaving: this.savingHands || this.settingsWrites.has(p.id) });
    if (blocked) throw new HttpError(409, blocked.message, { reason: blocked.reason, restart: blocked.restart });
  }

  /**
   * Discovers publishers again after an account or prerequisite job, so the Publish tab and Settings follow a sign-in
   * without a restart. Only publishers are read again: their code and declarations did not change, and a full
   * service refresh would wait for every other job. A refresh already under way reads them anyway.
   */
  async rediscoverPublishers(): Promise<void> {
    if (this.changingPlugins || this.servicesPending || this.servicesSync) return;
    try { this.publishers = await discoverPublishers(this.workspace, this.repo); }
    catch (error) { log(`[panel] publishers not refreshed: ${(error as Error).message}`); return; }
    this.publicationStatuses.clear();
    this.hub.send('plugins-changed', {}); this.hub.send('projects-changed', {});
  }

  /** The publisher of plugin `pluginKey` named `name`, for its Settings actions. */
  private pluginPublisher(pluginKey: string, name: string) {
    const found = this.publishers.found.find(item => item.plugin?.key === pluginKey && item.publisher.name === name);
    if (!found) throw new HttpError(404, `plugin has no available publisher ${name}`);
    return found;
  }

  /** Sign in or Sign out as a job with the shared progress dialog; the panel never sees a credential. */
  async publisherAccountAction(pluginKey: string, name: string, action: 'sign-in' | 'sign-out'): Promise<Job> {
    return this.withPluginServices(async () => {
      const found = this.pluginPublisher(pluginKey, name), account = found.publisher.account;
      if (!account) throw new HttpError(409, `publisher ${name} has no account`);
      // Signing in needs the prerequisite; signing out is always possible, also while a later setup step is pending.
      if (action === 'sign-in' && found.setup && found.setup.state !== 'ready') throw new HttpError(409, found.setup.reason ?? 'Install the prerequisite first');
      if (action === 'sign-in' && found.account?.state === 'unavailable') throw new HttpError(409, found.account.problem ?? 'Sign-in is unavailable');
      const label = found.publisher.label ?? name;
      return this.startJob('publisher-account', null, `${action === 'sign-in' ? 'Sign in to' : 'Sign out of'} ${label}`, async ctx => {
        if (action === 'sign-in') {
          try { await account.signIn({ log: ctx.line, signal: ctx.signal ?? new AbortController().signal }); }
          catch (error) { throwIfJobCancelled(ctx); throw error; }
          throwIfJobCancelled(ctx);
          const after = await account.status();
          if (after?.state !== 'signedIn') throw new Error('The sign-in did not finish. Try again.');
          ctx.line(`Signed in to ${label}.`);
        } else {
          await account.signOut({ log: ctx.line });
          ctx.line(`Signed out of ${label}.`);
        }
        return { publisher: name, action };
      }, null, null, null, { key: `publisher-account\0${name}` });
    });
  }

  /** Install: the publisher's own setup as a job, successful only when its status then reports ready. */
  async publisherSetup(pluginKey: string, name: string): Promise<Job> {
    return this.withPluginServices(async () => {
      const found = this.pluginPublisher(pluginKey, name), publisher = found.publisher;
      if (!publisher.setup || !publisher.setupStatus) throw new HttpError(409, `publisher ${name} has no prerequisite to install`);
      const status = await readSetupStatus(publisher);
      if (status?.state !== 'setup-required') throw new HttpError(409, status?.state === 'ready' ? 'The prerequisite is already installed' : status?.reason ?? 'The prerequisite cannot be installed');
      const label = publisher.label ?? name;
      return this.startJob('publisher-setup', null, `Install the prerequisite of ${label}`, async ctx => {
        try { await publisher.setup!({ log: ctx.line, signal: ctx.signal ?? new AbortController().signal }); }
        catch (error) { throwIfJobCancelled(ctx); throw error; }
        throwIfJobCancelled(ctx);
        // Confirmed by asking again, never by the installer's exit code.
        const after = await readSetupStatus(publisher);
        if (after?.state !== 'ready') throw new Error(after?.reason ?? `The prerequisite of ${label} is not ready after installing`);
        ctx.line(`The prerequisite of ${label} is ready.`);
        return { publisher: name };
      }, null, null, null, { key: `publisher-setup\0${name}` });
    });
  }

  /** Options of a plugin's `choice` config field for the given values of the fields it depends on. */
  async pluginConfigChoices(pluginKey: string, fields: PluginSetting[], key: unknown, values: unknown): Promise<{ options: Array<{ value: string; label: string; detail?: string }>; problem?: string }> {
    const field = fields.find(item => item.key === key && item.type === 'choice');
    if (!field) throw new HttpError(400, 'key must name a choice field');
    if (values !== undefined && (!values || typeof values !== 'object' || Array.isArray(values))) throw new HttpError(400, 'values must be an object');
    const given = Object.fromEntries(Object.entries((values ?? {}) as Record<string, unknown>).filter(([name]) => field.dependsOn?.includes(name)));
    let dependencies: Record<string, SettingValue>;
    try { dependencies = validateSettings(fields, given); } catch { throw new HttpError(400, 'values must be valid configuration values'); }
    const source = this.publishers.found.find(item => item.plugin?.key === pluginKey && item.configChoices);
    if (!source) return { options: [], problem: 'Turn the plugin on to load these options.' };
    let raw: unknown;
    try { raw = await source.configChoices!(field.key, dependencies); }
    catch (error) { log(`[panel] ${pluginKey} options for ${field.key} unavailable: ${(error as Error).message}`); return { options: [], problem: 'The options could not be loaded. Try again.' }; }
    return normalizeConfigChoices(raw);
  }

  /**
   * A changed `choice` value must be one the plugin offers now for the values it depends on (as they will be saved). An
   * unchanged value, also one no longer offered, and an empty value are kept: Settings flags those instead.
   */
  private async checkChoiceValues(plugin: { key: string; id: string }, fields: PluginSetting[], changes: unknown, revision: unknown): Promise<void> {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !fields.some(field => field.type === 'choice')) return;
    const current = await readUserPluginConfigState(this.workspace, plugin.id, fields).catch(() => null);
    if (!current || current.revision !== revision) return; // the save itself reports the conflict
    const next = { ...current.values, ...(changes as Record<string, SettingValue>) };
    for (const field of fields.filter(item => item.type === 'choice' && Object.hasOwn(changes, item.key))) {
      const value = (changes as Record<string, unknown>)[field.key];
      if (value === '' || value === current.values[field.key]) continue;
      if (typeof value !== 'string') continue; // the save rejects it with the field's name
      const dependencies = Object.fromEntries((field.dependsOn ?? []).filter(key => next[key] !== undefined).map(key => [key, next[key]]));
      const { options } = await this.withPluginServices(() => this.pluginConfigChoices(plugin.key, fields, field.key, dependencies));
      if (!options.some(option => option.value === value)) throw new HttpError(400, `${field.label}: choose one of the offered options`, { fields: [{ field: field.key, message: `${field.label}: choose one of the offered options` }] });
    }
  }

  /** Declared user configuration for Settings; a malformed file is reported, never replaced. */
  private async pluginConfigView(plugin: { id: string; meta: { config?: PluginSetting[] } }): Promise<{ config?: PluginSetting[]; configValues?: Record<string, SettingValue>; configRevision?: string; configProblem?: string }> {
    const fields = plugin.meta.config;
    if (!fields?.length) return {};
    try {
      const state = await readUserPluginConfigState(this.workspace, plugin.id, fields);
      return { config: fields, configValues: state.values, configRevision: state.revision };
    } catch (error) { return { config: fields, configProblem: (error as Error).message }; }
  }

  /** An idle App settings write keeps launch and other per-project setting operations out until it settles. */
  async withAppSettingsWrite<T>(p: Project, write: () => Promise<T>): Promise<T> {
    this.assertProjectIdle(p);
    return this.withSettingsWrite(p.id, write);
  }

  /** Settings and organization cannot overlap launch preparation or that project's active work. */
  assertProjectIdle(p: Project): void {
    if (this.preparingNativeRun || this.preparingPreview || this.settingsWrites.has(p.id)) throw new HttpError(409, 'Wait for project launch/settings preparation');
    this.refuseIfBusy(p.id);
  }

  private refuseIfBusy(id: string): void {
    if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
    if (this.runner.projectId === id) throw new HttpError(409, `${id} is running: stop it first`);
    const busy = this.jobs.active().find((j) => j.projectId === id);
    if (busy) throw new HttpError(409, `${busy.title} is ${busy.state} for this project`);
  }

  /** Archive (projects/<section>/x -> projects/archive/x) or unarchive (back to its section). */
  private async move(p: Project, toArchive: boolean): Promise<void> {
    if (p.origin !== 'bundled') assertEditableProject(this.repo, this.projects, p);
    assertWritablePath(this.repo, this.projects, path.join(this.projects, 'xrb-panel.json'));
    const from = (await readLayout(this.projects, [])).archivedFrom?.[liveId(p.id)];
    for (const section of [ARCHIVE, UNSORTED, ...(from ? [from] : [])])
      assertWritablePath(this.repo, this.projects, path.join(this.projects, PROJECTS, section, path.basename(p.dir)));
    try {
      await withEmbeddedProjectLock(this.repo, this.projects, p, async () => {
        const live = (await discoverProjectCatalog(this.repo, this.workspace, this.projects)).projects.map(record => record.project).filter(project => !isArchivedId(project.id));
        const to = toArchive ? await archiveProject(this.projects, p, live) : await unarchiveProject(this.projects, p);
        log(`[projects] ${p.id} ${toArchive ? 'archived' : 'unarchived'}: ${path.relative(this.projects, to)}`);
      });
    } catch (e) {
      if (e instanceof MoveRefused) throw new HttpError(409, e.message);
      throw e;
    }
  }

  /** Recycle an ordinary project; never remove its embedded counterpart or durable working state. */
  async deleteProject(p: Project): Promise<void> {
    if (p.origin === 'bundled' || p.id.startsWith('bundled:')) throw new HttpError(409, 'Embedded projects cannot be deleted; archive instead');
    assertEditableProject(this.repo, this.projects, p);
    assertWritablePath(this.repo, this.projects, path.join(this.projects, 'xrb-panel.json'));
    this.refuseIfBusy(p.id);
    const rel = path.relative(await fs.realpath(this.projects), await fs.realpath(p.dir));
    // projects/<section>/x, or projects/archive/x
    const segs = rel.split(path.sep);
    if (segs.length !== 3 || segs[0] !== PROJECTS || !segs[1] || !segs[2]) throw new HttpError(400, `not a project folder: ${rel}`);
    await fs.rm(path.join(p.dir, 'node_modules'), { recursive: true, force: true });
    await new Promise<void>((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', RECYCLE, '-Path', p.dir],
        { windowsHide: true }, (err, _out, stderr) => (err ? reject(new HttpError(500, `could not move ${rel} to the Recycle Bin: ${stderr.trim() || err.message}`)) : resolve()));
    });
    const remaining = (await discoverProjectCatalog(this.repo, this.workspace, this.projects)).projects.map(record => record.project);
    await removeEmptyProjectSection(this.projects, p.section, remaining);
    log(`[projects] ${rel} moved to the Recycle Bin`);
  }

  /** Opens a folder in Explorer or a file in its default app, in front of the browser (open-folder.ps1). */
  openInShell(target: string): void {
    log(`[panel] open ${target}`);
    // explorer.exe started directly opens the window reliably (through PowerShell it often did
    // not); the helper then only waits for that window and brings it to the front.
    spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', OPEN_FOLDER, '-Path', target, '-FocusOnly'],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }

  /** Explicitly migrate an independent workspace app, retaining the diff in its job. */
  migrateRuntime(p: Project): Job {
    this.editableManifest(p);
    this.refuseIfBusy(p.id);
    if (p.origin === 'bundled' || p.workingRoot) throw new HttpError(409, 'Copy this embedded app before migrating it');
    return this.startJob('web-build', p.id, `Migrate runtime: ${p.manifest!.name}`, async ctx => {
      const { migrateApp } = await import('./app-migration.ts');
      await migrateApp(this.repo, this.projects, p, ctx);
    });
  }

  /** Routes under /api/projects/<id>/... ; true when handled. */
  async projectRoute(method: string, p: Project, rest: string[], req: IncomingMessage, res: ServerResponse, trace?: { received: number; wall: number; backgroundThrough: number; projectLookup: number; projectResolved: number }): Promise<boolean> {
    if (rest.length === 1 && rest[0] === 'cache' && p.origin === 'bundled') {
      if (method === 'GET') { sendJson(res, 200, await reviewWorkingCache({ core: this.repo, workspace: this.workspace, project: p })); return true; }
      if (method === 'DELETE') { sendJson(res, 202, jobSummary(this.cleanupWorkingCache(p, await readJson(req)))); return true; }
    }
    if (p.origin === 'bundled' && rest.length === 1 && rest[0] === 'delete') throw new HttpError(409, 'Embedded projects cannot be deleted; archive instead');
    if (rest.length === 2 && rest[0] === 'package' && rest[1] === 'setup-status' && method === 'GET') {
      sendJson(res, 200, await this.packageSetupStatus(p));
      return true;
    }
    if (method === 'GET' && rest.length === 2 && rest[0] === 'hand-timeline') {
      const trace = this.runner.handTimelines.download(p.id, rest[1]!);
      if (!trace) throw new HttpError(404, 'No completed hand timeline for this run');
      res.setHeader('content-disposition', 'attachment; filename="hand-timeline.json"');
      res.setHeader('cache-control', 'no-store');
      sendJson(res, 200, trace);
      return true;
    }
    if (method !== 'POST' || rest.length !== 1) return false;
    switch (rest[0]) {
      case 'migrate-runtime':
        sendJson(res, 202, jobSummary(this.migrateRuntime(p)));
        return true;
      case 'build-web':
        sendJson(res, 202, jobSummary(this.webBuild(p)));
        return true;
      case 'rebuild-app':
        sendJson(res, 202, jobSummary(this.rebuildApp(p)));
        return true;
      case 'export-source':
        sendJson(res, 202, jobSummary(await this.sourceExport(p, actionBody<RunAdmission>(await readJson(req), []))));
        return true;
      case 'package':
        sendJson(res, 202, jobSummary(await this.packageBuild(p, actionBody<{ version?: string; confirm?: string[] }>(await readJson(req), ['version', 'confirm']))));
        return true;
      case 'package-setup': {
        const body = await readJson<{ acceptTerms?: unknown; step?: unknown }>(req);
        if (body.acceptTerms !== undefined && typeof body.acceptTerms !== 'boolean') throw new HttpError(400, 'acceptTerms must be a boolean');
        if (body.step !== undefined && (typeof body.step !== 'string' || !/^[a-z0-9-]{1,40}$/.test(body.step))) throw new HttpError(400, 'step must be a setup step id');
        sendJson(res, 202, jobSummary(await this.packageSetup(p, body.acceptTerms === true, body.step as string | undefined)));
        return true;
      }
      case 'publish':
        sendJson(res, 202, jobSummary(await this.publish(p, actionBody<{ version?: unknown; expectedRevision?: unknown }>(await readJson(req), ['version', 'expectedRevision']))));
        return true;
      case 'activate':
        sendJson(res, 202, jobSummary(await this.activate(p, await readJson(req))));
        return true;
      case 'delete-release':
        sendJson(res, 202, jobSummary(await this.deleteRelease(p, await readJson(req))));
        return true;
      case 'unpublish':
        sendJson(res, 202, jobSummary(await this.unpublish(p, await readJson(req))));
        return true;
      case 'publication-refresh':
        await this.refreshPublication(p);
        sendJson(res, 200, {});
        return true;
      case 'render-icon':
        sendJson(res, 202, jobSummary(this.renderIcon(p)));
        return true;
      case 'delete':
        await this.deleteProject(p);
        sendJson(res, 200, { deleted: p.id });
        return true;
      case 'archive':
        if (isArchivedId(p.id)) throw new HttpError(409, `${p.id} is already archived`);
        this.refuseIfBusy(p.id);
        await this.move(p, true);
        sendJson(res, 200, { archived: p.id, id: p.origin === 'bundled' ? `bundled:archive/${p.id.replace(/^bundled:/, '')}` : `${ARCHIVE}/${p.id}` });
        return true;
      case 'unarchive':
        if (!isArchivedId(p.id)) throw new HttpError(409, `${p.id} is not archived`);
        this.refuseIfBusy(p.id);
        await this.move(p, false);
        sendJson(res, 200, { unarchived: p.id, id: liveId(p.id) });
        return true;
      case 'open-folder':
        this.openInShell(p.dir);
        sendJson(res, 200, { opened: p.dir });
        return true;
      case 'open-manifest':
        this.openInShell(path.join(p.dir, projectManifest(p)));
        sendJson(res, 200, { opened: true });
        return true;
      case 'preview': case 'headset-run': {
        const headsetRun = rest[0] === 'headset-run';
        const { receipt, mode, token, connection, clickedAt, sentAt, clientSteps } = actionBody<{ mode?: RunMode; token?: string; connection?: string; clickedAt?: number; sentAt?: number; clientSteps?: number[] }>(await readJson(req), headsetRun ? ['mode', 'token', 'connection', 'clickedAt', 'sentAt', 'clientSteps'] : ['mode', 'token']);
        if (headsetRun && !isHeadsetConnection(connection)) throw new HttpError(400, 'connection must be cable or wifi');
        if (mode !== 'dev' && mode !== 'built') throw new HttpError(400, 'standalone preview mode must be built or dev');
        const runMode: RunMode = mode;
        const previewToken = typeof token === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(token) ? token : randomUUID();
        const timing = headsetRun ? new HeadsetRunTiming(clickedAt, trace?.received, trace?.wall, sentAt, clientSteps) : undefined;
        if (timing) {
          timing.finish = timing.history(Number(new URL(this.panelUrl!).port), runMode, connection as HeadsetConnection);
          if (trace) {
            timing.mark('yield background preparation', trace.received, trace.backgroundThrough);
            timing.mark('resolve saved app', trace.projectLookup, trace.projectResolved);
            timing.mark('read launch request', trace.projectResolved);
          }
        }
        try {
          let headsetPending: boolean | undefined;
          if (timing) {
            // Both decisions inspect the same freshly read generation during this one Play, not a TTL or a previous run.
            // A queued launch or work that actually builds output takes its normal fresh service check afterwards.
            const readiness = embeddedServiceReadiness(this.repo, this.workspace, (label, work) => timing.step(label, work));
            [headsetPending] = await Promise.all([
              timing.step('panel prerequisites and queue check', () => this.preparationNeeded({ action: 'browser' }, readiness)),
              timing.step('synchronize plugin services', () => this.synchronizePluginServices(true, readiness, timing)),
            ]);
          }
          const admitted = { settings: await headsetStep(timing, 'Run receipt admitted', () => this.admitLaunch(p, headsetRun ? 'headset-run' : 'browser-preview', { receipt })), clientPort: req.socket.remotePort ?? 0,
            ...(headsetRun ? { connection: connection as HeadsetConnection, timing, preflightChecked: true } : {}) };
          const launch = (ctx?: JobContext) => {
            const lockedAt = performance.now();
            return this.actionProjectLock(p, ctx, async () => {
              timing?.mark('launch project lock', lockedAt);
              const warmed = headsetRun ? this.takeHeadsetWarm(p.id, runMode, connection as HeadsetConnection) : undefined;
              try {
                const build = runMode === 'built' && (p.origin === 'bundled' ? !p.readOnly || !(await headsetStep(timing, 'check shipped output', () => requireProjectOutput(this.repo, this.workspace, p).catch(() => null)))
                  : headsetRun && !await this.currentHeadsetBuilt(p, timing));
                if (build) {
                  await headsetStep(timing, 'Built job (queue and work)', async () => {
                    if (ctx) {
                      p = await headsetStep(timing, 'prepare build project', () => this.prepareProject(p));
                      await this.ensureBrowserBuild(p, this.editableManifest(p), ctx, false, timing);
                    } else {
                      const done = await this.jobs.wait(this.webBuild(p, timing));
                      if (done.state !== 'done') throw new HttpError(409, done.error ?? 'Project build failed');
                    }
                  });
                  if (p.origin === 'bundled') p = await headsetStep(timing, 'reload prepared project', () => this.reloadPreparedProject(p));
                }
                return await this.preview(p, runMode, previewToken, { ...admitted, warmed, servicesChecked: headsetRun && !ctx && !build }, ctx);
              } finally { if (warmed) this.retireHeadsetWarm(warmed); }
            });
          };
          // A conflicting job (a build of this app, a Rebuild) is active: the Run waits in the queue instead of being refused.
          if ((headsetPending ?? await this.preparationNeeded({ action: 'browser' })) || this.jobs.conflict('preview-run', p.id)) {
            const waiting = performance.now();
            const job = this.startJob('preview-run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => this.cancellableLaunch(ctx, async () => {
              timing?.mark('Run job (queue and prerequisites)', waiting);
              return { url: await launch(ctx) };
            }), null, null, null, { key: `preview-run\0${p.id}\0${runMode}` });
            if (timing) void this.jobs.wait(job).then(done => { if (done.state !== 'done') timing.finish?.(done.state === 'cancelled' ? 'stopped' : 'failed'); });
            sendJson(res, 202, jobSummary(job)); return true;
          }
          const url = await launch();
          sendJson(res, typeof url === 'string' ? 200 : 202, typeof url === 'string' ? { url, fullscreen: this.previewProjection?.fullscreen ?? false } : jobSummary(url));
          return true;
        } catch (error) {
          timing?.finish?.(error instanceof Error && /stopped|cancelled/i.test(error.message) ? 'stopped' : 'failed');
          throw error;
        }
      }
      case 'run': {
        const { receipt, mode, cameraView, versionFrom, handTimeline, presentNextRefresh, syncRender } = actionBody<{ mode?: RunMode; cameraView?: boolean; versionFrom?: string; handTimeline?: boolean; presentNextRefresh?: boolean; syncRender?: boolean }>(await readJson(req), ['mode', 'cameraView', 'versionFrom', 'handTimeline', 'presentNextRefresh', 'syncRender']);
        for (const [name, value] of Object.entries({ handTimeline, cameraView, presentNextRefresh, syncRender })) if (value !== undefined && typeof value !== 'boolean') throw new HttpError(400, `${name} must be a boolean`);
        const hostLaunch: HostLaunchOptions | undefined = presentNextRefresh === undefined && syncRender === undefined ? undefined : { presentNextRefresh, syncRender };
        const runMode = mode === 'dev' ? 'dev' : 'built';
        // A run started from Build shows the version Build shows (its own platform's), not the Run platform's.
        const admitted: RunOptions = { settings: await this.admitLaunch(p, 'native-run', { receipt }), cameraView, handTimeline, hostLaunch,
          ...(typeof versionFrom === 'string' && versionFrom in this.packagingChoicesOf(this.manifestOf(p)) ? { versionFrom } : {}) };
        const launch = (ctx?: JobContext) => this.actionProjectLock(p, ctx, async () => {
          if (runMode === 'built' && (!p.readOnly || !(await requireProjectOutput(this.repo, this.workspace, p).catch(() => null)))) {
            if (ctx) {
              p = await this.prepareProject(p);
              await this.ensureBrowserBuild(p, this.editableManifest(p), ctx);
            } else {
              const done = await this.jobs.wait(this.webBuild(p));
              if (done.state === 'failed') throw new HttpError(400, done.error ?? 'the app build failed');
            }
            if (p.origin === 'bundled') p = await this.reloadPreparedProject(p);
          }
          return this.run(p, runMode, admitted, ctx);
        });
        // A conflicting job (a build of this app, a Rebuild) is active: the Run waits in the queue instead of being refused.
        if (await this.preparationNeeded({ action: 'run', native: true }) || this.jobs.conflict('run', p.id)) {
          if (await this.desktopSetup.isBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before running.');
          const job = this.startJob('run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => this.cancellableLaunch(ctx, async () => { await launch(ctx); return { launched: true }; }),
            null, null, null, { key: `run\0${p.id}\0${runMode}${handTimeline === true ? '\0hand-timeline' : ''}${hostLaunch ? `\0${JSON.stringify(hostLaunch)}` : ''}` });
          sendJson(res, 202, jobSummary(job));
        } else {
          const job = await launch();
          sendJson(res, job ? 202 : 200, job ? jobSummary(job) : this.runner.state());
        }
        return true;
      }
    }
    return false;
  }

  /** Where this workspace keeps its screenshots. */
  private screenshotStore?: ScreenshotStore;
  get screenshots(): ScreenshotStore { return this.screenshotStore ??= new ScreenshotStore(this.workspace); }
  /** The Quest of the running headset preview and the adb link that reaches it; set once the run found its device. */
  private headsetShot: { link: HeadsetLink; serial: string } | null = null;
  private shotBusy = false;

  /** Takes one screenshot of the running app, by the way its platform allows, and records it. */
  async captureScreenshot(): Promise<ScreenshotRecord> {
    const run = this.runner.state();
    if (run.phase !== 'running' || !run.projectId || !run.platform) throw new HttpError(409, 'Start an app first: there is nothing to capture');
    if (this.shotBusy) throw new HttpError(409, 'A screenshot is being taken');
    this.shotBusy = true;
    const { platform } = run, app = run.projectId.replaceAll('/', '-');
    let target = '';
    try {
      const { id, target: file } = await this.screenshots.begin(app, platform, platform === 'headset' ? 'jpg' : 'png');
      target = file;
      let layout: ScreenshotLayout = 'single';
      if (platform === 'browser') await fs.writeFile(file, await this.runner.capturePreviewPage());
      else if (platform === 'headset') {
        const quest = this.headsetShot;
        if (!quest) throw new HttpError(409, 'The headset is not connected to this run yet');
        await quest.link.captureScreenshot(quest.serial, file);
      } else {
        const saved = await this.runner.captureHostPage(file);
        if (platform === 'station' && saved.stereo) layout = 'sbs';
      }
      return await this.screenshots.commit({ id, target: file, app, appName: run.projectName ?? run.projectId, platform, layout, takenAt: Date.now() });
    } catch (error) {
      if (target) await fs.rm(target, { force: true }).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(error instanceof HeadsetError ? 409 : 500, (error as Error).message);
    } finally { this.shotBusy = false; }
  }

  /** /api/screenshots/...: the list, one image, a capture, a deletion and the folder. */
  private async screenshotRoute(method: string, rest: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const named = async () => {
      const id = method === 'GET' ? url.searchParams.get('id') : (await readJson<{ id?: unknown }>(req)).id;
      const record = typeof id === 'string' ? await this.screenshots.find(id) : null;
      if (!record) throw new HttpError(404, 'That screenshot is no longer there');
      return record;
    };
    const key = `${method} ${rest.join('/')}`;
    if (key === 'GET list') {
      const run = this.runner.state();
      sendJson(res, 200, { screenshots: await this.screenshots.list(), capture: { available: run.phase === 'running' && !!run.platform, platform: run.phase === 'running' ? run.platform ?? null : null, busy: this.shotBusy } });
      return true;
    }
    if (key === 'GET image') {
      const record = await named(), bytes = await fs.readFile(this.screenshots.imagePath(record));
      res.writeHead(200, { 'content-type': record.file.endsWith('.jpg') ? 'image/jpeg' : 'image/png', 'content-length': bytes.length, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
      res.end(bytes);
      return true;
    }
    if (key === 'POST capture') { sendJson(res, 200, await this.captureScreenshot()); return true; }
    if (key === 'POST delete') {
      const record = await named();
      await this.screenshots.remove(record.id);
      sendJson(res, 200, { deleted: record.id });
      return true;
    }
    if (key === 'POST open-folder') {
      const body = await readJson<{ id?: unknown }>(req);
      const record = typeof body.id === 'string' ? await this.screenshots.find(body.id) : null;
      // Explorer selects the file when one is named, else opens the folder.
      if (record) spawn('explorer.exe', [`/select,${this.screenshots.imagePath(record)}`], { detached: true, stdio: 'ignore' }).unref();
      else { await fs.mkdir(this.screenshots.root, { recursive: true }); this.openInShell(this.screenshots.root); }
      sendJson(res, 200, { opened: true });
      return true;
    }
    throw new HttpError(404, 'not found');
  }

  /** Other /api routes; true when handled. */
  async route(method: string, api: string[], req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const key = `${method} ${api.join('/')}`;
    if (api[0] === 'screenshots') return this.screenshotRoute(method, api.slice(1), req, res);
    if (method === 'POST' && api.length === 3 && api[0] === 'jobs' && api[2] === 'cancel' && /^[1-9]\d*$/.test(api[1]!)) {
      try {
        const job = this.jobs.cancel(Number(api[1]));
        if (job.background) job.cancelledByPerson = true;
        sendJson(res, 200, job);
      } catch (error) { throw new HttpError(409, (error as Error).message); }
      return true;
    }
    if (method === 'GET' && api.length === 2 && api[0] === 'jobs' && /^[1-9]\d*$/.test(api[1]!)) {
      const job = this.jobs.get(Number(api[1]));
      if (!job) throw new HttpError(404, 'Job is no longer available');
      sendJson(res, 200, job); return true;
    }
    if (api[0] === 'plugins' && api[1] === 'manage' && api.length >= 3) {
      const id = api[2];
      const catalog = await resolvePluginCatalog(this.workspace, this.repo, true), generation = this.shownGeneration();
      // Settings and configuration follow the fields the Plugins list shows; origin and folder actions stay on the live sources.
      const shown = pluginByReference(await this.listedCatalog(true, catalog), id), plugin = pluginByReference(catalog, id) ?? shown;
      if (!plugin) throw new HttpError(404, `no unambiguous plugin ${id}`);
      const schema = shown?.meta ?? plugin.meta;
      const staleFields = () => new HttpError(409, 'Plugins changed while saving; reload and save again', { stale: 'plugins' });
      // A save names the fields it was made from. They are checked against the fields now shown on arrival, again under the write's lock, and the swap generation once more where the write commits.
      const assertGeneration = () => { if (this.shownGeneration() !== generation) throw staleFields(); };
      const assertShown = async (displayed: unknown, now = schema) => {
        assertGeneration();
        if (displayed !== undefined && displayed !== schemaRevision(now)) throw staleFields();
      };
      const shownNow = async () => { const latest = await resolvePluginCatalog(this.workspace, this.repo, true); return (pluginByReference(await this.listedCatalog(true, latest), id) ?? shown)?.meta ?? plugin.meta; };
      const preferenceKey = id.includes(':') || !plugin.legacyPreferences ? plugin.key : plugin.id;
      if (method === 'PUT' && api.length === 4 && api[3] === 'origin') {
        const body = await readJson<{ origin?: unknown; revision?: unknown }>(req);
        if (Object.keys(body).some(key => !['origin', 'revision'].includes(key))) throw new HttpError(400, 'Only origin and revision are accepted');
        await this.selectPluginSource(id, body.origin, body.revision);
        sendJson(res, 200, { saved: true }); return true;
      }
      if (method === 'GET' && api.length === 4 && api[3] === 'settings') {
        const meta = schema, prefs = catalog.prefs;
        sendJson(res, 200, {
          enabled: pluginEnabled(plugin, prefs),
          runtime: effectiveSettings(meta.settings ?? [], pluginPreferenceValues(plugin, prefs)),
          panel: effectiveSettings(meta.panelSettings ?? [], pluginPreferenceValues(plugin, prefs, 'panelSettings')),
        });
        return true;
      }
      if (method === 'POST' && api.length === 6 && api[3] === 'publishers' && ['sign-in', 'sign-out', 'setup'].includes(api[5]!)) {
        const body = await readJson<Record<string, unknown>>(req);
        if (Object.keys(body).length) throw new HttpError(400, 'This action takes no options');
        const job = api[5] === 'setup' ? await this.publisherSetup(plugin.key, api[4]!) : await this.publisherAccountAction(plugin.key, api[4]!, api[5] as 'sign-in' | 'sign-out');
        sendJson(res, 202, jobSummary(job)); return true;
      }
      if (method === 'POST' && api.length === 5 && api[3] === 'config' && api[4] === 'choices') {
        const fields = schema.config ?? [];
        const body = await readJson<{ key?: unknown; values?: unknown }>(req);
        if (Object.keys(body).some(key => !['key', 'values'].includes(key))) throw new HttpError(400, 'Only key and values are accepted');
        sendJson(res, 200, await this.withPluginServices(() => this.pluginConfigChoices(plugin.key, fields, body.key, body.values))); return true;
      }
      if (api.length === 4 && api[3] === 'config' && (method === 'GET' || method === 'PUT')) {
        const fields = schema.config;
        if (!fields?.length) throw new HttpError(404, `plugin ${id} declares no configuration`);
        if (method === 'GET') { sendJson(res, 200, await readUserPluginConfigState(this.workspace, plugin.id, fields)); return true; }
        const body = await readJson<{ values?: unknown; revision?: unknown; schema?: unknown }>(req);
        if (Object.keys(body).some(key => !['values', 'revision', 'schema'].includes(key))) throw new HttpError(400, 'Only values, revision and schema are accepted');
        await assertShown(body.schema);
        await this.checkChoiceValues(plugin, fields, body.values, body.revision);
        let saved: UserPluginConfigState | undefined;
        try {
          // Publishers and packagers read this file when services load: change it only while they are idle.
          await this.withPluginMutation(async check => {
            await assertShown(body.schema, await shownNow());
            saved = await writeUserPluginConfigAtCommit(this.workspace, plugin.id, fields, body.values, body.revision, () => { check(); assertGeneration(); });
            await this.refreshPluginServices();
          });
        } catch (error) {
          if (error instanceof PluginConfigInvalid) throw new HttpError(400, error.message, { fields: [{ field: error.field, message: error.message }] });
          if (error instanceof PluginConfigConflict) throw new HttpError(409, error.message, { stale: 'config' });
          if (saved && error instanceof HttpError) throw new HttpError(409, `Configuration saved, but plugin services could not refresh: ${error.message}`, { saved: true });
          throw error;
        }
        this.hub.send('plugins-changed', { id }); this.hub.send('projects-changed', {});
        if (plugin.meta.exports?.[DEBUG_EXPORT]) this.debugShortcutChanged();
        sendJson(res, 200, saved); return true;
      }
      if (method === 'POST' && api.length === 4 && api[3] === 'open-folder') {
        const dir = plugin.sourceRoot;
        this.openInShell(dir);
        sendJson(res, 200, { opened: dir });
        return true;
      }
      if (method === 'POST' && api.length === 6 && api[3] === 'samples' && api[5] === 'import') {
        const meta = plugin.meta, sample = meta.panelSamples?.find((item) => item.id === api[4]);
        if (!sample) throw new HttpError(404, `no sample ${api[4]} in plugin ${id}`);
        const body = await readJson<{ folder?: string; name?: string }>(req);
        if (!body.folder || !body.name?.trim()) throw new HttpError(400, 'project folder and name required');
        assertWritablePath(this.repo, this.projects, path.join(this.projects, PROJECTS, 'plugins', body.folder));
        let projectId: string;
        try { projectId = await importPluginSample(this.projects, sample.dir, body.folder, body.name.trim()); }
        catch (error) { if (error instanceof ProjectRefused) throw new HttpError(409, error.message); throw error; }
        log(`[projects] imported ${id}/${sample.id} as projects/plugins/${projectId}`);
        this.hub.send('projects-changed', {});
        sendJson(res, 200, { id: projectId });
        return true;
      }
      if (method === 'GET' && api.length === 4 && api[3] === 'icon') {
        const file = await pluginIcon(plugin.workspaceRoot, plugin.id);
        if (!file) throw new HttpError(404, 'plugin has no icon');
        const png = await fs.readFile(file);
        if (png.length > 2 * 1024 * 1024 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new HttpError(400, 'plugin icon must be a PNG under 2 MB');
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        res.end(png);
        return true;
      }
      if (method === 'PUT' && api.length === 3) {
        const body = await readJson<{ enabled?: boolean; settings?: unknown; panelSettings?: unknown; schema?: unknown }>(req);
        if (typeof body.enabled !== 'boolean' && body.settings === undefined && body.panelSettings === undefined) throw new HttpError(400, 'enabled or settings required');
        await assertShown(body.schema);
        const meta = schema, runtimeChange = body.enabled !== undefined || body.settings !== undefined;
        const update = (check: () => void) => updatePluginPrefs(this.workspace, async prefs => {
          await assertShown(body.schema, await shownNow());
          if (body.enabled !== undefined) {
            if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'enabled must be a boolean');
            const other = (item: string) => item !== plugin.id && item !== plugin.key;
            prefs.disabled = body.enabled ? prefs.disabled.filter(other) : [...new Set([...prefs.disabled, preferenceKey])];
            // A plugin off by default remembers that the user turned it on; turning it off forgets that.
            if (plugin.meta.enabledByDefault === false) prefs.enabled = body.enabled ? [...new Set([...(prefs.enabled ?? []).filter(other), preferenceKey])] : (prefs.enabled ?? []).filter(other);
          }
          if (body.settings !== undefined) {
            try { prefs.settings[preferenceKey] = storedSettings(meta.settings ?? [], body.settings); }
            catch (e) { throw new HttpError(400, (e as Error).message); }
          }
          if (body.panelSettings !== undefined) {
            if (!pluginEnabled(plugin, prefs)) throw new HttpError(409, 'enable the plugin before changing its settings');
            try { prefs.panelSettings[preferenceKey] = storedSettings(meta.panelSettings ?? [], body.panelSettings); }
            catch (e) { throw new HttpError(400, (e as Error).message); }
          }
        }, this.repo, runtimeChange ? () => this.refreshPluginServices() : undefined, () => { check(); assertGeneration(); });
        if (runtimeChange) await this.withPluginMutation(update); else await this.withRestartFileWrite(update);
        this.hub.send('plugins-changed', { id });
        this.hub.send('projects-changed', {});
        sendJson(res, 200, { saved: true });
        return true;
      }
      return false;
    }
    // DELETE packages/<file> (root), packages/<channel>/<file> (flat layout) or packages/<channel>/<version>/<file>.
    if (method === 'DELETE' && api[0] === 'packages' && api.length >= 2 && api.length <= 4) {
      const channel = api.length >= 3 ? api[1] : '', folder = api.length === 4 ? api[2] : '';
      const file = api.at(-1)!;
      if (!(await this.packages.delete(channel, file, folder))) throw new HttpError(404, `no package ${file}`);
      sendJson(res, 200, { deleted: file });
      return true;
    }
    if (api[0] === 'app-data-folder' && api.length === 1) {
      if (method === 'GET') { sendJson(res, 200, { folder: await readAppDataFolder(this.workspace) }); return true; }
      if (method === 'PUT') {
        const body = await readJson<{ folder?: unknown }>(req);
        let folder: string;
        try { folder = checkedAppDataFolder(body.folder); } catch (error) { throw new HttpError(400, (error as Error).message); }
        assertWritablePath(this.repo, this.workspace, path.join(this.workspace, APP_DATA_FILE));
        sendJson(res, 200, { folder: await writeAppDataFolder(this.workspace, folder) });
        return true;
      }
      return false;
    }
    if (api[0] === 'controllers' && api[1] === 'mappings') {
      if (method === 'GET' && api.length === 2) { sendJson(res, 200, await controllerMappingsPayload(this.repo, this.workspace)); return true; }
      return false;
    }
    if (api[0] === 'hands' && api[1] === 'presets') {
      if (method === 'GET' && api.length === 2) { sendJson(res, 200, handPresetsList(await readHandPresetsState(this.repo, this.workspace))); return true; }
      const action = api.length === 2 && method === 'POST' ? 'add' : api.length === 3 && api[2] === 'selected' && method === 'PUT' ? 'select'
        : api.length === 3 && api[2] === 'order' && method === 'PUT' ? 'reorder'
        : api.length === 3 && api[2] === 'import' && method === 'POST' ? 'import' : api.length === 4 && api[3] === 'values' && method === 'PUT' ? 'overwrite' : api.length === 3 && method === 'PATCH' ? 'rename' : api.length === 3 && method === 'DELETE' ? 'delete' : null;
      if (!action) return false;
      if (this.currentRunHands()) throw new HttpError(409, 'Stop the app before editing workspace presets');
      if (this.savingHands || this.handSessions.preparing || this.preparingNativeRun || this.preparingPreview) throw new HttpError(409, 'Wait for Hands preparation before saving presets');
      this.savingHands = true;
      try {
        const previous = await readHandPresetsState(this.repo, this.workspace);
        const saved = await mutateHandPresets(this.repo, this.workspace, action, action === 'rename' || action === 'delete' || action === 'overwrite' ? api[2] : undefined, await readJson<Record<string, unknown>>(req));
        if (previous.selected !== saved.selected && this.handSessions.live) {
          const selected = await readHandPreset(this.repo, this.workspace, saved.selected);
          this.sessionHandPresetId = selected.id;
          await this.deliverCorrection(selected.id, selected.state);
          this.applyMeshChoice(selected.state, await discoverHandMeshPlugins(this.repo, this.workspace), this.handSessions.meshRun);
        }
        this.hub.send('hands-changed', {}); this.hub.send('projects-changed', {});
        sendJson(res, 200, { ...handPresetsList(saved), ...(saved.created ? { created: saved.created } : {}), ...(saved.kept ? { kept: saved.kept } : {}) });
      } finally { this.savingHands = false; }
      return true;
    }
    if (method === 'GET' && api[0] === 'hands' && api[1] === 'correction' && api[2] === 'module' && api.length === 5) {
      const runs = [this.liveHands?.envelope.runId, this.handSessions.live?.envelope.runId].filter((v): v is string => !!v);
      const bytes = this.correctionArtifacts.read(api[3], api[4].replace(/\.js$/, ''), runs);
      if (!bytes) throw new HttpError(404, 'Correction artifact retired or unavailable');
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end(bytes); return true;
    }
    switch (key) {
      case 'GET hands/correction': {
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined), registry = await liveCorrectionRegistry(this.repo, this.workspace);
        const delivery = this.correctionDelivery(preset.id);
        sendJson(res, 200, { presetId: preset.id, revision: preset.state.revision, registryRevision: registry.revision,
          plugins: registry.plugins.map(({ closure: _closure, ...p }) => ({ ...p, declaration: { ...p.declaration, module: undefined } })),
          choice: correctionChoice(preset.state.raw.correction), delivery, running: !!delivery, problem: null }); return true;
      }
      case 'PUT hands/correction':
      case 'POST hands/correction/retry': {
        if (this.savingHands || this.handSessions.preparing || this.preparingNativeRun || this.preparingPreview || this.changingPlugins || this.jobs.active().length) throw new HttpError(409, 'Wait for Hands preparation before saving');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; selected?: unknown; layer?: unknown; order?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown; runId?: unknown }>(req);
          let preset = await this.handsPreset(body.presetId); if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          if (method === 'PUT') preset = await this.customHandsEdit(req, preset, body);
          const registry = await liveCorrectionRegistry(this.repo, this.workspace);
          let saved = preset.state;
          if (method === 'PUT') {
            const initial = saved.exists ? saved.provider : selectedHandProvider(saved, await discoverHandProviders(this.repo, this.workspace, this.nativeProviders), 'native').key;
            saved = await saveCorrectionChoice(this.repo, this.workspace, registry, body, initial, this.presetWriter(preset.id));
          }
          else if (body.revision !== saved.revision || body.runId !== this.correctionDelivery(preset.id)?.runId) throw new HttpError(409, 'Correction run or saved settings changed');
          await this.deliverCorrection(preset.id, saved);
          this.hub.send('hands-changed', { revision: saved.revision });
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, choice: correctionChoice(saved.raw.correction), delivery: this.correctionDelivery(preset.id) });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'GET hands/runtime': {
        const run = this.currentRunHands();
        sendJson(res, 200, { presetId: run?.id ?? null }); return true;
      }
      case 'POST hands/drawing': {
        const body = await readJson<{ presetId?: unknown; drawing?: unknown }>(req);
        const run = this.requireRunHands(body.presetId), saved = run.setDrawing(body.drawing);
        const drawing = structuredClone(run.drawing);
        run.live.update(saved.profile, saved.revision, undefined, drawing);
        this.meshRun?.bindRevision(saved.revision);
        await this.deliverRunHands(run.live);
        sendJson(res, 200, { presetId: run.id, revision: saved.revision, drawing, ...this.handsDelivery(run.id) }); return true;
      }
      case 'GET hands/postprocessing': {
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined);
        const [registry, state] = await Promise.all([discoverHandMeshPlugins(this.repo, this.workspace), Promise.resolve(preset.state)]);
        let choice; let problem: string | null = null;
        try { choice = meshChoice(state.raw.postprocessing); } catch (e) { problem = (e as Error).message; }
        const run = this.meshRunForPreset(preset.id), delivery = run?.state() ?? null;
        const active = delivery?.owner && delivery.id ? { owner: delivery.owner, id: delivery.id,
          label: registry.plugins.find(p => p.owner === delivery.owner && p.id === delivery.id)?.label ?? delivery.id } : null;
        let packageSupport;
        try {
          // A run: editor is volatile; packageability always belongs to its persisted launch preset.
          const savedId = isRunHandsId(preset.id) ? this.requireRunHands(preset.id).context.presetId : preset.id;
          const savedPreset = await readHandPreset(this.repo, this.workspace, savedId);
          packageSupport = handPackageSupport(savedPreset.state.raw.postprocessing, registry.plugins);
        } catch { packageSupport = { reason: 'Hand preset package support could not be checked. Reload the preset before building.', meshEnabled: false }; }
        const setups = await meshSetupOwners(this.repo, this.workspace);
        // A selected plugin with a setup reports which declared runtime its saved settings still need (for example GPU).
        const needed = new Map(await Promise.all(registry.plugins.filter(p => setups.has(p.owner) && p.available).map(async p => [p.owner, await meshSetupNeeded(this.repo, this.workspace, p.owner)] as const)));
        // Apps reads the saved launch preset, but its badge needs the running app's volatile choice and delivery together.
        const managed = this.runHandsForDiagnostics(), app = this.runner.state(), runEpoch = app.capture?.epoch;
        const liveMesh = managed && preset.id === app.handPresetId && preset.id === managed.context.presetId &&
          managed.context.projectId === app.projectId && managed.live.envelope.runId === runEpoch
          ? { runEpoch, choice: managed.read().postprocessing, running: !!this.meshRun, delivery: this.meshRun?.state() ?? null } : null;
        sendJson(res, 200, { plugins: registry.plugins.map(({ program, launch, ...p }) => ({ ...p, setup: setups.has(p.owner), setupNeeded: needed.get(p.owner) ?? null, declaration: { ...p.declaration, program: undefined, args: undefined } })),
          presetId: preset.id, revision: state.revision, registryRevision: registry.revision, choice, problem, packageSupport, status: run?.status ?? 'Saved for next launch',
          running: !!run, active, delivery, liveMesh });
        return true;
      }
      case 'POST hands/postprocessing/setup-plan': {
        const body = await readJson<{ owner?: unknown }>(req);
        if (typeof body.owner !== 'string') throw new HttpError(400, 'Choose a post-processing plugin');
        try { sendJson(res, 200, await meshSetupPlan(this.repo, this.workspace, body.owner)); }
        catch (e) { if (e instanceof MeshSetupUnavailable) throw new HttpError(404, e.message); throw e; }
        return true;
      }
      case 'POST hands/postprocessing/setup-help': {
        const body = await readJson<{ owner?: unknown }>(req);
        if (!body || Array.isArray(body) || Object.keys(body).some(key => key !== 'owner')
          || typeof body.owner !== 'string' || !body.owner || body.owner.length > 256) throw new HttpError(400, 'Choose a post-processing plugin');
        const declared = body.owner === 'design:prerequisite-setup' && this.designSetupHelp ? await this.designSetupHelp()
          : (await meshSetupPlan(this.repo, this.workspace, body.owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; })).input?.helpLink;
        const link = setupHelpLink(declared);
        if (!link) throw new HttpError(404, 'This setup has no help link');
        await this.openSetupHelp(link.url);
        sendJson(res, 200, { opened: true }); return true;
      }
      case 'POST hands/postprocessing/setup-input': {
        const owner = String(req.headers['x-ds-setup-owner'] ?? ''), name = String(req.headers['x-ds-setup-name'] ?? '');
        const plan = await meshSetupPlan(this.repo, this.workspace, owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; });
        const extension = path.extname(name).toLowerCase();
        if (!plan.input || !plan.input.accept.split(',').includes(extension)) throw new HttpError(400, plan.input ? `Choose a ${plan.input.accept} file` : 'This install needs no file');
        for (const [id, entry] of this.meshSetupInputs) if (entry.owner === owner) { this.meshSetupInputs.delete(id); await fs.rm(entry.file, { force: true }); }
        const received = await receiveMeshSetupInput(req, extension).catch(e => { throw new HttpError(400, (e as Error).message); });
        this.meshSetupInputs.set(received.id, { owner, file: received.file });
        sendJson(res, 200, { input: received.id }); return true;
      }
      case 'POST hands/postprocessing/setup': {
        const body = await readJson<{ owner?: unknown; consent?: unknown; input?: unknown }>(req);
        if (typeof body.owner !== 'string' || typeof body.consent !== 'string') throw new HttpError(400, 'Setup needs a plugin and its consent code');
        if (this.jobs.active().some(job => job.kind === 'mesh-setup')) throw new HttpError(409, 'A post-processing install is already running');
        const owner = body.owner, consent = body.consent;
        const plan = await meshSetupPlan(this.repo, this.workspace, owner).catch(e => { throw e instanceof MeshSetupUnavailable ? new HttpError(404, e.message) : e; });
        if (plan.consent !== consent) throw new HttpError(409, 'The setup plan changed; review it again');
        const input = typeof body.input === 'string' ? this.meshSetupInputs.get(body.input) : undefined;
        if (plan.input && (!input || input.owner !== owner)) throw new HttpError(400, `Choose ${plan.input.label} first`);
        if (input) this.meshSetupInputs.delete(body.input as string);
        const kind = plan.kind;
        const abort = new AbortController(); this.meshSetupAbort = abort;
        const job = this.startJob('mesh-setup', null, `Install prerequisites for ${plan.pluginName}`, async ctx => {
          try { await installMeshSetup(this.repo, this.workspace, owner, consent, ctx, abort.signal, kind, plan.refresh, input?.file ?? null, plan.python, plan.steps); }
          catch (error) {
            if (abort.signal.aborted) { ctx.line('Install cancelled. Downloaded files are kept, so Install continues where it stopped.'); throw new Error('Install cancelled'); }
            throw error;
          } finally {
            if (this.meshSetupAbort === abort) this.meshSetupAbort = null;
            if (input) await fs.rm(input.file, { force: true }); // The private copy of the chosen file never outlives its install.
          }
          this.hub.send('hands-changed', {});
        });
        sendJson(res, 200, job); return true;
      }
      case 'POST hands/postprocessing/setup/cancel': {
        if (!this.meshSetupAbort) throw new HttpError(409, 'No post-processing install is running');
        this.meshSetupAbort.abort(); sendJson(res, 200, { cancelled: true }); return true;
      }
      case 'POST hands/postprocessing/retry': {
        const body = await readJson<{ presetId?: unknown; runId?: unknown; revision?: unknown }>(req);
        const preset = await this.handsPreset(body.presetId), state = preset.state, run = this.meshRunForPreset(preset.id);
        if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
        if (!run || !run.descriptor || body.runId !== run.state().runId || body.revision !== state.revision) throw new HttpError(409, 'Mesh run or saved configuration changed');
        const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
        if (run !== this.meshRunForPreset(preset.id) || !run.descriptor || (await this.handsPreset(preset.id)).state.revision !== body.revision) throw new HttpError(409, 'Mesh run or saved configuration changed');
        const available = this.applyMeshChoice(state, registry, run);
        if (available && run === this.meshRunForPreset(preset.id) && run.state().phase === 'Failed'
          && (run.state().owner || run.state().reason === 'mesh view disconnected')) run.retry();
        sendJson(res, 200, { delivery: run.state() }); return true;
      }
      case 'PUT hands/postprocessing': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.changingPlugins || this.pluginConsumers || this.jobs.active().length) throw new HttpError(409, 'Wait for Hands preparation before saving');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; selected?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const registry = await discoverHandMeshPlugins(this.repo, this.workspace);
          const state = preset.state;
          const initial = state.exists ? state.provider : selectedHandProvider(state, await discoverHandProviders(this.repo, this.workspace, this.nativeProviders), 'native').key;
          const saved = await saveMeshChoice(this.repo, this.workspace, registry, body, initial, this.presetWriter(preset.id));
          this.hub.send('hands-changed', { revision: saved.revision });
          if (this.handSessions.busy && this.sessionHandPresetId === preset.id) this.applyMeshChoice(saved, registry, this.handSessions.meshRun);
          if (this.runner.busy && (this.activeHandPresetId === preset.id || isRunHandsId(preset.id))) this.applyMeshChoice(saved, registry, this.meshRun);
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, choice: meshChoice(saved.raw.postprocessing), delivery: this.meshRunForPreset(preset.id)?.state() ?? null });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'GET hands': {
        const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
        const preset = await this.handsPreset(new URL(req.url!, 'http://localhost').searchParams.get('presetId') ?? undefined), state = preset.state;
        const selected = selectedHandProvider(state, registry, 'native');
        const runningHands = isRunHandsId(preset.id) ? this.requireRunHands(preset.id) : null;
        const run = this.runner.state();
        const handState = runningHands && run.projectId === runningHands.context.projectId && run.handPresetId === runningHands.context.presetId
          ? run.status?.handState ?? null : null;
        sendJson(res, 200, { ...registry, providers: registry.providers.map(p => ({ ...p, runtimeState: this.handRuntimeStates.get(handProviderKey(p)) ?? null })), registryRevision: registry.revision, selected: selected.key, initial: selected.initial, revision: state.revision,
          presetId: preset.id, presetProblem: 'problem' in preset ? preset.problem ?? null : null, choiceRequired: !selected.key, applies: runningHands ? 'runtime' : 'next-launch',
          runtime: !!runningHands, runningApp: runningHands?.context ?? null, handState,
          drawing: runningHands?.drawing ?? null,
          profile: state.profile, appearanceDefaults: HAND_APPEARANCE_DEFAULTS, ...this.handsDelivery(preset.id) });
        return true;
      }
      case 'POST hands/apply': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.pluginConsumers || this.changingPlugins || this.jobs.active().length)
          throw new HttpError(409, 'Wait for launch, package or provider preparation before applying Hands');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; profile?: unknown; revision?: string; registryRevision?: string }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const state = preset.state;
          let initial = null;
          if (!state.exists) {
            const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
            if (body.registryRevision !== registry.revision) throw new HttpError(409, 'Hand providers changed; reload before applying');
            initial = selectedHandProvider(state, registry, 'native').key;
          }
          if (!body.profile) throw new HttpError(400, 'Hands adjustment profile required');
          const saved = await saveHandAdjustments(this.repo, this.workspace, body.profile, body.revision, initial, this.presetWriter(preset.id));
          if (this.sessionHandPresetId === preset.id) this.handSessions.live?.update(saved.profile, saved.revision);
          const live = isRunHandsId(preset.id) ? this.requireRunHands(preset.id).live : this.activeHandPresetId === preset.id ? this.liveHands : null;
          if (live && this.runner.busy) {
            live.update(saved.profile, saved.revision);
            if (isRunHandsId(preset.id)) this.meshRun?.bindRevision(saved.revision);
          }
          this.hub.send('hands-changed', { revision: saved.revision });
          if (live && this.runner.busy) await this.deliverRunHands(live);
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, profile: saved.profile, ...this.handsDelivery(preset.id) });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'PUT hands': {
        if (this.handSessions.preparing || this.savingHands || this.preparingNativeRun || this.preparingPreview || this.pluginConsumers || this.changingPlugins || this.jobs.active().length)
          throw new HttpError(409, 'Wait for launch, package or provider preparation before saving Hands');
        this.savingHands = true;
        try {
          const body = await readJson<{ presetId?: unknown; provider?: unknown; revision?: string; registryRevision?: string }>(req);
          let preset = await this.handsPreset(body.presetId);
          if (preset.missing) throw new HttpError(409, 'Hand preset was deleted');
          preset = await this.customHandsEdit(req, preset, body);
          const registry = await discoverHandProviders(this.repo, this.workspace, this.nativeProviders);
          if (body.registryRevision !== registry.revision) throw new HttpError(409, 'Hand providers changed; reload before saving');
          if (body.provider !== null && (!validHandProviderKey(body.provider) || !registry.providers.some(p => p.available && sameHandProvider(p, body.provider as import('./hand-providers.ts').HandProviderKey))))
            throw new HttpError(400, 'Choose an installed enabled hand provider');
          const saved = await saveHandsState(this.repo, this.workspace, body.provider, body.revision, this.presetWriter(preset.id));
          this.hub.send('hands-changed', { revision: saved.revision });
          sendJson(res, 200, { presetId: preset.id, revision: saved.revision, selected: saved.provider });
        } finally { this.savingHands = false; }
        return true;
      }
      case 'GET jobs':
        sendJson(res, 200, { jobs: this.jobs.list(), latestMaintenance: this.jobs.latestMaintenance(), revision: this.jobsRevision });
        return true;
      case 'POST jobs/clear':
        sendJson(res, 200, { removed: this.jobs.clearFinished(), jobs: this.jobs.list(), latestMaintenance: this.jobs.latestMaintenance() });
        return true;
      case 'GET packages':
        sendJson(res, 200, { packages: await this.packages.list() });
        return true;
      case 'POST packages/open-folder': {
        const { channel } = await readJson<{ channel?: string }>(req);
        if (typeof channel !== 'string' || !/^[a-z0-9-]+$/.test(channel)) throw new HttpError(400, 'valid package channel required');
        const out = path.join(this.workspace, 'builds', channel);
        await fs.mkdir(out, { recursive: true });
        this.openInShell(out);
        sendJson(res, 200, { opened: out });
        return true;
      }
      case 'GET host': {
        // The Rebuild needed notice: every entry of the preparation list that is not ready, by its short label.
        const pending = await this.preparations.pending({ action: 'notice' });
        sendJson(res, 200, { ...await resolvedHostFreshness(this.repo, this.workspace), componentsNeedRebuild: pending.length > 0, rebuildReasons: pending.map(item => item.entry.label), appsNeedRebuild: await this.appsNeedingRebuild(), workspace: this.workspace });
        return true;
      }
      case 'GET panel': {
        const freshness = this.panelFreshness();
        const pluginRestartNeeded = this.extensions.needsRestart() || this.pluginServiceStatus().recovery === 'restart';
        sendJson(res, 200, { ...freshness, outdated: freshness.outdated || pluginRestartNeeded, pluginRestartNeeded, instanceId: this.instanceId, updateActivation: this.updateActivation(), updateQueued: this.updateQueued });
        return true;
      }
      case 'GET plugins': {
        // Host providers and packagers are independent; disabled plugins are excluded from both.
        // One view for the whole response: a swap committing during the reads below cannot pair old metadata with new platforms.
        const shownView = this.presentedView(), view = shownView.packagers;
        const catalog = await this.listedCatalog(true, undefined, shownView), prefs = catalog.prefs;
        const activePlugins = catalog.selected.filter(plugin => pluginEnabled(plugin, prefs));
        const activeMeta = activePlugins.map(plugin => plugin.meta);
        const standaloneTargets = [...new Set(activeMeta.flatMap((meta) => meta?.panelTargets ?? []))];
        const presentProvider = (provider: Awaited<ReturnType<typeof listProviders>>['providers'][number]) => {
          if (!provider.path) return provider;
          const meta = catalog.selected.find(plugin => pluginOwnsPath(plugin, provider.path!))?.meta;
          if (!meta) return provider;
          const presentedName = meta.panelProviderNames?.[provider.name] ?? provider.name;
          return { ...provider, name: presentedName, ...(presentedName !== provider.name ? { runtimeName: provider.name } : {}), label: meta.title,
            ...(meta.panelHiddenProviders?.includes(provider.name) ? { hidden: true } : {}),
            screenName: provider.role === 'display' ? meta.screenName : undefined,
            displayMode: provider.role === 'display' ? meta.displayMode : undefined };
        };
        const all = await this.nativeProviders(this.repo, this.workspace, true);
        const disabled = all.providers.filter((p) => p.path && catalog.selected.some(plugin => !pluginEnabled(plugin, prefs) && pluginOwnsPath(plugin, p.path!))).map(presentProvider);
        const disabledNames: Array<{ name: string; role: string }> = [];
        const offReferences = disabledPluginReferences(catalog, prefs);
        for (const id of offReferences) {
          const meta = pluginByReference(catalog, id)?.meta, role = meta?.type;
          if (role && ['input', 'display', 'platform'].includes(role) && meta?.panelProviderNames)
            disabledNames.push(...Object.values(meta.panelProviderNames).map((name) => ({ name, role })));
          else for (const candidate of ['input', 'display', 'platform']) if (id.startsWith(`${candidate}-`)) disabledNames.push({ name: id.slice(candidate.length + 1), role: candidate });
        }
        // Packager-only folders need not have a role prefix or a native provider.
        if (offReferences.length) for (const plugin of await this.managedPlugins(shownView)) {
          if (!plugin.enabled && plugin.packager) disabledNames.push({ name: plugin.name, role: 'platform' });
        }
        const available = await this.nativeProviders(this.repo, this.workspace, false);
        const providers = available.providers.map(presentProvider);
        const handProviders = handRegistry(catalog, available, all).providers;
        // Per Hands preset, where Hand input can run: the same shared rule the runs and packages resolve with.
        // Apps' own Custom values too: an app on them asks for their availability.
        const presetIds = ['default', ...(await readHandPresetsState(this.repo, this.workspace).then(state => state.presets.map(preset => preset.id), () => []))];
        const handAvailability = Object.fromEntries((await Promise.all(presetIds.map(async id => {
          const preset = await readHandPreset(this.repo, this.workspace, id).catch(() => null);
          return preset ? [[id, handAvailabilityByPlatform({ exists: preset.provider !== null, provider: preset.provider }, handProviders)]] : [];
        }))).flat());
        // What the last run reported its enabled plugins actually use (`inUse`), shown in the app's Hands section.
        const handsInUse = this.handsInUse(catalog);
        sendJson(res, 200, { ...available, providers, handProviders, handAvailability, handsInUse, servicesAbsent: shownView.absent,
          agentsEnabled: activePlugins.some(plugin => plugin.key === 'bundled:agents' && !!plugin.meta.exports?.['panel-extension']),
          disabled: [...new Map([...disabled.map(({ name, role }) => ({ name, role })), ...disabledNames]
            .map((provider) => [`${provider.role}:${provider.name}`, provider])).values()],
          packagers: platformsFor(view, 'host'), headsetPlatforms: platformsFor(view, 'webxr'), standaloneTargets,
          packagerLabels: Object.fromEntries(view.found.filter(({ packager }) => packager.label)
            .map(({ packager }) => [packager.name, packager.label])),
          // Declared platform capabilities only (booleans); a platform that declares none has its target's.
          platformCapabilities: Object.fromEntries(view.found.flatMap(({ packager, run }) => {
            const capabilities = declaredCapabilities(packager, run ?? null);
            return capabilities ? [[packager.name, capabilities]] : [];
          })),
          // Checked Run declarations only: never the packager's own object, so nothing unchecked reaches the panel.
          platformRuns: Object.fromEntries(view.found.flatMap(({ packager, run }) => run ? [[packager.name, run]] : [])),
          // Each declared platform's owner identity and the builds its values apply to, from the server's own registry: the
          // panel builds the same registry from these and the declarations above, never choosing an owner itself.
          platformRunOwners: Object.fromEntries(runRegistryOf(view.found).entries.filter((entry) => !entry.runPlatform.startsWith('core:'))
            .map((entry) => [entry.ownerKey, { runPlatform: entry.runPlatform, builds: entry.builds ?? null }])),
          packagerProblems: view.problems, pluginProblems: catalog.problems });
        return true;
      }
      case 'GET plugins/cache':
        sendJson(res, 200, await reviewWorkingCache({ core: this.repo, workspace: this.workspace })); return true;
      case 'DELETE plugins/cache':
        sendJson(res, 202, jobSummary(this.cleanupWorkingCache(undefined, await readJson(req)))); return true;
      case 'POST plugins/setup-bundled':
        sendJson(res, 202, jobSummary(this.setupBundledServices())); return true;
      case 'GET plugins/runtime': {
        try { const runtime = await embeddedServiceRuntime(this.repo, this.workspace); sendJson(res, 200, { available: true, installed: runtime.installed, problem: null }); }
        catch (error) { sendJson(res, 200, { available: false, installed: true, problem: (error as Error).message }); }
        return true;
      }
      case 'GET plugins/manage': {
        const view = this.presentedView();
        sendJson(res, 200, { plugins: await this.managedPlugins(view), services: view.status, problems: (await this.listedCatalog(false, undefined, view)).problems });
        return true;
      }
      case 'GET background-rebuild':
        sendJson(res, 200, this.backgroundRebuildState()); return true;
      case 'POST background-rebuild': {
        const { enabled } = await readJson<{ enabled?: unknown }>(req);
        if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be true or false');
        sendJson(res, 200, this.setBackgroundRebuild(enabled)); return true;
      }
      case 'POST background-rebuild/retry':
        if (!this.retryBackgroundRebuild()) throw new HttpError(409, 'Background rebuilds are off');
        sendJson(res, 200, this.backgroundRebuildState()); return true;
      case 'GET host/setup':
        sendJson(res, 200, await this.desktopSetup.check()); return true;
      case 'POST host/setup':
        sendJson(res, 202, jobSummary(await this.setupDesktop(await readJson(req)))); return true;
      case 'POST host/rebuild':
        if (await this.desktopSetup.isBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before rebuilding');
        if (this.handSessions.busy || this.preparingNativeRun || this.runner.busy) throw new HttpError(409, 'stop Hands and the running or starting host first: its exe must not overlap a rebuild');
        if (this.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before rebuilding');
        const { all = false } = await readJson<{ all?: unknown }>(req);
        if (typeof all !== 'boolean') throw new HttpError(400, 'all must be true or false');
        // Rebuild prepares only what is missing or outdated; Rebuild all prepares every entry, as one job of the same kind.
        sendJson(res, 202, jobSummary(this.startPreparedJob(jobPreparation('host-rebuild', all), 'host-rebuild', null, all ? 'Rebuild' : 'Rebuild app-host', async ctx => {
          // After the host steps, the workspace apps that need it (core copies or build output out of date).
          const apps = await this.rebuildStaleApps(ctx);
          this.appStatus.stale = true;
          ctx.line(apps.failed.length ? 'Rebuild complete; some apps need attention.' : 'Rebuild complete.');
          return { ...await resolvedHostFreshness(this.repo, this.workspace), apps };
        })));
        return true;
      case 'GET update/available':
        sendJson(res, 200, this.remoteUpdates.status); return true;
      case 'GET update': {
        // While an update job runs Git in the clones, answer from the last status instead of running Git beside it.
        const updating = this.jobs.active().some(job => job.kind === 'update');
        if (!updating) {
          const scan = this.updateStatusRead ??= updateStatus(this.repo, this.workspace, this.updateDeps.git);
          try { this.updateLast = await scan; }
          finally { if (this.updateStatusRead === scan) this.updateStatusRead = null; }
        }
        // Before the first completed scan, only updating=true is available; never start another Git read beside it.
        sendJson(res, 200, { ...this.updateLast, updating: this.jobs.active().some(job => job.kind === 'update'), queued: this.updateQueued });
        return true;
      }
      case 'POST update': {
        if (await this.desktopSetup.isBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before updating');
        // A running or starting app loads files Update replaces, so Update waits for it to stop instead of being refused.
        if (this.appHoldsHost()) { sendJson(res, 202, this.queueUpdate()); return true; }
        // startJob revalidates launch/mutation guards and reserves Update synchronously after this last await.
        // Repository eligibility belongs inside the job, never in a global workspace or plugin-services preflight.
        sendJson(res, 202, jobSummary(this.startUpdateJob()));
        return true;
      }
      case 'GET preview/hands': {
        const q = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams, current = this.previewProjection, live = this.liveHands;
        if (!current || !live || !this.runner.busy || q.get('route') !== current.route || q.get('token') !== current.token || q.get('session') !== current.session || q.get('project') !== current.projectId)
          throw new HttpError(404, 'Hands preview scope is not active');
        if (q.get('ack') === String(live.envelope.sequence) && q.get('revision') === live.envelope.revision) {
          let correction; try { const raw = q.get('correction'); if (raw && raw.length <= 2048) correction = JSON.parse(raw); } catch { /* Invalid evidence cannot acknowledge correction. */ }
          live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision, ...(correction ? { correction } : {}) });
        }
        res.setHeader('cache-control', 'no-store'); sendJson(res, 200, live.envelope); return true;
      }
      case 'GET preview/hold': {
        const query = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams, current = this.previewProjection;
        if (!current || !this.runner.busy || query.get('token') !== current.token || query.get('session') !== current.session) throw new HttpError(404, 'The preview is not waiting');
        res.setHeader('cache-control', 'no-store'); sendJson(res, 200, { href: current.release ?? null }); return true;
      }
      case 'GET preview/projection': {
        const query = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams;
        const current = this.previewProjection;
        if (!current || query.get('route') !== current.route || query.get('token') !== current.token) throw new HttpError(404, 'preview projection scope is not active');
        sendJson(res, 200, { route: current.route, projection: current.projection });
        return true;
      }
      case 'POST preview/projection': {
        const { route, token, projection } = await readJson<{ route?: string; token?: string; projection?: string }>(req);
        const current = this.previewProjection;
        if (!current || route !== current.route || token !== current.token) throw new HttpError(409, 'preview projection scope is not active');
        if (projection !== 'perspective' && projection !== 'orthographic') throw new HttpError(400, 'preview projection is invalid');
        try { this.runner.setPreviewView(projection === 'orthographic'); }
        catch (error) { throw new HttpError(409, (error as Error).message); }
        current.projection = projection;
        sendJson(res, 200, { route, projection });
        return true;
      }
      case 'POST preview/close': {
        const { route, token, session } = await readJson<{ route?: string; token?: string; session?: string }>(req);
        const current = this.previewProjection;
        if (!current || !current.fullscreen || route !== current.route || token !== current.token || session !== current.session)
          throw new HttpError(409, 'fullscreen preview scope is not active');
        try { await this.runner.closePreview(); }
        catch (error) { throw new HttpError(409, (error as Error).message); }
        if (this.previewProjection === current) this.previewProjection = null;
        sendJson(res, 200, { closed: true });
        return true;
      }
      case 'GET cursor-styles':
        // The runtime's cursor styles with their names, for an app's Runtime > Cursor.
        sendJson(res, 200, cursorStyleChoices());
        return true;
      case 'GET run':
        sendJson(res, 200, { state: this.runner.state(), log: this.runner.logLines() });
        return true;
      case 'POST run/pause': {
        const body = await readJson<{ paused?: unknown }>(req);
        if (typeof body?.paused !== 'boolean') throw new HttpError(400, 'paused must be a boolean');
        try { await this.runner.setPaused(body.paused); } catch (error) { throw new HttpError(409, (error as Error).message); }
        sendJson(res, 200, this.runner.state());
        return true;
      }
      case 'GET activity':
        sendJson(res, 200, { entries: this.activity.list() });
        return true;
      case 'POST activity': {
        // A line is short: the body is capped well below the panel's general JSON limit.
        let body: unknown;
        try { body = JSON.parse((await readBody(req, 16384)).toString('utf8') || '{}'); } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'body is not valid JSON'); }
        try { sendJson(res, 200, { entry: this.activity.append(body as never) }); }
        catch (error) { if (error instanceof ActivityRejected) throw new HttpError(400, error.message); throw error; }
        return true;
      }
      case 'POST activity/clear':
        this.activity.clear();
        sendJson(res, 200, { cleared: true });
        return true;
      case 'POST run/clear-log':
        this.runner.clearLog();
        sendJson(res, 200, { cleared: true });
        return true;
      case 'POST run/stop': {
        const projection = this.previewProjection, cleanup = this.headsetCleanup, preparing = this.controllerAssetsPreparing;
        this.retireHeadset?.();
        await this.runner.stop();
        await preparing?.catch(() => {});
        await cleanup;
        if (this.previewProjection === projection) this.endRun();
        await this.controllerAssetsCleanup;
        sendJson(res, 200, this.runner.state());
        return true;
      }
      case 'POST run/frame-governor': {
        // Either the switch (`enabled`) or every stepper's value (`tuning`), for the run that drew the control.
        const body = await readJson<{ projectId?: unknown; runEpoch?: unknown; enabled?: unknown; tuning?: Record<string, unknown> }>(req);
        const tuning = body?.tuning && typeof body.tuning === 'object' && !Array.isArray(body.tuning)
          && Object.keys(body.tuning).length === GOVERNOR_TUNING.length && GOVERNOR_TUNING.every(setting => isGovernorTuning(setting, body.tuning![setting.key]))
          ? body.tuning as GovernorTuning : null;
        if (typeof body?.projectId !== 'string' || typeof body.runEpoch !== 'string' || (typeof body.enabled === 'boolean') === (body.tuning !== undefined)
          || (body.tuning !== undefined && !tuning))
          throw new HttpError(400, 'Sync render with tracking needs the running project, run epoch and a boolean or every stepper value');
        try { sendJson(res, 200, tuning ? await this.runner.setFrameGovernorTuning(body.projectId, body.runEpoch, tuning) : await this.runner.setFrameGovernor(body.projectId, body.runEpoch, body.enabled as boolean)); }
        catch (error) { throw new HttpError(409, (error as Error).message); }
        return true;
      }
      case 'POST run/cameras': {
        const { enabled } = await readJson<{ enabled?: boolean }>(req);
        if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be a boolean');
        try { await this.runner.setCameras(enabled); }
        catch (e) { throw new HttpError(409, (e as Error).message); }
        sendJson(res, 200, this.runner.state());
        return true;
      }
      case 'POST run/view': {
        const { flat } = await readJson<{ flat?: boolean }>(req);
        try {
          await this.runner.setView(flat === true);
        } catch (e) {
          throw new HttpError(409, (e as Error).message);
        }
        sendJson(res, 200, this.runner.state());
        return true;
      }
      case 'POST run/stop-foreign': {
        const { pid } = await readJson<{ pid?: number }>(req);
        if (!pid || !this.runner.state().foreign.some((f) => f.pid === pid)) throw new HttpError(400, 'not a host reported as running elsewhere');
        await this.runner.stopForeign(pid);
        sendJson(res, 200, this.runner.state());
        return true;
      }
      case 'POST restart': {
        const checkRestart = () => {
          const kinds = this.jobs.active().map(job => job.kind), blocked = restartBlocker(kinds);
          if (blocked) throw new HttpError(409, blocked, { retryWhenIdle: true, ...(restartBlockerKind(kinds) === 'host-rebuild' ? { code: 'rebuild-running' } : {}) });
        };
        checkRestart();
        const { confirm, ifIdle, expectedInstanceId, expectedRun, retryUpdateActivation } = await readJson<{
          confirm?: boolean; ifIdle?: boolean; expectedInstanceId?: string; expectedRun?: number; retryUpdateActivation?: boolean;
        }>(req);
        checkRestart();
        if ([confirm, ifIdle, retryUpdateActivation].some(flag => flag !== undefined && typeof flag !== 'boolean'))
          throw new HttpError(400, 'Restart flags must be boolean');
        if ((ifIdle || retryUpdateActivation || expectedInstanceId !== undefined || expectedRun !== undefined) && expectedInstanceId !== this.instanceId)
          throw new HttpError(409, 'The panel instance has changed');
        if (ifIdle && confirm !== false) throw new HttpError(409, 'Automatic restart cannot force active work');
        // A person can retry a timed-out Update restart only on the still-serving, idle originating instance.
        if (retryUpdateActivation && (!ifIdle || !this.pendingUpdateActivation || !(this.restartPending || this.warmRestartFailure) || (!this.warmRestartFailure && Date.now() - this.restartRequestedMs < 30_000)))
          throw new HttpError(409, 'The previous Update restart has not timed out.');
        const busy = this.maintenanceActivity();
        const appRun = this.runner.busy ? this.runner.state().startedMs : null;
        // Update's Restart now only confirms stopping the app shown in its notice, not newly started or other work.
        const scopedConfirm = expectedRun !== undefined;
        if (scopedConfirm && !this.pendingUpdateActivation) throw new HttpError(409, 'No Update is waiting for restart');
        const canStopApp = confirm && Number.isSafeInteger(expectedRun) && appRun === expectedRun && busy.length === 1;
        if (busy.length && (scopedConfirm ? !canStopApp : !confirm)) {
          if (ifIdle || scopedConfirm) throw new HttpError(409, 'Waiting for the panel to become idle', { retryWhenIdle: true, appRun });
          throw new HttpError(409, `${busy.join('; ')}. Restart anyway? The host is stopped cleanly first.`, { needsConfirm: 'restart' });
        }
        sendJson(res, 200, { restarting: true, restartPreparing: this.warmRestartEnabled && !this.restartPending, pid: process.pid, instanceId: this.instanceId, repo: this.repo, workspace: this.workspace, projects: this.projects });
        this.beginRestart(retryUpdateActivation, Boolean(confirm && !scopedConfirm), confirm && this.runner.busy ? appRun : null);
        return true;
      }
      case 'POST quit': {
        const { confirm } = await readJson<{ confirm?: boolean }>(req);
        const maintenance = restartBlocker(this.jobs.active().map(job => job.kind));
        if (maintenance) throw new HttpError(409, maintenance, { retryWhenIdle: true });
        const busy = this.maintenanceActivity();
        if (busy.length && !confirm) throw new HttpError(409, `${busy.join('; ')}. Quit anyway? The host is stopped cleanly first.`, { needsConfirm: 'quit' });
        // A publication preparing in another request must not start during the delay before onQuit.
        this.quitPending = true;
        sendJson(res, 200, { quitting: true });
        log('[panel] quit requested');
        setTimeout(() => this.onQuit(), 50);
        return true;
      }
    }
    return false;
  }

  /** While the panel serves pages, a package added or removed outside it (Explorer) updates their lists too. */
  watchPackages(): void {
    this.stopPackageWatch();
    this.stopPackageWatch = this.packages.watch(() => this.hub.send('packages-changed', {}));
  }

  beginDisposal(): void {
    this.disposing = true;
    this.closeHeadsetFence();
    this.clearHeadsetWarm();
    this.keeper?.close(); this.keeper = null;
    this.appAi.close();
  }

  async dispose(): Promise<void> {
    this.beginDisposal();
    if (this.updateActivationTimer) clearTimeout(this.updateActivationTimer);
    this.updateActivationTimer = null;
    this.pendingUpdateActivation = null;
    // A passive scan cannot publish after disposal begins. Only a service change already in flight needs draining.
    const serviceChange = this.servicesSync?.serviceChange;
    const discoveryFailure = serviceChange
      ? await within(serviceChange, this.discoveryTimeoutMs, 'Plugin service change').then(() => null, (error: Error) => error)
      : null;
    const jobs = this.jobs.active().filter(job => !cancelBlockedReason(job));
    // Cancel queued jobs first so ending a running job cannot start another during shutdown.
    for (const job of [...jobs].sort((a, b) => Number(b.state === 'queued') - Number(a.state === 'queued'))) this.jobs.cancel(job.id);
    await within(Promise.all(jobs.map(job => this.jobs.wait(job))), this.serviceCloseMs, 'cancelled jobs').catch(error => log(`[panel] Shutdown: ${(error as Error).message}`));
    // Start both retirements before awaiting optional verification. Input owners stop independently.
    const extensions = this.extensions.close(), recorded = this.recordedInputs.close();
    this.captureTargets.close(); this.rawHandPublications.close(); this.deliveredAppInputs.close();
    const hands = this.handSessions.close(), mesh = this.stopMesh();
    this.setLiveHands(null);
    this.stopPackageWatch();
    const previewModels = this.previewModels; this.previewModels = null;
    await previewModels?.then(folder => fs.rm(path.dirname(folder), { recursive: true, force: true, maxRetries: 3 }), () => {});
    const retryTab = this.runner.busy ? null : this.retryHeadsetTab;
    this.retryHeadsetTab = null;
    if (this.runner.busy) await this.runner.stop();
    else await retryTab?.();
    await within(Promise.all([this.headsetCleanup, this.headsetWarmDrain]), 3_200, 'Headset cleanup').catch(() => {});
    this.retryHeadsetTab = null;
    this.runner.handTimelines.close();
    await this.remoteUpdates.close();
    // A disconnected status client releases its HTTP socket before the scan releases its Git processes.
    await Promise.all([hands, mesh, extensions, recorded, this.updateStatusRead?.catch(() => {})]);
    const statusReads = [...this.publicationStatuses.values()].flatMap(entry => entry.refresh ? [entry.refresh] : []).concat([...this.headsetStatusReads]);
    await within(Promise.allSettled(statusReads), this.statusDrainMs, 'a publication status read');
    const closeFailure = await closeServices([...this.retainedServices.values()], this.serviceCloseMs);
    if (closeFailure) throw new Error(closeFailure);
    this.retainedServices.clear();
    if (discoveryFailure) throw discoveryFailure;
  }
}
