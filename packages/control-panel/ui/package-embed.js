/** Missing settings preserve the embedded default on every package platform. */
export const packageEmbedded = (manifest, platform) => manifest?.plugins?.[platform]?.embed !== 'false';

/** Only the selected, currently published route enables an online package. */
export function packagePublicationReady(project) {
  const publication = project.manifest?.publication;
  if (!publication) return false;
  const info = project.publicationDestinations?.[publication.publisher];
  const status = info?.status ?? project.publicationStandalone?.status ?? project.publication?.status;
  return status?.state === 'published' && (status.deployedSlug === undefined || status.deployedSlug === publication.slug);
}

export function withPackageEmbed(manifest, platform, embedded) {
  const settings = { ...manifest.plugins?.[platform] };
  if (embedded) delete settings.embed;
  else settings.embed = 'false';
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}
