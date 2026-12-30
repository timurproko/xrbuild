## Context

The shared dropdown places its open list at the trigger's left edge, or right edge for end-aligned dropdowns, then clamps it into the window. A list wider than the room to the window's edge ends up between the trigger's edges, and nothing keeps it inside the card the trigger sits in.

## Goals / Non-Goals

- The list lines up with exactly one of the trigger's edges whenever either fits.
- Fit counts the card or panel people see around the trigger as well as the window.
- Do not change how wide the list is, its vertical placement or its one-line options.

## Decisions

- The placement tries the preferred edge, then the other, inside the nearest card, sidebar panel or dialog clipped to the window margin; then the same two inside the window alone; only then the existing window clamp.
- The card or panel is found with the same selectors the tab height motion uses for a card, plus dialogs.

## Risks / Trade-offs

A list wider than its card but narrower than the window lines up with the trigger inside the window rather than the card, since no edge alignment can keep it inside the card.
