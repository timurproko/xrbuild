## Why

On a 3D display whose mouse spans the whole panel, such as a woven display, each eye half of the window is stretched across the panel. The debug overlay drew its toolbar in each eye half as ordinary page controls, so the mouse reached those controls at a different place than the one both eyes showed. A click on Preset, Position, Size or Opacity where a person saw it did nothing, and the app's cursor, drawn in the scene below the page controls, appeared behind the toolbar.

## What Changes

- On such a display the overlay keeps one working toolbar, stretched to where the mouse reaches the panel, and each eye shows a copy of it that follows its state, including open lists, hover and focus.
- While the mouse is over the toolbar, the runtime draws the app's cursor above it in both eyes, at screen depth; the scene cursor hides there as it does over any page element.
- Ordinary displays, browser runs and side-by-side views whose mouse stays within one eye half keep their toolbars as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: The overlay toolbar takes the mouse where a 3D display whose mouse spans the panel shows it, and the cursor is drawn above the toolbar.

## Impact

The runtime's debug overlay and its cursor drawing change; the Debug page and the panel's overlay settings do not. Widgets keep passing pointer input through, so the cursor over a widget is still the app's scene cursor, drawn behind the widget.
