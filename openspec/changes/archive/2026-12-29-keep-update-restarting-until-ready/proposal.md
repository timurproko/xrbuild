## Why

After Update restarts the panel, Restarting can disappear while the app's Publish tab and plugin-provided platforms are still loading. The status currently follows server availability or the first page render rather than the availability of the tools the page is about to show.

## What Changes

- Keep the existing right-end Restarting status from Update activation through the replacement panel's plugin work and the page's fresh reads and draw. Use the same status in a resumed document and after a document swap.
- Keep the idle-restart policy, failure recovery, ordinary Reloading feedback, and plugin visibility behavior unchanged.

## Capabilities

### Modified Capabilities

- `control-panel`: Update restart status follows the active page's readiness, not just connectivity.

## Impact

The Update activation observer, replacement readiness signal, and existing browser handoff and status bar share the transition. No new control, style, plugin inventory policy, or Update action is introduced.
