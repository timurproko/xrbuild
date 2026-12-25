# Design

## Context

The More menu in the status bar builds its items in one render: Restart when needed, then the console tab checkboxes, then Rebuild all. Rebuild all came first, so each tab added to the list moved it down.

## Decisions

- Render Rebuild all after the tab checkboxes, in the same render, so the change is only the order of existing items. Its action, disabled reason and hint are unchanged.
- Keep the separator above the tab checkboxes; Rebuild all follows them without a separator of its own.

## Risks / Trade-offs

- A tab added later still lands above Rebuild all, which is the point: Rebuild all stays last.
