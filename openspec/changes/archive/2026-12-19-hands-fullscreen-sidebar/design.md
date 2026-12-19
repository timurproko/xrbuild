# Design

## Context

Fullscreen used to target `#hands-viewport`, so only the view and its overlays were in the top layer; the side panel stayed in the page behind it. The design system attaches dropdown lists and popovers inside the fullscreen element when it contains their owner, so panel controls only work in fullscreen if the panel is inside that element.

## Goals / Non-Goals

Open and use the side panel without leaving fullscreen, with the panel hidden until asked for. Not a goal: an overlay drawer, remembering the panel's state across entries, or a keyboard shortcut.

## Decisions

- Fullscreen targets `#hands-workspace`, the grid that already holds the view, splitter and panel. Its fullscreen layout is one column, so the view fills the screen as before; `data-sidebar-open` on the workspace adds the splitter and panel columns. The rules name the id so they outrank the stacked layout for narrow windows.
- The panel column holds the saved panel width plus the screen-edge margin, so the splitter keeps measuring and saving the same width as outside fullscreen.
- The panel docks beside the view instead of covering it, so the hand stays fully visible while settings change.
- Every entry starts with the panel hidden, as asked; leaving fullscreen clears the attribute, so the normal page is untouched.
- The button sits after the exit-fullscreen button at the far right, is hidden outside fullscreen, carries `aria-controls`, `aria-expanded` and a Show or Hide sidebar label, and has no tooltip, like its neighbours.

## Risks / Trade-offs

- The fullscreen element changed → the run control, stats and idle fade still live in the viewport and keep working; the test of fullscreen names the new element.
- `hands.css` and the icon table are part of the audited setup resources → their hashes and marker counts are re-pinned with the reason.

## Migration Plan

No saved data or settings change. Reverting restores fullscreen of the view alone.
