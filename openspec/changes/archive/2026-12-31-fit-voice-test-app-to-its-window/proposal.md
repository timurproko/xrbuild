## Why

Voice Assistant's test app opened as a mess: its title was cut off, Glow covered Size, Ribbon was never drawn, debug
status lines filled the screen and, in a resized desktop window, round controls were drawn taller than wide. The
summary said glow 50% while the Glow dial stood at 0. In the App card its settings tab read Voice Assistant and a line
stood above its first section.

## What Changes

- The desktop host resizes the page to the window's client area when the window is resized, for a display that leaves
  the page size to the window, so no app is stretched any more.
- `Runtime.visibleDisplay()` becomes public: the part of the panel a mono view shows in a window of any shape.
- The test app lays out both states as an aligned grid of UI Kit controls that shrinks to the shown part of the panel.
  Controls show no status line, the Glow dial and the Quantity slider start at the values the summary says, and the
  Ribbon choice is drawn.
- A library may name its own settings tab with `componentLibrary.label`; Voice Assistant's reads Voice.
- In a library's settings, lines part one sub-heading from the next; none stands above the first.

## Impact

Affects the native desktop host, the runtime's public API, the Voice Assistant test app and library metadata, and the
App card. Displays that size the page themselves, `--eye-res`, 3D views and icon renders keep a fixed page.
