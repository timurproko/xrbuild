# Design

## Context

The status bar derives recovery from the same map Jobs clears. The shared error dialog currently reserves its queue for the entire Retry promise, not the lifetime of the progress dialog. Run settings collapses reloads into one read loop whose failure clears the receipt marker. The close modal already releases held keys to targets visible at capture; it cannot reach controls inside a closed shadow root. Reset's handler ignores the POST body, then redraws from a read that can report only the first unreadable document.

## Goals / Non-Goals

Preserve existing maintenance priority, job execution, receipt admission and modal keyboard behavior outside the reported cases. Do not retain finished job logs to compute priority, persist maintenance state to disk, cancel Update when its progress is hidden, pierce a closed shadow root, change what Reset mutates, or change the audited prerequisite resources.

## Decisions

1. **Keep one independent maintenance snapshot.** Retain only the latest relevant attempt's identity, kind and state in the panel session; reuse the existing job snapshot and live updates to deliver it to the status bar. Continue to consider Update, host Rebuild and the dedicated app Rebuild, not ordinary web builds. Keep active blockers sourced from live jobs. Reconcile job IDs and state so an older snapshot cannot undo a later attempt. A browser-only cache would not help after reload or on a second page; retaining whole jobs would undermine Clear.
2. **Hand off the queue when recovery UI releases it.** Let the error dialog reserve the queue while Retry hands off to its progress dialog, then release on that dialog's dismissal or when recovery finishes. Scope cleanup to the owning action so a late settlement cannot change another notice or release another action's reservation. Keep errors queued and copyable; do not break maintenance's existing duplicate-start guard. Releasing immediately on Retry could put an unrelated error over progress; awaiting the full job-status poll leaves the queue hung.
3. **Carry newer receipt demand across an older read failure.** Track whether a receipt notification arrived after the current read began. If it did, follow that failed pass with a fresh read and let waiting actions see that pass, still within one bounded wait. Consume only the demand a read covers; a failure without newer demand must not spin. Keep the last acknowledged receipt and server-side admission as the fallback, not an automatic action retry.
4. **Expose an app-owned cancellation callback.** Export `registerInputCancellation(callback)` from `@app/runtime`, scoped to the app document and returning an unregister function. Invoke callbacks at takeover after synthetic key releases and before moving focus to Cancel. Keep cancellation synchronous and isolate callback failures so focus, input guards and other callbacks still work. Do not infer closed-shadow state or dispatch synthetic events to invented inner targets. Document lifecycle and usage in the runtime README.
5. **Keep Reset diagnostics independent of the follow-up read.** Once the upstream Reset report is on `main`, merge `origin/main` without rewriting history. Capture the POST's `kept` pairs for the selected app and show them as plain text in Settings; the follow-up read still refreshes settings and handles its own error independently. Scope the report so it cannot appear on another app or survive a later successful Reset with no kept entries. If the dependency has not merged at this step, stop and report rather than changing the Reset server contract here.

## Risks / Trade-offs

- A delayed job snapshot or an unrelated build could restore the wrong priority. Exercise Clear, reload, and a newer maintenance outcome in the same fixture.
- Dismissing progress must not stop work. Exercise a stalled read and a late outcome, including no duplicate Update POST and no replacement of the currently shown notice.
- A fast failure followed by another failure must not create a retry loop; a slow second read must not extend the existing action budget.
- Callback registrations are app-owned; provide explicit cleanup and keep the existing visible-target key regression alongside the closed-shadow test.
- Reset paths and reasons are diagnostics, not markup; render them as text and verify that the reload error cannot hide the complete report.

## Migration Plan

No stored-data migration. Publish all five outcomes in order in one draft PR, with a separate implementation commit per outcome. Exercise the relevant UI in the installed browser, run only targeted tests with scratch in `.artifacts/`, and check the five audited resources are byte-identical. Do not mark the PR ready or merge it.
