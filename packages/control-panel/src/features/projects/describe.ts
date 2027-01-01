import fs from 'node:fs/promises';
import path from 'node:path';
import { defaultEntry, identityOf, isArchivedId, projectManifest, type Manifest, type Project } from '../../projects.ts';
import { readProjectRunSettings, projectRunSettingsFile, withRunSettings } from '../../project-run-settings.ts';
import { effectiveProjectOutput } from '../../embedded-project-output.ts';
import { bundledBuildPlan, resolveProjectOutput, projectPreviewRoute, projectBuildRoot } from '../../project-build.ts';
import { projectFile } from '../../embedded-projects.ts';
import { defaultProjectIcon, projectIconSource } from '../../project-icons.ts';
import { embeddedProjectRoot, embeddedManifestRevision } from '../../embedded-project-state.ts';
import { readHandPresetsState, appHandPresetsList } from '../../hands-presets-state.ts';
import { projectComponentGroups } from '../../component-settings.ts';
import { publicationCard } from '../../publication.ts';
import type { ProviderSettingsOptions } from '../../project-provider-settings.ts';
import type { ProjectDescriptionHost } from './contracts.ts';

export function entryDir(p: Project, m: Manifest): string {
  return path.resolve(p.dir, m.entry ?? defaultEntry(m.kind));
}

export function iconPath(p: Project, m: Manifest | null): string | null {
  return m?.icon ? path.resolve(p.dir, m.icon) : null;
}

async function mtime(file: string | null): Promise<number | null> {
  if (!file) return null;
  return fs.stat(file).then((s) => s.mtimeMs, () => null);
}

/** A project as the UI sees it (`projects`: the project repository root). */
export async function describeProject(projects: string, p: Project, panel: ProjectDescriptionHost, discoveryPending = false, options: ProviderSettingsOptions = {}) {
  const runSettings = p.readOnly && p.manifest ? await readProjectRunSettings(panel.repo, panel.workspace, p, options)
    .then(value => ({ value, problem: null as string | null }), error => ({ value: null, problem: (error as Error).message })) : null;
  const m = runSettings?.value ? withRunSettings(p, runSettings.value).manifest : p.manifest;
  const output = p.workingRoot && m ? await effectiveProjectOutput(panel.repo, panel.workspace, p).catch(error => ({ entry: null, origin: 'cache' as const, generation: null, problem: (error as Error).message }))
    : p.readOnly && m ? await resolveProjectOutput(panel.repo, panel.workspace, p) : null;
  const buildPlan = p.readOnly && m ? await bundledBuildPlan(panel.repo, p).then(() => ({ available: true, reason: null as string | null }), error => ({ available: false, reason: (error as Error).message })) : null;
  const entry = output ? output.entry : m ? entryDir(p, m) : null;
  const assetTime = async (relative: string) => projectFile(p, relative).then(mtime, () => null);
  const relativeEntry = m?.entry ?? (m ? defaultEntry(m.kind) : '.');
  const staticReady = p.workingRoot && m && !m.scripts?.build ? await assetTime(`${relativeEntry}/index.html`) : null;
  const webBuildMs = entry ? output ? await mtime(path.join(entry, 'index.html')) : await assetTime(`${relativeEntry}/index.html`) : staticReady;
  // The build's 3D icon (icon.js next to index.html), which a launcher imports from the preview route.
  const iconModelMs = entry ? output ? await mtime(path.join(entry, 'icon.js')) : await assetTime(`${relativeEntry}/icon.js`) : null;
  const iconMs = m?.icon ? await assetTime(m.icon) : null;
  const iconSource = await projectIconSource(panel.repo, p);
  const packageId = m ? identityOf(m)?.id : undefined;
  // The newest package of this identity in either layout (builds/<channel>/<version>/ or the earlier flat one).
  const built = typeof packageId === 'string' ? (await panel.packages.list()).filter(pkg => pkg.id === packageId) : [];
  const zipMs = built.length ? Math.max(...built.map(pkg => pkg.builtMs)) : null;
  const publicationPromise = panel.publicationOf(m, discoveryPending);
  let standalone = m;
  let publicationStandalonePromise = publicationPromise;
  if (m && (m.target !== 'webxr' || m.platform)) {
    standalone = { ...m, target: 'webxr' };
    delete standalone.platform;
    publicationStandalonePromise = panel.publicationOf(standalone, discoveryPending);
  }
  const publicationDestinationsPromise = panel.publicationDestinationsOf(standalone, discoveryPending);
  const [publication, publicationStandalone, publicationDestinations] = await Promise.all([publicationPromise, publicationStandalonePromise, publicationDestinationsPromise]);
  return {
    id: p.id,
    key: p.key ?? `workspace:${p.id}`,
    origin: p.origin ?? 'workspace',
    readOnly: p.readOnly ?? false,
    canDelete: p.origin !== 'bundled',
    preferenceKey: p.origin === 'bundled' ? `bundled:${path.basename(embeddedProjectRoot(panel.repo, panel.workspace, projects, p))}` : p.id,
    stateProblem: p.stateProblem ?? null,
    refreshProblem: panel.workingCopyRefreshProblem(p),
    runDefaults: p.runDefaults ?? runSettings?.value?.values ?? null,
    build: output ? { path: path.relative(panel.workspace, projectBuildRoot(panel.repo, panel.workspace, p)).split(path.sep).join('/'), origin: output.origin, generation: output.generation, problem: output.problem, canRebuild: buildPlan?.available ?? false, reason: buildPlan?.reason ?? null } : null,
    runSettings: runSettings?.value ?? null,
    runSettingsProblem: runSettings?.problem ?? null,
    runSettingsPath: p.readOnly ? path.relative(panel.workspace, projectRunSettingsFile(panel.repo, panel.workspace, p)).split(path.sep).join('/') : null,
    section: p.section,
    dir: path.relative(await fs.realpath(p.readOnly ? panel.repo : projects), p.dir).split(path.sep).join('/'),
    manifest: m,
    handPresets: await readHandPresetsState(panel.repo, panel.workspace).then(appHandPresetsList, () => []),
    // Custom values an app's Hands dialog made (an owned preset), shown as Custom. Runs, previews and packages resolve
    // the same owned preset whichever app owns it (a copied manifest points at another app's), so Settings says Custom
    // for any owned preset and both agree on the values used.
    handCustomPreset: typeof m?.handPreset === 'string' && m.handPreset.startsWith('p-')
      ? await readHandPresetsState(panel.repo, panel.workspace).then(state => state.presets.some(preset => preset.id === m.handPreset && preset.owner !== undefined) ? m.handPreset : null, () => null) : null,
    componentGroups: m ? await projectComponentGroups(panel.repo, panel.workspace, projects, m) : [],
    errors: [...p.errors, ...(p.stateProblem ? [{ field: '', message: p.stateProblem }] : []), ...(panel.workingCopyRefreshProblem(p) ? [{ field: '', message: panel.workingCopyRefreshProblem(p)! }] : []), ...(runSettings?.problem ? [{ field: '', message: `${runSettings.problem} (${projectRunSettingsFile(panel.repo, panel.workspace, p)})` }] : [])],
    manifestMtimeMs: p.manifestMtimeMs,
    manifestFile: projectManifest(p),
    legacyRuntime: p.origin !== 'bundled' && await (await import('../../app-migration.ts')).needsAppMigration(p),
    manifestRevision: p.origin === 'bundled' ? embeddedManifestRevision(p, runSettings?.value?.revision) : undefined,
    entryExists: webBuildMs !== null,
    webBuildMs,
    icon: {
      generated: iconSource.generated,
      authored: iconSource.authored,
      custom: iconMs !== null, mtimeMs: iconMs, changedSincePackage: iconMs !== null && zipMs !== null && iconMs > zipMs,
      drawing: iconMs === null ? defaultProjectIcon(m?.iconColor, m?.iconShape).drawing : null,
      model: iconModelMs !== null ? `${projectPreviewRoute(p, output ?? undefined)}icon.js` : null,
    },
    running: panel.runner.projectId === p.id,
    // The launcher card this project presents everywhere: the same contract a publisher records with a deployment.
    card: m ? publicationCard(m, iconModelMs !== null) : null,
    canDev: !!m?.scripts?.dev,
    archived: isArchivedId(p.id),
    // A deferred plugin reload loads by itself once running work ends: not a rebuild need, though actions wait for it.
    componentsNeedRebuild: (status => status.pending && !status.waiting)(panel.pluginServiceStatus()),
    // Packaging and publication below are empty then, not the app's: the page keeps the last ones it was given.
    pluginServicesAbsent: panel.pluginServicesAbsent(),
    packaging: panel.packagingOf(m, discoveryPending),
    packagingChoices: panel.packagingChoicesOf(m, discoveryPending),
    publication,
    publicationStandalone,
    publicationDestinations,
  };
}
