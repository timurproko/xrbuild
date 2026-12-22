## Why

Control-panel browser tests ran twice on every ready pull request. The four shard jobs already ran all 45 control-panel
test files, and the public build job ran 43 of them again on drafts and ready pull requests, about 13 minutes of
runner time. The embedded job repeated four of them, and the Node tests job built a mesh supervisor that only
control-panel tests read. Two shard steps could never run, because their condition tested a browser variable the job
always sets. Investigation: runs measured on main.

## What Changes

- The public build job keeps its setup, the reviewed prerequisite producer pin, `user-prerequisite.test.ts` and
  `public-build.fixture.ts`, all ungated. It loses its other 43 control-panel test files, the Run wiring launcher and
  the hand-recorder plugin rerun. Draft pull requests therefore run no control-panel browser test.
- The control-panel shards are the only owner of `packages/control-panel/test/*.test.ts`. They set `XRB_PROOF_DIR`
  and upload their own `panel-ui-proof-<shard>` captures. Their two never-true browser steps are removed.
- They also run for an Embedded selection, so a native-host-only change still runs the four files the embedded job
  used to repeat.
- The embedded job's second step keeps only its two fixtures. The Node tests job no longer builds or configures the
  mesh supervisor.
- `tools/pr-automation/ci-policy.test.mjs` gains an ownership test, and the tests that pinned the old layout are
  replaced.

People using xrbuild notice nothing: the same tests run on every ready pull request, and drafts keep the public build
and its fixtures. Only where the tests run changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ci-build-gate`: which CI job owns each control-panel test file, and which selections run the shards.

## Impact

`.github/workflows/ci.yml`, `tools/pr-automation/required.mjs` and its policy test, and `docs/ci-build-gates.md`,
`docs/development.md`, `README.md`. The protected check context `CI required` keeps its name; no ruleset change.
