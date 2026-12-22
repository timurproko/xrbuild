## Why

A new plugin inventory can arrive just after the Settings page has drawn, for example when plugin discovery settles a moment after startup. The page then draws its content again from scratch. A person who had just chosen a Theme, or tabbed into a plugin's field, finds keyboard focus on the page body, and the next Tab starts again from the top of the page.

The app's own Settings and App cards already keep focus through such a redraw. The Settings page did not.

## What Changes

- A redraw of the Settings page puts keyboard focus back on the control that had it, including the Theme button, with a text field's caret or selection.
- The control is looked for again only in the same Settings module's section, because plugins can use the same field names.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: The Settings page keeps keyboard focus through a redraw, as the app's Settings and App cards do.

## Impact

Only the Settings page's redraw changes. What it draws, the values it shows and how they are saved are unchanged. The app's Settings and App cards keep their focus handling, now through the same two helpers.
