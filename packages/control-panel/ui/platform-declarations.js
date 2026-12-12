// Surface identities are declaration data, not renderer branches. Run-parameter declarations extend this catalog.
export const PLATFORM_SLOT_MAPPING = Object.freeze({
  desktop: Object.freeze({ run: 'host:', build: 'host:', publish: 'host:' }),
  alt: Object.freeze({ run: 'webxr:', build: 'host:station', publish: 'webxr:' }),
  headset: Object.freeze({ run: 'webxr:headset', build: 'webxr:headset', publish: 'webxr:headset' }),
});

/**
 * What a platform supports, declared as data: the settings show a feature's section only where the selected platform
 * declares it. A platform's packager may declare `capabilities` itself; one that declares nothing has those of its build
 * target. The host target runs the app in app-host with the selected modules, so its in-app Debug overlay takes effect
 * there (Desktop, and native platforms such as Station); WebXR (Browser, Headset) has no host debug channel.
 */
export const TARGET_CAPABILITIES = Object.freeze({
  host: Object.freeze({ debugOverlay: true }),
  webxr: Object.freeze({}),
});
/** The capabilities of the manifest's platform: its packager's declaration (served as `platformCapabilities`), else its target's. */
export function platformCapabilities(manifest, plugins = {}) {
  const target = manifest?.target === 'webxr' ? 'webxr' : 'host', name = manifest?.platform ?? '';
  const declared = name ? plugins?.platformCapabilities?.[name] : undefined;
  return declared ?? TARGET_CAPABILITIES[target];
}
