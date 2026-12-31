## Context

The desktop host sizes the page once, from the window's client area at start, and the presenter draws the page over
the whole client area. A window resized afterwards stretched the page, so every app's circles became ovals. A mono
view in the runtime covers its window without stretching: a window wider or narrower than the display crops the panel's
top and bottom or its sides. The test app placed its controls at fixed panel coordinates, some outside the panel and
some on top of each other.

## Decisions

- **The page follows the window, not the presenter.** The plugin contract already says a display with `eye_width` 0 gets
  the window's client size. The host's main loop compares the client area with the page eye after each message pump and
  resizes the page as a view switch does (`client->resize`, `presenter.setPageSize`, then `kView` and `core.system`).
  A pure helper, `channel::followWindowEye`, holds the rule so the host tests own it. A display that sizes its own eye,
  `--eye-res`, side by side 3D, an icon render and a minimized window keep the page they have. During a live resize
  drag Windows runs its own loop, so the page changes once the drag ends; until the first frame of the new size the
  presenter shows black, as after a view switch.
- **Letterboxing was rejected.** Keeping the page and adding bars would leave the desktop window different from the
  Browser, which already crops, and wastes the window.
- **The app fits what the window shows.** `Runtime.visibleDisplay()` already computed the shown part of the panel for the
  return control; it becomes public. The test app scales its grid each frame by the smaller of the shown width and
  height over the grid's extents, never above full size, with a 2 cm margin.
- **Grid.** Three columns as wide as their widest control; a row of flat controls (Color, Ribbon, Gift wrap), a row of
  round ones (Size, Glow, Turn) whose titles share one line as UI Kit's rows do, and an action row (Next, or Back and
  Order). Status lines are hidden because the summary already states each value. Controls stay in the spec's order,
  which is the order they are declared to the assistant.
- **Tab name.** `componentLibrary.label` is optional and validated as text; the group label falls back to the library
  app's name, so the app itself stays Voice Assistant.
- **Divider.** The App card draws the section divider only on a library sub-heading after the first, the same rule the
  card applies to its own sections.

## Risks

- A window resize now re-renders the page at the new size, with a few black frames while the first new frame arrives.
- An app that relied on a fixed page size in a resized desktop window now sees resize events, as it does in a browser.
