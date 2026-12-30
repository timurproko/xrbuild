## Context

The CI caller adopted the shared failed-file retry as a default-branch dispatch naming a failed pull request run. The shared planner has since moved the retry into a native re-run of the pull request's own workflow run, which owns its `CI required` result, and it fails any dispatch that still passes a run ID. The caller already carries the native wiring: the planner's `checkout` and `retry` outputs, the stale-merge checkout and the receipt passed to `ci-required`. A disposable pull request has shown a one-file native retry recovering its first-attempt plan and report from the required job's log and passing the protected check on the unchanged head.

## Goals / Non-Goals

- Stop offering and documenting the refused dispatch, and describe the native retry precisely enough for a maintainer to know when it applies and when it is refused.
- Keep the scheduled run and the manual dispatch as full runs with footprints and the host build.
- Do not change branch rules, the shared planner, test selection or merge behavior.

## Decisions

- Remove the `retry_run` input, its mapping to `ci-plan`, and every expression that read it: the aggregate's alternate name, the per-run concurrency exception and the cache and footprint guards. With no input those expressions reduce to the existing full-dispatch behavior, so normal runs are unchanged.
- Give the aggregate read-only check access. The native retry writes no check run or commit status; its own job is the result, and the shared action only reads checks to verify the attempt.
- Restore the plain cache settings. A native re-run is a pull request event, so its caches stay in the pull request's scope.
- Put the retry guidance in its own section of `docs/ci-build-gates.md`, with a pointer from the holds list, and name the native retry in the workflow's header comment.

## Risks / Trade-offs

- A dispatch that still passes `retry_run` now fails when GitHub rejects the unknown input instead of failing in the planner. Both refuse; the new failure happens earlier.
- The stale-base local merge is documented from the shared design; the disposable proof used a fresh GitHub test merge and did not exercise it.
