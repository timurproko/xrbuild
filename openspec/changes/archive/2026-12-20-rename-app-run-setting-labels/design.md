## Context

The Apps Run settings render labels from the platform declarations and the shared settings card. Saved setting keys and values are stored separately from those labels.

## Goals / Non-Goals

- Change only the visible labels and the first-section headings in the Runtime and Application cards.
- Do not change setting keys, stored values or behavior.

## Decisions

1. Rename the camera control label in its declaration and leave its key unchanged.
2. Name the first collapsed tab after its card, and render no heading for the first expanded section.

## Risks / Trade-offs

- A label rename could be mistaken for a key rename; the focused tests assert the stored declaration is unchanged.
