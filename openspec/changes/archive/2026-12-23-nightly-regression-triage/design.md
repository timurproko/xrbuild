# Design

## Context

Failing node test output carries a `✖ failing tests:` block, where each failure is printed as `test at <file>:<line>:<column>` followed by `✖ <name> (<ms>)`. The scheduled run of 2026-12-23 (51273617616) failed only in Host build and tests, with one such failure in `packages/control-panel/test/prerequisite-built-package.fixture.ts:92`. Triage already reads each failed job's log through the Actions API, so failing names come from logs alone and a run that predates the artifact still triages.

## Decisions

- **Names come from logs; artifacts are for later automation.** Triage parses the failing tests block from each failed job's log. The `failed-tests-<job>` artifacts are written by the jobs themselves, so later automation reads them without parsing logs.
- **The test runner records failures.** `tools/test-runner/run.mjs` passes each child's output through when `XRB_FAILED_TESTS_FILE` is set, and appends the failing tests to that file. Output is printed as before and the exit code is unchanged. A failed job's last step writes `failed-tests.json` from that file and uploads it; a job with no named failing test uploads one record naming the job.
- **Bisect runs in its own Windows job.** It needs the Windows test environment and the mesh supervisor, which the Linux triage job lacks. Each file must fail at the failing commit and pass at the green one before bisecting; otherwise the file is inconclusive. Each `git bisect run` step exits 125 (skip) past one shared 36-minute deadline, when the file is missing, or when the install fails. The job's limit is 40 minutes.
- **Each bisect step tests the commit's own lock file.** A commit whose `pnpm-lock.yaml` differs from the last install is installed again first.
- **The bisect job writes one comment with the workflow token.** No App credential runs in it.
- **Only a newly opened fix pull request bisects.** A repeat failure comments its evidence on the open pull request; the earlier bisect stands.
- **Native-only files may be inconclusive.** A file that needs the native host build cannot reproduce on the bisect runner; it reports the failed baseline rather than a merge.

## Evidence

The reference pair is the failed scheduled run of 2026-12-23 (51273617616, at 9948498) and the last green scheduled run before it (51000922338, at 82afd61). After merge, the workflow is enabled through the API and triage is dispatched with the failed run's id; the draft pull request body is the end-to-end proof.
