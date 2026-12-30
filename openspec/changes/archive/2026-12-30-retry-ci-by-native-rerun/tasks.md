## 1. Full-run-only manual dispatch

- [x] 1.1 Remove the `retry_run` dispatch input, its planner mapping and the expressions that read it, keeping the full dispatch and the `CI required` name.
- [x] 1.2 Give the aggregate read-only check access and restore the plain cache settings.
- [x] 1.3 Update the CI policy tests for the full-run-only dispatch, the fixed aggregate name, concurrency and footprints.

## 2. Native retry guidance

- [x] 2.1 Replace the dispatch instructions in `docs/ci-build-gates.md` with the native re-run: unchanged head, reported files only, verified merge with current `main`, job-log evidence fallback and refusal conditions.
- [x] 2.2 Point the README's CI summary and the workflow's header comment at the native re-run.
