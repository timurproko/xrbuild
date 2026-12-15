# Design

## Context

The preset pill currently derives live feedback from mesh delivery, leaving skeleton-only runs without a Running indication. Apps already defines the sidebar geometry; Plugins, Settings and Design render their lists separately.

## Goals / Non-Goals

Reuse the managed run's provider signal and existing status styles. Share sidebar structure and spacing while letting each page own its content and interactions. No changes to provider startup, preset storage or navigation behavior.

## Decisions

- Use live evidence belonging to the displayed app and preset. App lifecycle alone cannot establish that a hand provider is running. Preserve more specific diagnostic feedback.
- Share list structure and spacing instead of duplicating CSS per page. Use the same components in Design examples so examples and production UI stay aligned.
- Integrate each finished source change independently and preserve commit authorship. Fold its spec delta into this change rather than importing a second active OpenSpec change.
- Keep Vite's app-relative scratch exclusions additive and preserve which scripts get the wrapper. Defer the initial watch paths until the watcher error listener is attached, then add them back on that watcher. Log watcher errors through Vite rather than intercepting process-wide errors.

## Risks / Trade-offs

- Shared gallery or panel edits may overlap. Resolve overlap in the batch checkout and rerun the affected focused regressions against the combined head.
- Shared styling can move list boundaries. Retain the current width, overflow and selection behavior and compare the four surfaces against the Apps reference.
