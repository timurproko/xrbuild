import { managedSettingsEndpoint } from '@app/runtime/core';

/** Managed launches use the panel's active run scope; packaged apps carry a local asset base in their document. */
export function voiceAssetHosts(href = typeof location === 'undefined' ? '' : location.href, documentRoot = typeof document === 'undefined' ? null : document) {
  const packageBase = documentRoot?.querySelector<HTMLMetaElement>('meta[name="xr-build-voice-assets"]')?.content;
  let base: URL | null = packageBase ? new URL(packageBase, href) : null;
  if (!base) {
    const endpoint = managedSettingsEndpoint(href, '/api/component-settings');
    if (!endpoint) return null;
    const scope = btoa(endpoint.search.slice(1)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    base = new URL(`/api/voice-files/${scope}/`, endpoint);
  }
  return {
    commands: new URL('commands-model/', base).href,
    runtime: new URL('commands-runtime/', base).href,
    speechRuntime: new URL('speech-runtime/', base).href,
    speechModels: new URL('speech-models/', base).href,
  };
}
