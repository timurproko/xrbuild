## Context

The shared planner and aggregator already validate the source run, test merge, reported files, and publication receipt. The repository has one eligible matrix lane, control-panel tests. The default-branch ruleset requires the GitHub Actions `CI required` check and the independent Delivery check.

## Goals / Non-Goals

- Wire the existing CI workflow to the shared actions and keep the regular pull request, push, nightly, and blank manual dispatch paths.
- Run only the failed files on the immutable test merge, without writing default-branch caches or publishing footprints from pull request code.
- Do not change branch protection, introduce retry logic in the caller, retry an unrelated pull request, or run a full suite manually.

## Decisions

- Accept the optional `retry_run` input on the existing CI workflow. Identify the eligible `ci-record` step with `retry_step` for the control-panel matrix. Pass the planner's checkout and receipt through the workflow, using the event SHA for ordinary jobs and the pinned merge SHA for retry jobs.
- Use per-run concurrency for retry dispatches. Only the aggregate job can write checks; it does not check out or execute pull request code. A retry dispatch's own aggregate job is named `PR CI retry`, not `CI required`. The shared aggregator decides whether it may publish `CI required` on the original pull request head.
- Keep ordinary jobs and no-input dispatch behavior. Suppress full-run footprints and cache saves on a retry. Update the existing CI policy tests where they exercise concurrency and aggregate gating; check the implementation on hosted CI.

## Risks / Trade-offs

- The dispatch must run the workflow on the default branch. The adoption pull request can exercise the normal CI path, but only post-merge validation can establish that GitHub accepts the published check under the actual ruleset.
- Use a new disposable same-repository pull request into the default branch. Give it a controlled control-panel test that fails in the initial pull request run and passes on a dispatch only if the checkout is a two-parent test merge with the dispatch's default-branch SHA as its first parent. Require an otherwise successful first attempt. Capture the failed-file artifact and the protected merge state before dispatch.
- Dispatch once against the source run on the current default branch, after checking mergeability and that the source still matches the open, ready head. Inspect the selected files, actual checkout, skipped unrelated jobs, both check app IDs, merge state, unchanged pull request head, current base, and unchanged rules. Do not merge the disposable pull request. Close it and clean up its branch. If a separate failure or a moving ref prevents the proof, report the exact refusal rather than bypassing protection.
