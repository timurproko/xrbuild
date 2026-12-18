# Proposal

## Why

Opening App in compact Settings hides the platform controls. People should be able to see both, particularly when changing Headset inputs affects which controller mappings are available.

## What Changes

- Show App as a separate card immediately below Settings on Run, Publish and Build, in both compact and expanded views.
- Remove the pinned App tab and its divider. Keyboard navigation ends at the last visible platform tab. A remembered App selection falls back to the first visible tab.
- Keep app fields, library groups and controller mappings together, with the existing empty state, edit rules and storage.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Settings tab membership, order, keyboard navigation and selection fallback.
- `app-settings`: App card placement and field ownership.
- `app-library-parameters`: Library controls are available without opening a tab.
- `controller-mappings`: Controller schemas and drawings remain accessible independently of Settings selection.
- `platform-targets`: Input changes update App content without selecting App.

## Impact

Apps UI, its browser tests and panel documentation. No server API, project manifest, Run preset, runtime or dependency changes.
