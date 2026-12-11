# Proposal

## Why

Controller settings duplicate preset selection and management inside the content instead of following the panel's shared header-icon pattern. Use one compact entry point so the controller drawings remain the focus.

## What Changes

- Move the controller presets icon to the Settings card header, immediately before its collapse chevron.
- Select controller schemas only from that icon's shared preset menu; remove the separate Schema dropdown.
- Keep Duplicate in each preset's context menu, like Hands, and remove the content Duplicate button and built-in read-only instructional text.
- Preserve mapping persistence, built-in protection, user-schema management, fallback diagnostics and running-session locks.
- Populate the shared controller presets menu from the section's cache before the first click, refreshing silently without a loading-menu state.
- Make Left controller and Right controller ordinary top-level Settings sections: stacked when expanded, separate header tabs when compact, with no extra dark heading bands.
- Read/cache controller schemas, renderer and preset component alongside project data before the first Settings render, eliminating the normal interim controller-loading section.
- Group each controller's callouts by input colour: thumbstick axes/press, face buttons, Menu/System, Trigger, Grip, retaining their correct drawing anchors.
- Keep the approved fixes in this cumulative panel stream; later requested fixes extend this same change through explicit scope updates.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `controller-mappings`: Controller schema selection and management use the Settings header preset menu without duplicate content controls.

## Impact

- `packages/control-panel/ui/app.js`: Settings header placement and existing app-choice save wiring.
- `packages/control-panel/ui/controller-mapping.js`: Preset mount ownership and simplified controller content.
- Existing shared `preset-menu.js` is reused rather than introducing another dropdown or management pattern; related styling is adjusted only if needed.
- Controller browser regressions and `docs/controller-mappings.md` are updated with the implementation.
- No API, manifest, build stamping or runtime mapping changes; no new dependencies; no recorder-worker file edits or device acquisition.
