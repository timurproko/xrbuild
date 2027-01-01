## Why

Headset Debug Tests can inherit a low Render scale or disabled Anti-aliasing from the selected app, making the picture harder to judge. Use the same sharp starting picture for every headset test except comparisons that are meant to vary those settings.

## What Changes

- Default headset Debug Tests to Render scale 200% and Anti-aliasing On through shared preparation of the disposable app, including embedded package builds.
- Let Render comparisons set their own values instead. Leave the Headset Render variants steps, Foveation readbacks and GPU traces unchanged.
- Keep the selected app's saved Render settings untouched, including after a failure or Stop, and document the rule for new tests.

## Capabilities

### Modified Capabilities

- `pc-checks`: Shared, temporary picture-quality defaults for headset Debug Tests.

## Impact

- The picture in a headset test can be sharper at the cost of more GPU work. Headset VR and MR frame-time comparisons will measure this workload; previously recorded timings may not be comparable.
- No changes to the panel controls, normal app launches, Browser or Desktop settings, or headset test timing thresholds.
