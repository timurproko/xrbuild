# Design

## Context

See `proposal.md` for motivation and the capability deltas for required behaviour.
The panel shares its maintenance progress component across Apps, tools and the
component gallery. The same component renders both visible job output and compact
Update summaries. Viewer preferences live in browser storage; shared range control
styling lives in `design-system.css`.

## Goals / Non-Goals

**Goals:** Keep these presentation changes in the existing shared components,
retain diagnostic copying whenever output is visible, and preserve stored viewer
preferences.

**Non-Goals:** Change job execution, repository update behaviour, restart semantics,
ordinary job navigation, workspace configuration or hand acquisition. No new
component, dependency or persistence format is needed.

## Decisions

### Derive maintenance actions from existing presentation state

Hide the entire copy/log wrapper when `outputHidden` is true, rather than hiding
only the log. This prevents a detached copy control and restores both elements
when output becomes visible again. Keep the full-log reader and clipboard feedback
unchanged; copying only the displayed tail would lose diagnostics.

Remove View job and its unused callbacks from the shared maintenance component,
its declarations and callers, rather than leaving an unreachable action wired up.
Keep ordinary job progress and direct job navigation unchanged. Reword the failed
Update fallback hint so it no longer refers to the removed action.

Keep Restart primary. Derive Close's primary class from Restart's visibility so
there is only one primary action, including when the same dialog is reused for a
later job. Preserve existing Retry, Autoclose and desktop setup handling instead
of introducing another dialog state machine.

### Change only the absent-or-invalid grid preference fallback

Use 0.1 after the existing finite-number check. Retain saved values, including
zero, and existing clamping. Apply the resulting value to both opacity controls
and the viewer through the existing shared update path. Do not migrate or rewrite
browser storage on page open; replacing stored values would erase personal choices.

### Override only the hue thumb's track-specific offset

The shared thumb is 16 px tall. On the hue control's 8 px track, a -4 px top margin
centres it, instead of the ordinary thin track's -7 px margin. Use a hue-specific
WebKit thumb rule rather than changing the shared thumb geometry or track height.
Leave the Firefox rules unchanged because their thumb is already centred.

### Keep both Analytics empty branches consistent

Change the existing idle and running-without-metrics strings in `app.js` to
`No data yet.`. Keep measured metrics, browser-preview status and application-error
branches unchanged; no additional empty-state abstraction is needed.

## Risks / Trade-offs

- [Shared dialog changes affect several entry points] → Exercise rebuild, Update,
  setup and run output copying, recovery actions and retained ordinary job links.
- [A default change could overwrite a saved zero] → Retain the finite-number check
  and cover absent storage, a saved nonzero value and saved zero in browser tests.
- [Range pseudo-elements differ across engines] → Limit the offset to the existing
  WebKit pseudo-element, check the real popover beside a normal slider in Chrome,
  and leave Firefox's native alignment unchanged.

## Migration Plan

No stored-data migration is required. Existing browser preferences retain their
meaning; only an absent or invalid grid opacity receives the new fallback.
Deploy as the normal panel UI update. Rolling back the presentation changes does
not require changing workspace data or browser preferences.
