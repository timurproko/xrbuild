## Context

The file-sharing change keeps a finalized run's report and artifacts together. This change builds on that archive rather than replacing it.

## Decisions

- Separate display copy from runner diagnostics so existing matching and logs retain technical context. Format setting values through one shared helper.
- Capture accepted answers before acknowledging them, including when a run is stopped or moved on immediately afterward. Render the saved JSON once and list existing artifacts below it.
- Reuse the panel's checklist styling and adjust dividers around selected or hovered rows. Reveal the current case only when entering or returning to Tests, not on ordinary refreshes or scrolling.
- Keep actionable prerequisites and remove explanatory secondary copy. Preserve the existing sharing and legacy-artifact behavior.
