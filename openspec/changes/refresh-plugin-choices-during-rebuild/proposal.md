## Why

While plugins rebuild, a plugin list read meanwhile can lack the plugin being rebuilt, so Output flashed its saved display provider as not available until the rebuild ended. A choice missing only because a rebuild runs should wait, disabled and reading Refreshing, and return by itself.

## What Changes

- Output keeps a saved display provider missing while a Rebuild or Update runs, or until the plugins are read again after one, disabled and reading Refreshing; it reads not available only once the rebuild has ended and the provider is still missing.
- Input keeps a saved Hands that the plugin facts read meanwhile would hide, disabled and reading Refreshing.
- The Hands page's Skeleton provider keeps a chosen provider that is missing or unavailable meanwhile, disabled and reading Refreshing.
- Nothing is chosen or saved in place of the waiting choice.

## Capabilities

### Modified Capabilities

- `control-panel`: Output and Input wait for a rebuild before calling a saved plugin choice unavailable.
- `hands-module`: Skeleton provider waits for a rebuild before calling its chosen provider unavailable.

## Impact

The Apps page's Output and Input dropdowns, the Run dialog and Start's blocker, and the Hands page's Skeleton provider. The shared dropdown's existing Refreshing state draws the wait; no server change. The repair scope is approved by the task request.
