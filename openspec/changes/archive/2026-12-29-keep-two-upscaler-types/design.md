## Context

The shared Render model appends Default when an explicit value can be cleared. Type already shows FSR1 as a real option. The runtime captures its filter when it constructs the reduced scene pass.

## Decisions

- Use the existing Select and omit Default for Type, as the model already does for Eye width. Keep the two existing choices and availability rules.
- Normalize the old spelling to FSR1 without allowing arbitrary unknown values or adding the old spelling to the list of supported filters. Leave absent fields sparse so an app with an explicit Type can still supply it.
- Rebuild the scene pass through its existing invalidation path when only Type changes. Retain the current Upscale resolution and the existing post-processing order.

## Verification

Compare the opened menu with each Type selected. Read legacy and absent settings through the supported settings paths. Compare frozen rendered frames after each live switch with the corresponding launch reference.
