# Design

## Context

The Runtime card draws the sections the settings registry lists and carries the Run presets menu. The App card draws the app's own settings sections and each library's settings; each keeps its own storage and none is a Run value. AI settings are stored in the app's `run-ai.json` companion file, which no Run preset reads or writes.

## Decisions

- Draw the AI tab as an App card section (key `ai`, title AI), built by the App card like its own and library sections, instead of registering it as a Runtime section. It uses the App card's existing folding tabs, saved tab and order.
- Keep the AI tab's module store: the App card is made again on each Apps page redraw too, so the tab still draws its last answer at once.
- Show the AI section when the page has the app's run view, as before, so it appears with the other app settings.
- Leave Reset Run settings for a replaced app as it is: it still clears the AI companion file with the app's other local files.

## Risks / Trade-offs

A person who had AI as their saved Runtime tab sees the first Runtime tab instead, as for any tab that no longer applies.
