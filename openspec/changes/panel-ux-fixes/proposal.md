## Why

Small fixes to the control panel's interface, delivered together. In the status bar's More menu, Rebuild showed the
hover text "Rebuild everything from zero" and Restart showed "Restart the panel"; both only repeat the row's label and
are not wanted.

## What Changes

- Rebuild and Restart in More show no hover text while they are available and nothing needs them. A reason still shows:
  why a row is unavailable, or why a restart is needed.

## Capabilities

### Modified Capabilities

- `control-panel`: hover text in the status bar's More menu.

## Impact

The status bar's More menu and its browser test. Rebuild and Restart still do the same thing.
