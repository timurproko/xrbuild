## Context

The workflow calls MyWorkflows' shared planner at `main`. The shared planner owns first-run selection, conflict merges, retries and post-merge planning. This repository owns the file globs and the jobs that interpret its plan.

## Goals / Non-Goals

- Keep independent repository guards blocking even when no Node or Embedded test is reached.
- Start Node or Embedded as a whole only when the shared planner selects it; keep the jobs' existing suite commands.
- Retain the protected aggregate, the public build job's existing planner role, pull request cancellation, native failed-file retry and full regression. Do not change test budgets, branching rules, package versions or GitHub settings.

## Decisions

1. Keep `names.light` and set `names.always` in `.delivery/ci.json`. In the existing `names` job, replace the filtered install with `pnpm install --frozen-lockfile`; after that install, run `pnpm check:types`, `node tools/test-runner/check-temp-usage.mjs` and `node tools/test-runner/run.mjs -- tools/module-boundaries/file-size.test.mjs tools/module-boundaries/scan.test.mjs tools/module-boundaries/entries.test.mjs`, alongside the existing name guard, vendored verification and OpenSpec validation. Keep the existing job identity and planner gate.
2. Give `node.covers` the globs `packages/*/**/*.test.{ts,tsx,mjs,js}` and `tools/**/*.test.{ts,mjs,js}`, with `node.ignore` set to `packages/control-panel/test/**`. Remove `pnpm check:types` from Node only. Give `embedded.covers` the glob `embedded/**/*.test.{ts,tsx,mjs,js}` and the exact paths `packages/control-panel/test/native-build.fixture.ts` and `packages/control-panel/test/embedded-workflows.fixture.ts`. Keep the Embedded job's own commands. Remove `control-panel.smoke`; the shared planner already ignores smoke lists.
3. Exercise the adoption in `tools/pr-automation/ci-policy.test.mjs` using the shared planner checkout that the Node CI job already provides. Show that a docs-only first run retains Name guard and Public build, a Node test or Embedded fixture selects just its own whole suite, and panel tests do not select Node by ownership. Preserve the existing meaningful guards for workflow wiring, failed-file retries and pull request cancellation. Verify the actual adoption and quick checks in hosted pull request CI; do not dispatch the full suite just to prove the plan.

## Risks / Trade-offs

- The full frozen install costs more than the guard-only install but provides the workspace dependencies the additional checks require.
- A first run no longer pays for unrelated whole suites. Regressions seen only by unreached tests can wait until the scheduled full regression.
- A same-tree green main push can still skip all jobs. The shared planner's checks-only push mode runs Name guard; a hold and an eligible failed-file retry do not.
