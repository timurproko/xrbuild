# Proposal

## Why

The Perspective switch crowds Fullscreen and leaves people guessing what Off means. Settings already has a preset reset that restores the app's rendering along with the other Run defaults.

## What Changes

- Give Camera Projection its own General grid cell under Input on Desktop and Browser. Show just the current mode after the switch: Perspective when on, Orthographic when off.
- Keep the existing saved choice, tooltip, accessibility and temporary live edits.
- Remove Reset rendering from Render. While stopped, use **Run presets → Reset to defaults** to clear the current app and platform's portable Run choices, including Quality and all individual rendering overrides. Named presets stay intact. Removing the last Desktop Debug layout also turns off the app-local Overlay until explicitly enabled again.
- This removes the shortcut to clear all rendering choices alone, including during a run. Individual **Clear override** actions remain. Stop still discards temporary changes and restores saved choices.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Replace the plain Perspective switch presentation and the separate rendering reset requirement.
- `platform-targets`: Align the built-in General switches to their grid columns while keeping other declarations left-packed.

## Impact

Control panel General and Render views, their declaration and browser tests, user documentation and any affected packaged setup resource pins. No change to storage, preset scope, runtime behavior, public APIs or dependencies.
