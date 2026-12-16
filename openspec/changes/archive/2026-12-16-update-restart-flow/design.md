# Design

## Context

`fastForward` already freshly fetches and counts both sides, but rejects any local-ahead count. That marks the workspace failed and closes the dependency gate for its plugin work. The browser only activates successful Update jobs through its existing idle restart loop. App settings already use a shared validator and a run-scoped snapshot; the serializer additionally restricts every string to enum ID syntax.

## Goals / Non-Goals

- Keep Update fail-closed for unsafe Git or build states and reuse the existing restart, busy guards and recoverable follow-up. Do not combine source updates with a running native build or introduce automatic Git reconciliation.
- Extend the existing settings contract without a separate endpoint, storage namespace, page-to-panel transport, dependency or migration. The panel does not visit a text setting's URL.
- Keep private app source out of the core batch. The core proof uses a neutral consumer that responds to a URL change; the real consumer must use the runtime and URL callback in its own workspace repository.

## Decisions

1. Classify fresh `ahead > 0 && behind === 0` as no incoming commits after branch, upstream and in-progress checks. Preserve HEAD, index and working files, and carry existing follow-up receipts forward; write at most an informational job-log line. Keep `ahead > 0 && behind > 0` a refusal. Do not recover with a force fetch, automatic push or history rewrite. Pass a short reason and specific recovery action to the compact result instead of losing the action when abbreviating Git output.
2. The originating panel owns pending Update activation and checks idleness locally. Browsers observe the pending notice and follow the replacement; they never retry an automatic restart POST. Later only dismisses the notice, including across reloads. Restart now explicitly confirms stopping only the app shown in that instance; a stale confirmation cannot act on a replacement process. Existing Update and restart admission guards still apply.
3. An ahead-only checkout opens the ordinary workspace follow-up gate. When a panel Update advances the core and stale workspace plugins need the fresh panel, first build and verify core-owned work, then record workspace-only work as pending activation, not as deferred failure. Persist a scoped receipt naming the originating instance, local panel endpoint, canonical paths and exact revisions. On startup the replacement resumes only that step without another fetch or restart; genuine source or build failures remain failed and retryable. Command-line Update can finish safe work synchronously.
4. Extend `AppSetting` with `text`, optional positive integer `maxLength` and optional `format: 'url'`. Allow empty plain text and preserve valid strings verbatim. Validate HTTP(S) URLs with an absolute scheme, parsed host and no implicit relative base; a URL format is a constraint, not a normalization step. Use a finite per-field default and ceiling, and retain the shared whole-snapshot budget. Validate the effective composed values at the write boundary, including defaults and live patches, so an accepted setting is never silently lost at serialization. Keep enum IDs and record keys under their existing rules. Reuse the current markup-safe deployment stamp; text never goes to the DOM unescaped.
5. Render a standard labelled text input using the existing read-only and validation patterns. Blur and Enter share one commit path; Enter must not submit the form or send a duplicate on blur. Use the existing manifest writer when idle and the per-run edit queue when live. The client continues to validate snapshots and emit only actual changes.

## Risks / Trade-offs

- A run can start between job completion and restart admission. The server remains the idle authority; no automatic fallback sends a forced restart. Confirmed restart still respects active maintenance guards.
- Strings can enlarge the JSON and URL encodings. Validate the final serialized map consistently before acceptance, keep the current transport budget, and test spaces, query strings, Unicode and markup-like characters across launch, live and deployment paths.
- The first real app is not in this checkout. Do not import its source, URL or other private details into core; complete its wiring only in a separately authorized task checkout of the owning repository.

## Migration Plan

Existing manifests and saved settings remain valid. Text is opt-in. The core change needs no stored-data migration and the Update change preserves all existing Git history. Apps using text need an updated runtime and must be rebuilt or re-published through their normal paths.
