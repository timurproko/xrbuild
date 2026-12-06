## Context

The developer-only asset watcher sends `assets-changed` on the existing panel stream. The client both swaps loaded stylesheets and raises a persistent toast for other assets, optionally reloading after checking jobs, dialogs and unsaved fields. The person requests removal of the toast without replacement or automatic page reloads.

## Goals / Non-Goals

**Goals:** Remove the complete notice/reload path and its exclusive helpers, endpoint and tests. Preserve stylesheet swapping and shared change-detection events. Keep the live session on its existing local branch without publication until the person says finished.

**Non-Goals:** Removing shared toast styling/components, changing normal launch behavior, adding another notice or reload policy, or stopping asset detection used by stylesheet updates.

## Decisions

- Ignore non-CSS assets in the client. Loaded CSS (including imports) retains load-before-remove replacement and failure fallback.
- Remove field/dialog tracking, filename accumulation, toast import/action and automatic reload decisions rather than hiding the toast.
- Remove `/api/panel-assets`: its only production consumer was the deleted automatic-reload job check.
- Preserve the watcher and `assets-changed` payload so stylesheet updates and any other listeners retain their existing signal.
- Keep shared toast CSS untouched: there are no styles exclusive to the removed notice; many unrelated panel notices use these rules.
- Replace positive notice/auto-reload browser tests with silent-save regressions for idle pages, running jobs, open dialogs and unsaved input. Retain stylesheet and stream tests.

## Risks / Trade-offs

Script, HTML and data edits require a manual browser refresh, including on idle pages. Server edits still require Restart. Existing tabs must be refreshed manually once to adopt this removal; no client-triggered page refresh is added.

## Migration Plan

Deliver locally in the live session, manually refresh the preview, and verify focused watcher/browser regressions. Publish only at the session's explicit finished instruction. Reverting the commit restores the previous behavior if requested.

## Open Questions

None.
