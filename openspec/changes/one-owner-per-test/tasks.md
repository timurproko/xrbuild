## 1. Workflow

- [x] 1.1 Remove the public build job's 43 control-panel test files, its Run wiring step, the hand-recorder rerun and
      its browser-only proof upload; keep its producer pin, `user-prerequisite.test.ts` and `public-build.fixture.ts`.
- [x] 1.2 Add `XRB_PROOF_DIR` and a per-shard `panel-ui-proof-<shard>` upload to the control-panel shards; delete the
      two steps whose condition can never be true.
- [x] 1.3 Run the control-panel shards for a native-host-only change (Embedded selected, Node not), so no embedded
      test file stops running.
- [x] 1.4 Keep only the two fixtures in the embedded job's second step.
- [x] 1.5 Remove the mesh supervisor configure, build and environment from the Node tests job.

## 2. Selection and policy

- [x] 2.1 Make `required.mjs` expect the control-panel shards for a Node or an Embedded selection.
- [x] 2.2 Add the ownership test to `ci-policy.test.mjs` and replace the tests that pinned the old layout.

## 3. Documentation

- [x] 3.1 Update `docs/ci-build-gates.md`, `docs/development.md`, the README CI section and this capability's spec.

## 4. Proof on the pull request's CI

- [ ] 4.1 Compare the set of test names run by every job against the latest main run; none may be missing.
- [ ] 4.2 Confirm each moved file runs unskipped in a control-panel shard.
- [ ] 4.3 Record job durations before (main) and after (pull request).
