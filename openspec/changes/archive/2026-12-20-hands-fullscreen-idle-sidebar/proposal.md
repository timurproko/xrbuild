# Proposal

## Why

In Hands fullscreen the toolbar, run control and Display card fade away when the mouse rests, so the view is clear. The side panel, once opened, stayed on screen over the view. It should fade and come back with the other controls.

## What Changes

- In fullscreen, the open side panel fades out with the other view controls after the same idle time and with the same fade, and returns on mouse or key input.
- It stays while the pointer rests on it, while one of its text fields has focus, or while a menu or picker is open.
- Mouse and key input over the side panel and its menus counts as activity.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: the fullscreen side panel fades when idle.

## Impact

Only the Hands page in fullscreen. Outside fullscreen nothing changes, and the panel's own open or hidden choice is kept while it fades.
