## Context

The status bar publishes each More row's hover text from `status-bar.js`. Rebuild's text was a fixed hint, and Restart
fell back to a fixed idle text when no reason applied. The shared tooltip enhancer shows an element's `data-tooltip`, or
its `aria-label` when that attribute is missing.

## Goals / Non-Goals

Remove hover text that repeats a row's label. Keep every reason: why a row is unavailable (Update in progress, Stop the
running app first), and why a restart is needed (Panel code changed, Panel files changed, plugin services). No change to
what Rebuild or Restart do, to the Panels checkboxes, to Update at the bar's right end, or to More's own tooltip.

## Decisions

- Rebuild drops its hint, and Restart's idle text is empty. The rows keep an empty `data-tooltip`, so the enhancer shows
  nothing rather than falling back to the row's `aria-label`, which would repeat the label again.
- Update keeps its idle text: it shows only at the bar's right end, not in More.

## Risks / Trade-offs

- A person who relied on the hover text to learn that Rebuild rebuilds everything no longer sees it; the label and the
  rebuild dialog still say what runs.
