# Design

## Context

`renderDetail` draws the settings cards through `showSettingsCard`, which bumps the cards' epoch on every call, so the form, every Runtime section and the App card mount again. The other sections draw from the page model in the same frame and look unchanged. The AI tab read `/api/projects/<id>/ai` in an effect and drew a status line until it answered, about 40 ms on a local panel, on every redraw.

The Runtime card draws the sections the settings registry lists and carries the Run presets menu. The App card draws the app's own settings sections and each library's settings; each keeps its own storage and none is a Run value. AI settings are stored in the app's `run-ai.json` companion file, which no Run preset reads or writes.

## Decisions

- Keep what the tab knows of each app (last answer, a read problem, saves under way) in a module store read with `useSyncExternalStore`, as Settings > Agents keeps its last state. A store update that leaves the value as it was notifies nobody, so an unchanged answer draws nothing.
- Read again on every mount, sharing one read per app, so a key added in Settings > Agents shows on the next redraw.
- Drop a read that overlapped a save: the save's own answer is newer.
- Leave the cards' remount on redraw as it is. It is how the other sections take values from the page's state, and changing it reaches every section.
- Use `busyLabel` (Select's Refreshing state) and `packFields` (compact fields sharing a column) rather than new controls.
- Draw the AI tab as an App card section (key `ai`, title AI), built by the App card like its own and library sections, instead of registering it as a Runtime section. It uses the App card's existing folding tabs, saved tab and order.
- Show the AI section for every app, whether or not the page has the app's run view yet. A Headset app has no run view until the plugin list answers, while the App card already draws its library sections: an AI tab that waited for the run view would lose the tab selection to them, and a saved AI tab with it.
- Lay the tab out as the App card's own sections are: a stack holding the field grid, then the note and any problem as `Help` text, so both span the fields' width.
- Leave Reset Run settings for a replaced app as it is: it still clears the AI companion file with the app's other local files.

## Risks / Trade-offs

On the first open of an app's AI tab in a page, the note line appears once the first answer arrives, so the card grows by one line once. A person who had AI as their saved Runtime tab sees the first Runtime tab instead, as for any tab that no longer applies. Every app now has an AI section, so the App card no longer says No app settings for an app in the panel.
