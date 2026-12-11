// Surface identities are declaration data, not renderer branches. Run-parameter declarations extend this catalog.
export const PLATFORM_SLOT_MAPPING = Object.freeze({
  desktop: Object.freeze({ run: 'host:', build: 'host:', publish: 'host:' }),
  alt: Object.freeze({ run: 'webxr:', build: 'host:station', publish: 'webxr:' }),
  headset: Object.freeze({ run: 'webxr:headset', build: 'webxr:headset', publish: 'webxr:headset' }),
});
