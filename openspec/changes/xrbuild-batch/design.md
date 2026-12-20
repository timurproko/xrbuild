# Design

## Context

The preset pill currently derives live feedback from mesh delivery, leaving skeleton-only runs without a Running indication. Apps already defines the sidebar geometry; Plugins, Settings and Design render their lists separately.

## Goals / Non-Goals

Reuse the managed run's provider signal and existing status styles. Share sidebar structure and spacing while letting each page own its content and interactions. No changes to provider startup, preset storage or navigation behavior.

## Decisions

- Use live evidence belonging to the displayed app and preset. App lifecycle alone cannot establish that a hand provider is running. Preserve more specific diagnostic feedback.
- Share list structure and spacing instead of duplicating CSS per page. Use the same components in Design examples so examples and production UI stay aligned.
- Integrate each finished source change independently and preserve commit authorship. Fold its spec delta into this change rather than importing a second active OpenSpec change.
- Preserve Vite's original scan and readiness event. During setup, bind the error listener on first error only for the watcher carrying this run's unique ignore predicate; remove that temporary binding hook when the watcher is handed over. Log through Vite without a process-level exception handler.
- Add the sidebar and live Hands preset regressions to the existing browser-enabled public build step rather than starting another job or enabling browsers in the general shards.
- Confirm lost sessions using bounded health and preparation probes, not maintenance status. Once closed, wait for a discovery-gated panel response before reloading. Serve the existing run-state snapshot before plugin synchronization. Share one discovery deadline and keep the in-flight scan as the gate after expiry so callers fail fast rather than using stale services or starting overlapping work.
- Use the tab label's inset for the stacked Runtime heading. Reveal the occupied part of the strip without translating tabs or changing their saved order; skip the reveal when reduced motion is enabled.

## Risks / Trade-offs

- Shared gallery or panel edits may overlap. Resolve overlap in the batch checkout and rerun the affected focused regressions against the combined head.
- Shared styling can move list boundaries. Retain the current width, overflow and selection behavior and compare the four surfaces against the Apps reference.
