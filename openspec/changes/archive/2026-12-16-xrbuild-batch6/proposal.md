## Why

When the Active project list is taller than the Apps sidebar, people have to scroll to the end to reach + New project. A dropped connection during a panel restart can put a misleading error over the restart notice. Browser Dev can reject a valid Unicode settings payload encoded twice in its wrapper request, and the Apps Hands chip can say Ready even while the tracker is still reporting frames.

## What Changes

- Pin the existing + New project action below the scrolling list without changing its appearance, spacing or behavior.
- Show a subtle separation where the list continues beyond its visible area. Keep the final row fully reachable and keep the footer after the list in keyboard order.
- Preserve the existing visibility rules: Archive currently has no add action, and search does not gain one.
- Keep expected restart progress visible without generic errors from interrupted requests, and explain unexpected connectivity loss with a reconnecting notice.
- Keep the Browser Dev wrapper's HTTP request short without changing its local target validation or the settings that reach the app.
- Drive the Apps Hands preset chip from the matching run's tracker status and frame rate, including while a stop is pending.

## Capabilities

### Modified Capabilities

- `control-panel`: Keep the Apps add action visible, distinguish restart from outages, open Browser Dev with accepted Unicode settings, and reflect live Hands tracking.

## Impact

Apps sidebar layout, shared panel connectivity feedback, and the Browser Dev preview wrapper, with targeted browser coverage. No project data or server API changes.
