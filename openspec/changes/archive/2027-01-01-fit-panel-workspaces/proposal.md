# Fit panel workspaces at narrow widths

## Why

Apps and Debug Tests already stack below 758 px, but Settings and Plugins still cause horizontal scrolling. An enlarged Apps sidebar can push its details off-screen even when the window is wide enough for the compact sidebar. Hands and Debug already use the narrow header layout but have no browser regression test for it.

## What changes

- Use the existing stackable workspace on Settings and Plugins, keeping the side-by-side layout from 758 px up.
- Recalculate the displayed sidebar width when the window changes size. Let a wider window restore the user's choice without another drag.
- Extend the existing narrow-header browser coverage to Hands and Debug at 420 px without changing their headers.

## Capabilities

### Modified Capabilities

- `control-panel`: extend the existing Apps narrow-window requirement to Settings and Plugins and the fitted Apps sidebar.

## Impact

Control panel workspace markup, the shared sidebar splitter and its layout documentation, and the narrow-window browser tests. No storage migration or native runtime change.
