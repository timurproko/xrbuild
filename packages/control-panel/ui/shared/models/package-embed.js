/** Missing settings preserve the embedded default on every package platform. */
export const packageEmbedded = (manifest, platform) => manifest?.plugins?.[platform]?.embed !== 'false';

/** Whether a package needs a published destination for its current mode. */
export const packageNeedsPublication = (project) => !!project.packaging?.publishedOnly || !packageEmbedded(project.manifest, project.packaging?.platform);

/** The last status of the selected destination, including when its first check is pending. */
export function packagePublicationStatus(project) {
  const publication = project.manifest?.publication;
  if (!publication) return null;
  return project.publicationDestinations?.[publication.publisher]?.status ?? project.publicationStandalone?.status ?? project.publication?.status;
}

/** Only the selected, currently published route enables an online package. */
export function packagePublicationReady(project) {
  const status = packagePublicationStatus(project);
  return status?.state === 'published' && (status.deployedSlug === undefined || status.deployedSlug === project.manifest?.publication?.slug);
}

/** A Desktop package opens windowed unless Fullscreen is chosen; a platform that fixes fullscreen ignores the choice. */
export const packageFullscreen = (manifest, platform) => manifest?.plugins?.[platform]?.fullscreen === 'true';

export function withPackageFullscreen(manifest, platform, fullscreen) {
  const settings = { ...manifest.plugins?.[platform] };
  if (fullscreen) settings.fullscreen = 'true';
  else delete settings.fullscreen;
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}

export function withPackageEmbed(manifest, platform, embedded) {
  const settings = { ...manifest.plugins?.[platform] };
  if (embedded) delete settings.embed;
  else settings.embed = 'false';
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}
