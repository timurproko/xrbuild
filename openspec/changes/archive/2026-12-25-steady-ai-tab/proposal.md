# Proposal

## Why

The Apps page AI tab flickered without pause. Every redraw of the Apps page makes its Settings card again, and the AI tab, which reads its own settings, lost what it had read and showed a "Loading AI settings…" line until a new read answered. Its two number fields also took a full column each, and the note under the fields ran to three sentences and a link.

## What Changes

- The AI tab keeps the last answer for each app outside the card, so a redraw draws the same controls and values at once. A read that answers the same changes nothing on the page.
- Before its first answer the tab shows its normal controls disabled, with Provider and Model reading Refreshing, the panel's existing loading pattern for dropdowns, instead of a placeholder line.
- Tokens per call and Calls per minute share one column as compact number fields, as Render's fps fields do.
- The note under the fields is one sentence with no link, and the Agents plugin's not-ready reason is that sentence.

## Capabilities

### Modified Capabilities

- `control-panel`: The app Settings card's AI tab.

## Impact

`packages/control-panel/ui/features/settings/sections/ai.tsx`, the AI view's unavailable reason in `packages/control-panel/src/run-settings-api.ts`, and the Agents plugin's availability reason in `embedded/plugins/agents/src/service.mjs`.
