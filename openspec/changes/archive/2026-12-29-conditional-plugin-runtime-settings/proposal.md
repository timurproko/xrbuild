## Why

A plugin can have an option that applies only to one mode. The normal runtime settings form cannot describe when that option should appear, so it remains visible even when it does not apply.

## What Changes

- Allow a runtime setting to declare an exact-value condition on another runtime setting in the same manifest.
- Show or hide the dependent field in the ordinary plugin settings form without resetting its value.
- Leave the existing configuration-field shorthand and runtime settings used by launches and builds unchanged.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: Plugin runtime setting visibility can depend on the effective value of another setting.

## Impact

Plugin manifest validation, shared Plugins and Settings forms, workspace preference saves, plugin author documentation, and public fixture tests. No plugin-specific code or native changes.
