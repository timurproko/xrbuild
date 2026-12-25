# Proposal

## Why

Several Design library block pages had drifted from the app. The Controller map page drew both controllers under LEFT and RIGHT CONTROLLER headers while the app shows one controller per Left and Right tab, and the Publisher page drew Azure as a destination row with a switch the plugin does not have. Pages that copy markup drift again with every app change, and nothing caught it.

## What Changes

- The Controller map, Plugin card, Publisher, Context menu, Workflow card and Hands panel pages draw the app's own views through the calls the app makes, with sample data.
- The Controller map page shows the Display card's Controllers section with its Left and Right tabs; the app and the page fill the tab through one shared call, `mountControllerIsland`.
- Library fixtures keep browser storage in their own document, so a frame neither reads nor changes the panel's saved tabs and folds.
- A browser test compares the anatomy of each block page with the app view it stands for and fails with the element kinds only one side draws.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Design library block pages draw the app's own views, keep storage to themselves and are checked against the app.

## Impact

Design library pages and fixtures under `ui/gallery/`, one shared controller island call used by the Run settings, the browser tests that load those fixtures, and the UI documentation. The panel's own views do not change.
