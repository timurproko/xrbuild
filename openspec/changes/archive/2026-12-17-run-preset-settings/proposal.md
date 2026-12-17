# Proposal

## Why

Run presets should describe the settings shown on screen, not an effective-value summary split between a dropdown, chips and a dialog. Put the same editable settings and one preset menu within reach on Run, Publish and Build, using the current-platform store and runtime contract from the preceding changes.

## What Changes

- Leave only Platform and Dev server on the Run workflow card; move applicable runtime fields into General below it. Remove the lower Run section, its preset dropdown, chips and separate Run adjustment dialog.
- Show the lower Settings card across Run, Publish and Build. Default to General, Mouse, Hands, Debug and Render, with App pinned after a divider. Hide inapplicable tabs and fields. Keep app-defined settings, app-owned controller actions and exposed component controls (including UI Kit) inside App; no separate library tabs.
- Put one current-platform Run preset menu in the Settings header. Show a normalized match or Custom, apply without changing the platform or delivery choices, and support explicit save and reset. Show retained unavailable choices by name and block Run until they are replaced.
- Retain the Hands preset dropdown. Add Debug layout multi-selection and show the overlay switch Off and disabled for an empty selection. Preserve temporary live edits separately from saved working values.
- Keep package identity, version, Embedded and signing on Build, and publication destination, release and deployment settings on Publish.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: General fields, conditional Headset controls and platform-owned presentation across workflow surfaces.
- `control-panel`: Settings navigation, Run preset menu, unavailable choices and saved/live separation in the UI.
- `app-settings`: pinned App section, conditionally populated with its app's controls.
- `app-library-parameters`: exposed library settings inside App, not on separate tabs.
- `ui-kit-themes`: move the existing declared theme control into App without changing its storage or runtime behavior.
- `controller-mappings`: controller-specific controls and schema management within App, separate from Run presets.
- `hands-module`: keep the app's applicable Hands preset selector and existing run lock.
- `debug-module`: select a set of layouts in Settings, prune deleted layouts and disable an empty overlay.

## Impact

Control panel UI, styles, browser adapters and focused tests. Reuse the revisioned Run preset stores and operation admission from PRs 2 and 3. No new runtime or delivery mechanism, no store migration, no native or device tests required for this UI change.
