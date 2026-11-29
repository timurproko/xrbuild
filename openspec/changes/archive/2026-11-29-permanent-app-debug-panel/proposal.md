# Proposal

## Why

The app's Debug card can disappear when debugging is off, and its profile selector is separated from the card in Develop controls. Keep the card available and put profile selection in its header so it is discoverable on every app workflow tab.

## What Changes

- Keep the selected app's Debug card visible while stopped, running, or set to None when Debug is available. Hide the entire block when unavailable or unsupported, instead of showing an unavailable explanation.
- Move the existing per-app preset dropdown into the right side of the Debug header without a visible Profile label or Open Debug link.
- Remove repeated group subtitles such as Performance from widget headers while preserving library grouping.
- Preserve saved choices, default/deleted-preset fallback, launch/package selection and frozen running overlays; connect only to the selected app's own run.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Persistent app-page Debug card and header-based per-app profile selection.

## Impact

Control-panel app markup, browser rendering, styles, focused tests and Debug documentation. No new dependency, native changes or preset storage migration.
