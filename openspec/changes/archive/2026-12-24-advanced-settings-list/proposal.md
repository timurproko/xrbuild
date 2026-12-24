# Proposal

## Why

A plugin folds a rarely changed runtime setting under its section's collapsed Advanced by setting `advanced: true` on
that setting. A core released before that flag refuses it on a runtime setting, so a plugin that must still load on
such a core cannot fold its settings. That core ignores top-level manifest keys it does not know.

## What Changes

- A plugin manifest may carry a top-level `advancedSettings` list of runtime setting keys. Each listed setting folds
  under the collapsed Advanced at the end of its own section exactly as a runtime setting with `advanced: true` does.
- The per-setting `advanced` flag keeps working; a setting may use either.
- A list that is not a list of distinct keys, or names a key that is not one of the plugin's runtime settings (a panel
  setting included), is refused when the manifest is read, as other invalid manifest fields are.

People notice the fold only on a plugin whose manifest lists settings; no saved value changes.

## Capabilities

### Modified Capabilities

- `control-panel`: a manifest's top-level `advancedSettings` list folds the runtime settings it names under Advanced.

## Impact

`src/plugin-manager.ts`, its tests and the recorded panel build source hash, the browser fold test and
`PLUGIN-MANAGER.md`. A plugin that wants its fields folded through the list changes its own manifest after this merges.
