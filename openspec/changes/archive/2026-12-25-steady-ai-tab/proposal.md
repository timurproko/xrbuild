# Proposal

## Why

The Apps page AI tab flickered without pause. Every redraw of the Apps page makes its settings cards again, and the AI tab, which reads its own settings, lost what it had read and showed a "Loading AI settings…" line until a new read answered. Its two number fields also took a full column each, and the note under the fields ran to three sentences and a link.

The AI tab also sat in the Runtime card, beside the shared Run settings that Run presets save and apply. AI settings belong to the app itself: they are kept beside the app on this PC and no Run preset holds them, so placing them among preset values misleads.

## What Changes

- The AI tab keeps the last answer for each app outside the cards, so a redraw draws the same controls and values at once. A read that answers the same changes nothing on the page.
- Before its first answer the tab shows its normal controls disabled, with Provider and Model reading Refreshing, the panel's existing loading pattern for dropdowns, instead of a placeholder line.
- Tokens per call and Calls per minute share one column as compact number fields, as Render's fps fields do.
- The note under the fields is one sentence with no link, and the Agents plugin's not-ready reason is that sentence.
- The AI tab moves from the Runtime card to the App card, after the app's own sections and library settings, with the same controls, saving and Refreshing behavior. The Runtime card's tabs no longer include AI on any platform.
- Run presets keep holding only Run values: saving a preset, applying one or resetting the Run values leaves the app's AI settings as they are. A test now proves it.
- The note and any problem reading or saving the AI settings sit under the fields, as wide as them, in the design system's help text; the problem no longer starts indented in one column.

## Capabilities

### Modified Capabilities

- `control-panel`: The AI tab, the Runtime card's tabs and the App card's sections.

## Impact

`packages/control-panel/ui/features/settings/sections/ai.tsx`, `app.tsx` and `index.ts`, the AI view's unavailable reason in `packages/control-panel/src/run-settings-api.ts`, the Agents plugin's availability reason in `embedded/plugins/agents/src/service.mjs`, and the browser tests that list the Runtime or App card sections.
