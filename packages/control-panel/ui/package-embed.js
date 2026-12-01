/** Missing settings preserve the embedded default on every package platform. */
export const packageEmbedded = (manifest, platform) => manifest?.plugins?.[platform]?.embed !== 'false';

export function withPackageEmbed(manifest, platform, embedded) {
  const settings = { ...manifest.plugins?.[platform] };
  if (embedded) delete settings.embed;
  else settings.embed = 'false';
  return { ...manifest, plugins: { ...manifest.plugins, [platform]: settings } };
}
