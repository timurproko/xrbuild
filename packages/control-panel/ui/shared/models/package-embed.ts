/** The package settings a platform keeps in its manifest entry (`plugins.<platform>`): Embedded and Fullscreen, stored as text. */
export interface PackagePlatformSettings { embed?: string; fullscreen?: string; [key: string]: unknown }
/** The manifest fields package settings read; each platform's settings sit under its own key. */
export interface PackageManifest { plugins?: Record<string, PackagePlatformSettings | undefined>; publication?: { publisher?: string; slug?: string } }
/** A publication route's last status: its state and the slug it was deployed under, once one is. */
export interface PublicationStatus { state?: string; deployedSlug?: string }
/** The project fields a package's publication readiness reads. */
export interface PackageProject {
  manifest?: PackageManifest | null;
  packaging?: { publishedOnly?: boolean; platform?: string };
  publicationDestinations?: Record<string, { status?: PublicationStatus } | undefined>;
  publicationStandalone?: { status?: PublicationStatus };
  publication?: { status?: PublicationStatus };
}

/** Missing settings preserve the embedded default on every package platform. */
export const packageEmbedded = (manifest: PackageManifest | null | undefined, platform: string | undefined): boolean => manifest?.plugins?.[platform ?? '']?.embed !== 'false';

export const packageNeedsPublication = (project: PackageProject): boolean => !!project.packaging?.publishedOnly || !packageEmbedded(project.manifest, project.packaging?.platform);

/** The last status of the selected destination, including when its first check is pending. */
export function packagePublicationStatus(project: PackageProject): PublicationStatus | null | undefined {
  const publication = project.manifest?.publication;
  if (!publication) return null;
  return project.publicationDestinations?.[publication.publisher ?? '']?.status ?? project.publicationStandalone?.status ?? project.publication?.status;
}

/** Only the selected, currently published route enables an online package. */
export function packagePublicationReady(project: PackageProject): boolean {
  const status = packagePublicationStatus(project);
  return status?.state === 'published' && (status.deployedSlug === undefined || status.deployedSlug === project.manifest?.publication?.slug);
}

/** A Desktop package opens windowed unless Fullscreen is chosen; a platform that fixes fullscreen ignores the choice. */
export const packageFullscreen = (manifest: PackageManifest | null | undefined, platform: string | undefined): boolean => manifest?.plugins?.[platform ?? '']?.fullscreen === 'true';

export function withPackageFullscreen<M extends PackageManifest>(manifest: M, platform: string, fullscreen: boolean): M {
  const settings: PackagePlatformSettings = { ...manifest.plugins?.[platform] };
  if (fullscreen) settings.fullscreen = 'true';
  else delete settings.fullscreen;
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}

export function withPackageEmbed<M extends PackageManifest>(manifest: M, platform: string, embedded: boolean): M {
  const settings: PackagePlatformSettings = { ...manifest.plugins?.[platform] };
  if (embedded) delete settings.embed;
  else settings.embed = 'false';
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}
