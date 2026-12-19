# Design

## Context

The fullscreen Hands workspace is one grid holding the view, a splitter and the side panel. The first version docked the open panel in a grid column beside the view, which narrowed the view and took the whole right side like the regular sidebar.

## Goals / Non-Goals

Show the open fullscreen panel as a panel over the view, so fullscreen keeps its full-screen look. Not goals: changing the regular Hands layout, remembering the panel's state across entries, or moving the panel.

## Decisions

- In fullscreen the workspace stays a single column and is the positioning context. The open panel is absolutely positioned at the right edge, below the top-right buttons, at its saved width and as tall as its content, with a shadow so it reads as a floating panel.
- The splitter is hidden in fullscreen, so the panel width is not resized there; it keeps the width saved outside fullscreen.
- The panel's maximum height and width stay inside the screen, and a long tab scrolls inside the panel.
- Every entry still starts with the panel hidden, and the button, its label and its icon are unchanged.

## Risks / Trade-offs

- The panel covers part of the view while open. The sidebar button hides it again, and the view is never resized, so the 3D scene does not jump.
- `hands.css` is part of the audited setup resources, so its hash and marker count are re-pinned with the reason.

## Migration Plan

No saved data or settings change. Reverting restores the docked column.
