## Why

A hand tracker reported joint scores up to 1.04 on a recorded rig session, above the 0 to 1 the plugin ABI asks for. The provider worker refused every hand with a score above 1, so the Hands page cleared that hand for the frame and app raw recordings logged a gap, 7 times in 79 seconds of that session.

## What Changes

- The provider worker and raw hand publications admit a joint score up to 1.25 unchanged, through one ceiling in the host channel header. A score below 0 or above 1.25 still refuses that hand.
- The Hands page frame check, the recorded-input hands codec and the Input recorder's sample check accept the same ceiling, so nothing the worker sends or records is refused later.
- The provider-session guide states the ceiling and that scores pass as published.
- The reviewed prerequisite producer pin moves for the changed native sources.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-provider-session`: a provider confidence a little above 1 is admitted unchanged; one above 1.25 stays malformed.

## Impact

Native provider-session admission, raw hand publications, the control panel's Hands stream check, the runtime's recorded-input hands codec, the embedded Input recorder format, the provider-session guide and the reviewed prerequisite producer pin. The plugin ABI header, HANDS v2 wire layout and recording formats are unchanged.
