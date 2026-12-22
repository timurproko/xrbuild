## Why

Before a run, an app's Hands section showed each in-use chip with the setting's stored value. A backend select stores lower-case identifiers, so the chip read "tensorrt" or "cuda" beside a preset, while the setting's own options spell the names "TensorRT" and "CUDA". Once a run reports its backend, the chip reads the reported spelling, so the same name changed case when the app started.

## What Changes

- Before a run, a chip shows the selected value in its option label's spelling when the label, less a trailing note in parentheses, differs from the value only in case.
- A value whose label words it otherwise, and every reported value, shows as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: The Hands section's in-use chip spells a selected value as its option label does when they differ only in case.

## Impact

People see "TensorRT" or "CUDA" on the Hands section's chip before a run, as they do while it runs. Saved settings, run configuration and plugin manifests are unchanged.
