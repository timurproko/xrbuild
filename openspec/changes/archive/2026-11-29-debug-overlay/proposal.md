# Proposal

## Why

The Debug page shows diagnostics on the panel's screen, but a problem is usually noticed while looking at the app itself, often on a 3D display or a station with no panel in view. A shortcut that shows the app's debug preset over the running app makes the same cards available where the problem is seen, including in packaged builds.

This change builds on `2026-11-28-debug-module` and is implemented after it.

## What Changes

- The host handles a configurable debug shortcut (default Ctrl+D) in every app, whether or not the app lists Keyboard as an input, and toggles the overlay without passing the keys to the page.
- The SDK shows the app's debug preset as a read-only docked sheet over the app, in the same card order as the board. On a 3D display the sheet is drawn once per eye at screen depth.
- Each preset stores overlay position (top, bottom, left, right, fill), background opacity and size, edited in an Overlay tab on the Debug page.
- Settings gains a Debug section with the shortcut, captured by pressing the keys.
- A package carries the debug preset the app has when it is built, plus the card library. An app set to None gets no debug files, no shortcut and no overlay, in runs and in packages.
- The overlay always starts hidden.

Not in this change: interactive cards in the overlay, an in-app editor, overlay in browser-only runs without the host.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: adds the shortcut, the in-app overlay, per-preset overlay options and packaging of the app's preset.

## Impact

- `native/host`: shortcut handling beside the existing Escape exception, debug configuration in the host config and `xrb-app.json`.
- `packages/sdk`: lazy-loaded overlay that mounts the card library, per-eye placement.
- `packages/control-panel` and `embedded/plugins/debug`: Overlay tab, shortcut setting type, debug configuration passed to runs and packagers.
- `packages/desktop-package` and packager snapshots: card library files and frozen preset.
