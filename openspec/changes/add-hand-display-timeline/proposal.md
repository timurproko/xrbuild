## Why

A healthy page frame rate can hide slow hand production or repeated display images. A single timing trace should show where observations stopped advancing, without exposing camera or pose content or perturbing ordinary runs.

## What Changes

- Mark draw-to-paint attribution unavailable on the pinned browser, which does not supply an exact join. Preserve separate native paint, shared-texture copy and Present timing, with DXGI timing when it can be matched.
- Extend the passive before-drop publication seam with timing-only IDs: camera arrivals, frame-set membership and inference for supporting providers, raw and channel publications, page admission and the input observations actually used by the sampled pose.
- Offer an explicit one-run opt-in for managed Windows native apps in the panel, a bounded local export with loss counts, and a summary of stage rates and p50/p95 ages and gaps. Leave default launches, packages, browser/headset, normal Debug presets and the background Debug session unchanged.
- Exercise the complete contract with public fixtures and compare the same hosted workload with collection disabled and enabled. A private tracker can adopt the public timing interface separately; this change does not edit or depend on a private app or provider.

## Capabilities

### New Capabilities

- `hand-display-timeline`: A bounded, opt-in, metadata-only diagnostic linking hand production and the hosted Windows display path.

## Impact

Native host and optional provider ABI, the hosted page runtime, compositor/presenter diagnostics, managed launch and Debug export controls, focused tests and Debug documentation. Older providers and unsupported paths continue running; unavailable stages are explicit rather than inferred.
