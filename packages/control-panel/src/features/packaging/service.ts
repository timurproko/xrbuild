import path from 'node:path';
import { withoutObsoleteEmbed } from '../../package-embed.ts';
import type { Manifest } from '../../projects.ts';
import { buildTargetOf, selectionOf } from '../../projects.ts';
import { packagerFor, publishedOnly, targetOf, validSetupStatus, type BuildTarget, type IdentityField, type PackagerDiscovery, type PackagerSetupStatus } from '../../packagers.ts';
import type { PackageBuildRequest, Packaging, PackagingBuildPort, PackagingIconPort, PackagingSetupPort } from './contracts.ts';
import type { Job } from '../../jobs.ts';
import { throwIfJobCancelled } from '../../jobs.ts';
import { HttpError } from '../../http.ts';
import type { AdmittedRunSettings } from '../../run-operation-snapshot.ts';
import { handPackageSupport } from '../../hand-package-support.ts';
import type { PluginCatalog } from '../../extension-catalog.ts';

const TARGET_LABEL: Record<BuildTarget, string> = { host: 'Desktop', webxr: 'WebXR' };

type Identity = (manifest: Manifest, platform: string, fields: readonly IdentityField[], publishedOnlyPackager?: boolean) => Record<string, string>;

export const packageIdentityOf: Identity = (manifest, platform, fields, publishedOnlyPackager = false) => {
  const identity = Object.fromEntries(Object.entries(manifest.plugins?.[platform] ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !(publishedOnlyPackager && entry[0] === 'embed')));
  if (fields.some(field => field.key === 'title') && !identity.title) identity.title = manifest.name;
  if (fields.some(field => field.key === 'version') && !identity.version) identity.version = '0.1.0';
  const idField = fields.find(field => field.key === 'id' && field.deriveStyle);
  if (idField && (!identity.id || idField.followsTitle)) {
    const title = identity.title ?? manifest.name;
    if (idField.deriveStyle === 'filename') identity.id = `${idField.prefix ?? ''}${title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
    else {
      const name = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
      identity.id = `${idField.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
    }
  }
  return identity;
};

export function packagingOf(manifest: Manifest | null, registry: PackagerDiscovery, identityOf: Identity, metadataOnly = false): Packaging {
  const none = (platform: string, reason: string, channel = platform): Packaging => ({ available: false, platform, channel, packager: null, fields: [], errors: [], reason });
  if (!manifest) return none('', 'the manifest has errors');
  if (manifest.kind !== 'app') return none('', 'test projects are not packaged');
  const selectedPlatform = selectionOf(manifest).platform;
  const target = buildTargetOf(manifest);
  const found = selectedPlatform
    ? packagerFor(registry, selectedPlatform)
    : registry.found.find(item => item.packager.standalone && targetOf(item.packager) === target) ?? null;
  const platform = selectedPlatform || found?.packager.name || '';
  const channel = selectedPlatform || (target === 'host' && found?.packager.standalone ? 'desktop' : found?.packager.name ?? '');
  if (!found) return none(platform, selectedPlatform ? `no packager plugin for platform "${selectedPlatform}"` : 'the app has no standalone packager');
  if (targetOf(found.packager) !== target) return none(platform, `the "${platform}" packager builds for the ${TARGET_LABEL[targetOf(found.packager)]} target, the app is set to ${TARGET_LABEL[target]}`);
  const effectiveIdentity = identityOf(manifest, platform, found.packager.identityFields, publishedOnly(found.packager));
  const errors = metadataOnly ? [] : found.packager.validate(effectiveIdentity).map(error => ({ field: `plugins.${platform}.${error.field}`, message: error.message }));
  return { available: true, platform, channel, packager: found.packager.name, setupSupported: !!found.packager.setup,
    fields: found.packager.identityFields, fullscreen: found.packager.fullscreen === true,
    ...(publishedOnly(found.packager) ? { publishedOnly: true } : {}), errors, reason: null };
}

export function withoutObsoleteContentChoices(manifest: Manifest, registry: PackagerDiscovery): Manifest {
  return withoutObsoleteEmbed(manifest, registry.found.filter(({ packager }) => publishedOnly(packager)).map(({ packager }) => packager.name));
}

export function packagingChoicesOf(manifest: Manifest | null, registry: PackagerDiscovery, identityOf: Identity, metadataOnly = false): Record<string, Packaging> {
  if (!manifest || manifest.kind !== 'app') return {};
  const choices: Array<[BuildTarget, string]> = [['host', ''], ['webxr', ''], ...registry.found
    .filter(({ packager }) => !packager.standalone)
    .map(({ packager }): [BuildTarget, string] => [targetOf(packager), packager.name])];
  return Object.fromEntries(choices.map(([target, platform]) => {
    const candidate: Manifest = { ...manifest };
    if (target === 'webxr') candidate.target = 'webxr'; else delete candidate.target;
    if (platform) candidate.platform = platform; else delete candidate.platform;
    return [`${target}:${platform}`, packagingOf(candidate, registry, identityOf, metadataOnly)];
  }));
}

export function renderIcon(port: PackagingIconPort, project: import('../../projects.ts').Project): Job {
  const initial = project.origin === 'bundled' ? port.manifestOf(project) : port.editableManifest(project);
  if (!initial) throw new HttpError(409, 'the project manifest is unavailable');
  if (project.origin !== 'bundled') port.assertWritable(project, path.resolve(project.dir, initial.icon ?? 'icon.png'), true);
  return port.startIconJob(project.id, `Icon render: ${initial.name}`, async context => {
    project = await port.prepareProject(project);
    const manifest = port.editableManifest(project), entry = port.entryOf(project, manifest);
    const rel = manifest.icon ?? 'icon.png', output = path.resolve(project.dir, rel);
    port.assertWritable(project, output);
    if (project.workingRoot) await port.ensureBrowserBuild(project, manifest, context);
    const fresh = await port.hostFreshness();
    if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
    port.assertWritable(project, output);
    await context.run(process.execPath, [port.appIconFile, 'render', '--app', entry, '--out', output, '--runtime', fresh.runtimeDir], { cwd: port.repo });
    if (!manifest.icon) await port.updateManifestIcon(project.id, rel);
  });
}

export async function packageBuild(port: PackagingBuildPort, project: import('../../projects.ts').Project, body: PackageBuildRequest): Promise<Job> {
  const waiting = port.jobs.active().some(job => job.kind === 'host-rebuild');
  if (!waiting && (port.servicesChanging() || port.preparingRebuild())) throw port.servicesRefusal('Plugin services are changing; retry after the update');
  const admission = await port.admitDelivery(project, body), { settings } = admission;
  const manifest = port.manifestFor(project, settings);
  await port.checkHandPackageSupport(settings);
  const prepare = () => port.withPluginServices(async () => port.preparePackageBuild(await port.prepareProject(project), body, admission));
  if (waiting) return port.startPackageJob(project.id, `Build package: ${manifest.name}`, async context => (await prepare()).work(context));
  const platform = port.packagingOf(manifest).platform, native = settings.target.startsWith('host:');
  try { await port.packagePublication(manifest, platform); }
  catch (error) { throw new HttpError(409, (error as Error).message); }
  if (await port.preparationNeeded({ action: 'package', native })) {
    project = await port.prepareProject(project);
    return port.startPackageJob(project.id, `Build package: ${project.manifest?.name ?? project.id}`, async context => {
      await port.prepareForPackage(context, native);
      return (await prepare()).work(context);
    });
  }
  return port.withPluginServices(async () => {
    const recipe = await port.preparePackageBuild(await port.prepareProject(project), body, admission);
    return port.startPackageJob(project.id, recipe.title, recipe.work);
  });
}

export async function checkHandPackageSupport(settings: Pick<AdmittedRunSettings, 'target' | 'hands'>, loadCatalog: () => Promise<PluginCatalog>): Promise<void> {
  if (!settings.target.startsWith('host:') || !settings.hands) return;
  const catalog = await loadCatalog();
  const support = handPackageSupport(settings.hands.postprocessing, catalog.selected.flatMap(plugin => plugin.meta.handMesh
    ? [{ owner: plugin.key, id: plugin.meta.handMesh.id, declaration: plugin.meta.handMesh }] : []));
  if (support.reason) throw new HttpError(409, support.reason);
}

export async function preparePackageSetup(port: PackagingSetupPort, project: import('../../projects.ts').Project, acceptTerms: boolean, step?: string): Promise<Job> {
  port.editableManifest(project);
  const manifest = await port.deliveryManifest(project), packager = selectedPackager(manifest, port.registry, packageIdentityOf);
  if (!packager.setup || !packager.setupStatus) throw new HttpError(409, 'this packager does not offer setup');
  const status = await port.setupStatus(project, manifest);
  // Only install an explicit missing step the packager marked installable, after its own license is accepted.
  if (step !== undefined) {
    const target = status.steps?.find(item => item.id === step);
    if (!target || !target.installable || target.state !== 'missing') throw new HttpError(409, 'this setup step cannot be installed now; refresh the checklist');
    if (target.termsUrl && !acceptTerms) throw new HttpError(409, 'accept the license before installing', { termsUrl: target.termsUrl });
    return port.startJob(project.id, `Install ${target.label} (${packager.name})`, async context => {
      // Cancel must reach each packager's downloads and installer processes.
      try { await packager.setup!({ log: context.line, acceptTerms, step, signal: context.signal }); }
      catch (error) { throwIfJobCancelled(context); throw error; }
      // Setup may alter plugin configuration, so the shared discovery gate can reject a nested status check here.
      const raw = await packager.setupStatus!();
      const after = validSetupStatus(raw) ? raw.steps?.find(item => item.id === step) : undefined;
      if (after?.state !== 'ready') throw new Error(`${target.label} is not ready after installing`);
      context.line(`${target.label} is ready.`);
      return { platform: packager.name, step };
    });
  }
  if (status.state !== 'setup-required') throw new HttpError(409, status.reason ?? `packager is ${status.state}; setup is not available`);
  if (status.termsUrl && !acceptTerms) throw new HttpError(409, 'acknowledge the packager terms before setup', { termsUrl: status.termsUrl });
  return port.startJob(project.id, `Set up package tools (${packager.name})`, async context => {
    await port.checkEffectiveManifest(project);
    await packager.setup!({ log: context.line, acceptTerms });
    const ready = await port.setupStatus(project, manifest);
    if (ready.state !== 'ready') throw new Error(ready.reason ?? 'packager prerequisites are not ready after setup');
    context.line('Package tools are ready. Build package is available.');
    return { platform: packager.name };
  });
}



export async function packageSetupStatus(manifest: Manifest, registry: PackagerDiscovery, identityOf: Identity): Promise<PackagerSetupStatus> {
  const packaging = packagingOf(manifest, registry, identityOf);
  if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
  const packager = packagerFor(registry, packaging.platform)!.packager;
  if (!packager.setupStatus) return { state: 'ready' };
  let status: unknown;
  try { status = await packager.setupStatus({ identity: Object.freeze(identityOf(manifest, packaging.platform, packager.identityFields, publishedOnly(packager))) }); }
  catch { return { state: 'unavailable', reason: 'Could not check packaging prerequisites. Try again later.' }; }
  if (!validSetupStatus(status)) return { state: 'unavailable', reason: 'Packager returned an invalid prerequisite status.' };
  const { state, reason, termsUrl, steps } = status;
  return { state, ...(reason !== undefined ? { reason } : {}), ...(termsUrl !== undefined ? { termsUrl } : {}),
    ...(steps ? { steps: steps.map(({ id, label, state: stepState, detail, installable, termsUrl: stepTerms }) => ({ id, label, state: stepState,
      ...(detail !== undefined ? { detail } : {}), ...(installable ? { installable } : {}), ...(stepTerms ? { termsUrl: stepTerms } : {}) })) } : {}) };
}

export function selectedPackager(manifest: Manifest, registry: PackagerDiscovery, identityOf: Identity) {
  const packaging = packagingOf(manifest, registry, identityOf);
  if (!packaging.available) throw new HttpError(409, `packaging unavailable: ${packaging.reason}`);
  return packagerFor(registry, packaging.platform)!.packager;
}

export type { IdentityField };
