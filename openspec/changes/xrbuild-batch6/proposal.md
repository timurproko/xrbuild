## Why

When the Active project list is taller than the Apps sidebar, people have to scroll to the end to reach + New project. A dropped connection during a panel restart can also put a misleading error over the restart notice.

## What Changes

- Pin the existing + New project action below the scrolling list without changing its appearance, spacing or behavior.
- Show a subtle separation where the list continues beyond its visible area. Keep the final row fully reachable and keep the footer after the list in keyboard order.
- Preserve the existing visibility rules: Archive currently has no add action, and search does not gain one.
- Keep expected restart progress visible without generic errors from interrupted requests, and explain unexpected connectivity loss with a reconnecting notice.

## Capabilities

### Modified Capabilities

- `control-panel`: Keep the existing Apps sidebar add action visible while the project list scrolls, and handle request loss appropriately during restarts and unexpected outages.

## Impact

Apps inventory rendering and sidebar layout, shared panel connectivity feedback, and targeted browser regression coverage. No project data or server API changes.
