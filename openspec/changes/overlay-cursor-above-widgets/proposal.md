## Why

The debug overlay's widgets are read-only and pass pointer input through to the app, so the mouse stays over the app's canvas while it is over a widget. The app's cursor is drawn in the scene, below the overlay, so it disappeared behind every widget card: on a woven 3D display, in a side-by-side 3D view and in 2D with a drawn cursor style. Only the overlay toolbar drew the cursor above itself.

## What Changes

- While the overlay is shown and the app's scene cursor would show where a widget card, the toolbar or its open list covers it, the runtime hides the scene cursor and draws the same cursor above the overlay, at the mouse's place in each eye and at screen depth like the overlay.
- That cursor follows the scene cursor: it hides when the scene cursor does (for example after the mouse rests), and the scene draws the cursor again once it leaves the overlay.
- Widgets keep passing pointer input through: a click over a card still reaches the app.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: The cursor is drawn above the overlay's widgets in 2D and 3D.

## Impact

The runtime's debug overlay, its cursor drawing and the runtime's frame update change. The overlay's toolbar mechanics, the Debug page and the panel's overlay settings do not change, and a system cursor style still shows the operating system's pointer.
