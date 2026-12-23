## Why

Changing the Debug overlay's options on the Debug page's Overlay tab did nothing for an app that was already running: Position, Bar position, Size, Opacity and the Shortcut reached it only on its next start. The Runtime card's Debug tab also had no way to change them while watching the app, as its Hands tab does.

## What Changes

- A running managed app reads the shared Overlay options with its live Debug state and redraws a shown overlay in place when they change. A panel change replaces the in-app toolbar's choice for the options it changed; the others keep the toolbar's choice.
- A new Shortcut reaches a running app at once: the overlay script uses it, and the panel sends it to the running host over the launch pipe, which the host takes only when its status line says it knows the shortcut command. An older host keeps its shortcut until its next start.
- The Runtime card's Debug tab gets a gear, in the same place and style as the Hands tab's, that opens an Overlay settings dialog built like the Hands dialog. It holds only the Overlay settings (Position, Bar position, Size, Opacity, Shortcut), never the Widgets.
- Packages keep the options they were built with.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: shared overlay options and the shortcut apply to running apps at once; the Runtime card's Debug tab opens the Overlay settings in a dialog.

## Impact

Panel, runtime overlay and native host. The host gains one launch-pipe command and one status field; the prerequisite producer's reviewed digest moves with the host sources.
