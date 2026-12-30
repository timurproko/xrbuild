## Why

The Debug workspace dropdown wrapped its options in a narrow window, and the Tests workspace had grown hard to read:
loose group lists, a Platform choice that could contradict the selected test, a History list that marked every run
Done, and controls that looked different from the same controls in Apps.

## What Changes

- Shared dropdowns keep each option on one line; the open list grows to its longest label and stays in the window.
  Options can show a small icon before the label.
- Debug names its modes Overlay and Tests, lists Overlay first and opens on Overlay when nothing was chosen.
- Tests groups fold from their headers; Platform follows the selected test; the result tabs are Tests and Results.
- The catalog header reads Cases and is drawn as the Apps sidebar header; the first card is titled Run; the Overlay
  and Tests dropdown is the compact select the Screenshots filter uses.
- Prerequisites use the shared card header, plain wording and the shared warning notice.
- Results rows use the Jobs item with the run's real outcome, open into a step summary, the report and its files,
  and can be deleted with confirmation.
- The Tests header uses the Apps run control wording and the Apps headset status, reads Ready between runs and has
  no Pause during a test. The running test's dialog no longer dims the page and can be moved by its header.
- The headset Pointer tab groups its settings as Controller, Ray pointer and Dot, with Hand ray and Dot as switches in
  their headings, and its preview draws the hand at the controller's scale.

## Capabilities

### New Capabilities

### Modified Capabilities

- `debug-module`: Tests workspace modes, folding, platform, prerequisites, Results rows and deletion.
- `control-panel`: shared dropdown, sidebar list, segmented choice and tab strip options.
- `headset-pointer`: Pointer tab groups and the preview's hand scale.
- `platform-targets`: where the Hand ray switch sits.

## Impact

Control panel UI (design system components, Debug Tests workspace, headset Pointer tab), one Debug tests server route
for deleting a saved run, docs for Debug, PC checks and the headset pointer settings. Stored settings are unchanged.
