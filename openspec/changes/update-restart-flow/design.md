# Design

## Context

`fastForward` already freshly fetches and counts both sides, but rejects any local-ahead count. That marks the workspace failed and closes the dependency gate for its plugin work. The browser only activates successful Update jobs through its existing idle restart loop. App settings already use a shared validator and a run-scoped snapshot; the serializer additionally restricts every string to enum ID syntax.

## Goals / Non-Goals

- Keep Update fail-closed for unsafe Git or build states and reuse the existing restart, busy guards and recoverable follow-up. Do not combine source updates with a running native build or introduce automatic Git reconciliation.
- Extend the existing settings contract without a separate endpoint, storage namespace, page-to-panel transport, dependency or migration. The panel does not visit a text setting's URL.
- Keep private app source out of the core batch. The core proof uses a neutral consumer that responds to a URL change; the real consumer must use the runtime and URL callback in its own workspace repository.

## Decisions

1. Classify fresh `ahead > 0 && behind === 0` as no incoming commits after branch, upstream and in-progress checks. Preserve HEAD, index and working files, and carry existing follow-up receipts forward; write at most an informational job-log line. Keep `ahead > 0 && behind > 0` a refusal. Do not recover with a force fetch, automatic push or history rewrite. Pass a short reason and specific recovery action to the compact result instead of losing the action when abbreviating Git output.
2. Reuse the current browser Update completion and instance-bound idle restart admission. Close progress before presenting a short informational transition; do not force from the idle retry path. Distinguish an active app from maintenance with server state, and de-duplicate the pending restart notice and retry loop. Restart now uses the existing confirmed in-place path; Later only dismisses. Keep existing Update admission guards: this is activation after a finished update, not permission to rebuild a running host. A replacement instance ends the idle wait rather than restarting again.
3. An ahead-only checkout opens the ordinary workspace follow-up gate, so eligible builds can finish before restart. If a checked follow-up has to wait for the fresh process, resume only that work through the existing checked preparation and durable pending state, scoped to the same checkout/workspace and revision. Do not fetch again or rerun successful steps after activation; leave genuine build failures recoverable through the normal error path.
4. Extend `AppSetting` with `text`, optional positive integer `maxLength` and optional `format: 'url'`. Allow empty plain text and preserve valid strings verbatim. Validate HTTP(S) URLs with an absolute scheme, parsed host and no implicit relative base; a URL format is a constraint, not a normalization step. Use a finite per-field default and ceiling, and retain the shared whole-snapshot budget. Validate the effective composed values at the write boundary, including defaults and live patches, so an accepted setting is never silently lost at serialization. Keep enum IDs and record keys under their existing rules. Reuse the current markup-safe deployment stamp; text never goes to the DOM unescaped.
5. Render a standard labelled text input using the existing read-only and validation patterns. Blur and Enter share one commit path; Enter must not submit the form or send a duplicate on blur. Use the existing manifest writer when idle and the per-run edit queue when live. The client continues to validate snapshots and emit only actual changes.

## Risks / Trade-offs

- A run can start between job completion and restart admission. The server remains the idle authority; no automatic fallback sends a forced restart. Confirmed restart still respects active maintenance guards.
- Strings can enlarge the JSON and URL encodings. Validate the final serialized map consistently before acceptance, keep the current transport budget, and test spaces, query strings, Unicode and markup-like characters across launch, live and deployment paths.
- The first real app is not in this checkout. Do not import its source, URL or other private details into core; complete its wiring only in a separately authorized task checkout of the owning repository.

## Migration Plan

Existing manifests and saved settings remain valid. Text is opt-in. The core change needs no stored-data migration and the Update change preserves all existing Git history. Apps using text need an updated runtime and must be rebuilt or re-published through their normal paths.
