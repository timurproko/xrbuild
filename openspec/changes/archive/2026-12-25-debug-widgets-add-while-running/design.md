## Context

The Debug board builds the Widgets list from plugins and the preset's cards only, never from a running app's declarations, so the list looks the same running or stopped. Until now `renderLibrary` also disabled every row and dropped its grip while an app ran. Board cards stayed editable while running (remove, reorder, resize, camera and item choices), and a library save that changes the cards of a preset the run shows already reaches the run through its live overlay revision.

## Decision

The rows no longer depend on whether an app runs: they are always enabled, draggable and drawn with their grip, so an add while running goes through the same `editCards` path as an add while stopped. The stylesheet's disabled-row rules go with it. The run-change redraw of the list stays; it now redraws the same rows.

## Risks

- An added widget reaches the running app only after Save preset into a preset the run shows, as for other board edits; until then it shows only on the board.
- App-declared topics that no preset holds still do not appear in Widgets, so they still cannot be added from the list.
