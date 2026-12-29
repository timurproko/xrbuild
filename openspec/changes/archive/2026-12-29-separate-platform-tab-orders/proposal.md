# Proposal

## Why

Dragging a platform tab on Run currently changes the order on Build as well. People need to arrange the two workflows independently, for example Desktop first on Run and Station first on Build.

## What changes

- Save platform tab order independently for Run and Build in the workspace.
- Keep existing visible orders when upgrading. A drag updates only its own surface; past ordering shown on the other surface remains intact.
- Keep the tab layout, drag behavior, selected platforms, and Publish unchanged.

## Capabilities

### Modified capabilities

- `platform-targets`: Run and Build own their platform tab orders instead of sharing a list of positions.

## Impact

Control panel platform row, workspace layout persistence, platform order model and browser regression coverage. No launch, packaging, signing or plugin contract changes.
