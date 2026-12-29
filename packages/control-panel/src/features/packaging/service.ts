import { withoutObsoleteEmbed } from '../../package-embed.ts';
import type { Manifest } from '../../projects.ts';
import { buildTargetOf, selectionOf } from '../../projects.ts';
import { packagerFor, publishedOnly, targetOf, validSetupStatus, type BuildTarget, type IdentityField, type PackagerDiscovery, type PackagerSetupStatus } from '../../packagers.ts';
import type { Packaging } from './contracts.ts';
import { HttpError } from '../../http.ts';

const TARGET_LABEL: Record<BuildTarget, string> = { host: 'Desktop', webxr: 'WebXR' };

type Identity = (manifest: Manifest, platform: string, fields: readonly IdentityField[], publishedOnlyPackager?: boolean) => Record<string, string>;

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
