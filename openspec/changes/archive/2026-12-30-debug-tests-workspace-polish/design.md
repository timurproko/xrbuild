## Context

The Debug Tests workspace is drawn from shared design-system components. Each change here is made in the shared
component when another page can use it, and the Design gallery shows the new option.

## Goals / Non-Goals

**Goals:** fix the wrapped dropdown for every dropdown; make the Tests workspace read like Apps and Jobs; keep saved
run history, internal mode ids and links working.

**Non-Goals:** pausing a running test (the Tests header has no Pause, and test timers are unchanged).

## Decisions

- The dropdown list's maximum width is the window less its margins, and the existing edge clamp moves it left to
  fit. Labels no longer wrap; a label longer than the window ends in an ellipsis.
- The internal mode id stays `test`, so `#test` links and the session's remembered mode keep working.
- Platform is derived from the catalog's platforms for the selected test. A person's choice among a cross-platform
  test's platforms is remembered in the browser; the app's saved platform in Apps is not touched.
- Results rows reuse the Jobs item and its output box. The outcome maps to the Jobs colours: completed is ok,
  failed and interrupted are err, stopped is neutral like a cancelled job, incomplete is warn.
- Deleting a run removes its saved report and local folder together, refuses a running run and rewrites the index.
- The running test's dialog is a non-modal dialog: the header's run control and capture stay usable, so the dialog
  gets no second run control. It opens below the header, moves by its header, keeps its place as steps change and is
  moved back inside the window when the window shrinks. Confirmations stay modal.
- The Pointer tab's group switches use the section heading action the AI section already uses. Hand ray turns on the
  hands' ray only, since a controller always points; its tooltip says so. Ray pointer's Color stays while a controller
  draws a ray, and goes, as Dot's fields do, only when nothing draws one. The setting keys and their labels in the
  Run declaration are unchanged; Pointer names Controller models Style inside its Controller group.

## Risks / Trade-offs

- The catalog's header reads Cases, so the Tests page keeps one Tests tab, in the results strip, as asked.
