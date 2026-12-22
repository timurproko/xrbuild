## Why

While a package builds, its dialog was titled Building package (4/4), while the other progress dialogs use one word before their step count, such as Starting (3/4) and Updating (2/6).

## What Changes

- Title a running package build Building, followed by its step of four, such as Building (4/4).
- Keep the step count, the subtitle naming the current activity, and the titles of a finished, failed or queued build unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: A running package build's dialog title reads Building with its step of four.

## Impact

Only the running title of the package build dialog changes. Source export, package setup and publication keep their own titles.
