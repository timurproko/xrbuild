# Proposal

## Why

A person can click into a field of the app's Settings or App card while the panel is still loading. The startup plugin read then redraws the cards, which makes their controls again: the field loses its focus and the first keys typed go nowhere. Any other redraw that lands between the click and the first key does the same.

## What Changes

- A redraw of the Settings and App cards puts keyboard focus back on the control that had it, for the same app and platform, with a text field's caret or selection.
- A number field, which reports no caret, gets its value selected, as keyboard focus selects it.
- This replaces the two narrower restores the page had: one for a focused Run switch and one after a deferred refresh.

## Capabilities

### Modified Capabilities

- `control-panel`: The Settings and App cards keep keyboard focus on the same control through a redraw.
