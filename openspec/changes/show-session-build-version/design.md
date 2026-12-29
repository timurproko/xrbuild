## Context

The host already validates `appVersion` at launch. A managed run receives the version for its selected Build platform; a hosted package carries the version it was built with. The host already gives that same value to the app through host info. Session's shared renderer draws declared `core.session` fields as rows and uses their keys for the preset's item visibility.

## Decisions

- Carry the host's validated launch version as `appVersion` on `core.session`. Use the host session rather than the manifest on disk, the panel version, or a published page tag, which can differ from the package actually running.
- Declare it immediately after `uptime` with the label **Build version**. Add the same field to the shared offline declaration so the item can be configured before a run. Reuse normal Session rows and the existing item visibility setting. If a host provides no version, leave the value unknown rather than guessing.
- Keep the data out of the host status line and do not change launch or package version resolution.

## Risks / Trade-offs

The native host must be rebuilt to report the new field; an older host declaration remains readable. The host-source review pin must track the new producer fingerprint. Verify topic declaration and values at the host layer and the row at the card layer; use matching screenshots to show layout without requiring a display or camera device.
