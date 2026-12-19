# Proposal

## Why

In fullscreen the Hands page shows only the 3D view. Changing a setting, such as the object the hand holds or a layer, means leaving fullscreen, changing it in the side panel and entering fullscreen again.

## What Changes

- Fullscreen holds the whole Hands workspace (view, splitter and side panel) instead of the view alone. The view still fills the screen edge to edge, and the side panel starts hidden on every entry.
- A sidebar button at the top right of the fullscreen view, after the exit-fullscreen button, shows or hides the side panel. It uses the standard sidebar icon, a rounded rectangle with a pane on its right, filled while the panel is open.
- The open panel docks at the right of the screen and the view narrows beside it; its menus and lists open inside fullscreen. Leaving fullscreen restores the page as it was.
- The design system gains `sidebar` and `sidebar-open` icons.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: the side panel can be opened in fullscreen.

## Impact

The control panel's Hands page, its stylesheet and the design-system icon table, which the packaged setup bundles: the audited setup resources are re-pinned with the reason. The 3D view on another display and its window are unchanged.
