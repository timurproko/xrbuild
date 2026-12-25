# Design

## Context

`renderDetail` draws the Settings card through `showSettingsCard`, which bumps the card's epoch on every call, so the form and every section mount again. The other sections draw from the page model in the same frame and look unchanged. The AI tab read `/api/projects/<id>/ai` in an effect and drew a status line until it answered, about 40 ms on a local panel, on every redraw.

## Decisions

- Keep what the tab knows of each app (last answer, a read problem, saves under way) in a module store read with `useSyncExternalStore`, as Settings > Agents keeps its last state. A store update that leaves the value as it was notifies nobody, so an unchanged answer draws nothing.
- Read again on every mount, sharing one read per app, so a key added in Settings > Agents shows on the next redraw.
- Drop a read that overlapped a save: the save's own answer is newer.
- Leave the card's remount on redraw as it is. It is how the other sections take values from the page's state, and changing it reaches every section.
- Use `busyLabel` (Select's Refreshing state) and `packFields` (compact fields sharing a column) rather than new controls.

## Risks / Trade-offs

On the first open of an app's AI tab in a page, the note line appears once the first answer arrives, so the card grows by one line once.
