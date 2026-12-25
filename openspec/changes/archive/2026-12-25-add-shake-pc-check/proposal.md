# Proposal

## Why

Hands drawn with the Smoothing layer or without any layer still look jittery while they move, and nothing measured how much each path to the screen contributes at each hand speed. The PC checks have no run that compares the paths in one log, so the Sync render default and Smoothing's default Prediction cannot be chosen from the PC's own readings.

## What Changes

- A `shake` PC check runs the app five times for 60 s each with the hand timeline while a hand moves, changing no saved setting: no correction layer with Sync render with tracking off, no layer with Sync on at Render 45, Tracking 60 and Rate step 10, and Smoothing alone at Prediction 0%, 50% and 100% with Sync off.
- One log table gives each variant's the hand tracker's wrist jitter by speed bin, drawn wrist jitter moving and still, wrist steps, lag, pose age at the sample and at the display target, refreshes that repeated a picture, page and tracking fps, tracker pass times and hands lost.
- Every hand timeline summary gets a wrist jitter by speed line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: the shake check, the wrist jitter by speed line and the check count the menu names.

## Impact

`tools/pc-checks` and its guide. The panel, host and runtime are unchanged: the check uses the launch option for Sync render and the settings the panel keeps per run for the layers.
