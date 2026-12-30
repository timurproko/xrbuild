## Context

The Debug Tests workspace is drawn from shared design-system components. Each change here is made in the shared
component when another page can use it, and the Design gallery shows the new option.

## Goals / Non-Goals

**Goals:** fix the wrapped dropdown for every dropdown; make the Tests workspace read like Apps and Jobs; keep saved
run history, internal mode ids and links working.

**Non-Goals:** pausing a running test (Pause stays unavailable during a test, and test timers are unchanged).

## Decisions

- The dropdown list's maximum width is the window less its margins, and the existing edge clamp moves it left to
  fit. Labels no longer wrap; a label longer than the window ends in an ellipsis.
- The internal mode id stays `test`, so `#test` links and the session's remembered mode keep working.
- Platform is derived from the catalog's platforms for the selected test. A person's choice among a cross-platform
  test's platforms is remembered in the browser; the app's saved platform in Apps is not touched.
- Results rows reuse the Jobs item and its output box. The outcome maps to the Jobs colours: completed is ok,
  failed and interrupted are err, stopped is neutral like a cancelled job, incomplete is warn.
- Deleting a run removes its saved report and local folder together, refuses a running run and rewrites the index.

## Risks / Trade-offs

- Two tabs on the Tests page read Tests (the catalog and the results strip), as asked.
