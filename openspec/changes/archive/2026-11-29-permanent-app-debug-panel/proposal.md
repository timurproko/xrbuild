# Proposal

## Why

The app's Debug card can disappear when debugging is off, and its profile selector is separated from the card in Develop controls. Keep the card available and put profile selection in its header so it is discoverable on every app workflow tab.

## What Changes

- Keep the selected app's Debug card visible while stopped, running, or set to None when Debug is available. Hide the entire block when unavailable or unsupported, instead of showing an unavailable explanation.
- Move the existing per-app preset dropdown into the right side of the Debug header without a tooltip, visible Profile label or Open Debug link.
- Remove repeated group subtitles and no-app-running notes from widgets while preserving library grouping and actionable diagnostics.
- Share the Debug page's responsive widget grid and preset ordering with the app's Debug card, adapting columns to available width.
- Preserve saved choices, default/deleted-preset fallback, launch/package selection and frozen running overlays; connect only to the selected app's own run.
- Combine Debug's Presets, Library and Overlay into one right sidebar with shared tabs and hide the idle page status.
- Load the self-contained Debug module from checked source without requiring installed application-component rebuilds, while retaining installed-runtime checks for other modules.

- Give Debug a framed widget area, quiet library checkboxes, a centered dedicated background-session Play/Stop control and a resizable right sidebar matching Hands.
- Match app/editor preset lists and add an app Debug enable switch that disables profile selection and shows only Debug is off. while retaining the previous profile.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Persistent app-page Debug card and header-based per-app profile selection.

## Impact

Control-panel app markup, browser rendering, styles, focused tests and Debug documentation. No new dependency, native changes or preset storage migration.
