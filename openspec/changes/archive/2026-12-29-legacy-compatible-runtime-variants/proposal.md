## Why

A core that predates conditional runtime settings refuses unrecognized fields inside `settings`, which prevents discovery of the whole plugin. Its delivery graph also distinguishes an absent setting from `false`, so requiring the new setting in the default predicate would leave that core without its default payload.

## What Changes

- Add an optional top-level `conditionalSettings` list for runtime fields that should not exist on older cores, without changing ordinary runtime fields or how settings are edited and saved.
- Add an optional top-level `deliveryVariants` map that replaces an eligible delivery node's payload (and prepared runtime descriptor if applicable) on an exact opt-in match. Keep the existing graph node as the default.
- Verify discovery and exact payload selection with the same generic plugin on the frozen public core and current core. No downstream manifest, compatibility assertion or revision pin changes here.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: older cores may ignore a whole conditional field while current cores render and persist it as a normal runtime setting.
- `build-pipeline`: selected nodes may choose exactly one payload from a compatible default and setting-selected replacements.

## Impact

Plugin manifest parsing, delivery graph preparation and resolution, author documentation, and public compatibility tests. No native ABI or panel layout changes.
