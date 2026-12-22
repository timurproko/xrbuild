## Context

`CI required` (`tools/pr-automation/required.mjs`) is the only protected CI check. It reads the `needs` of the jobs it
depends on. The control-panel shards are a four-leg matrix, which GitHub reports as one result. The Node selection
(`changes.node`) decides whether the Node tests and control-panel shards run. The embedded selection is a superset
of Node's only for native host sources, and the four files moved out of the embedded job read only inputs the Node
selection already covers.

## Decisions

- **The shards keep the Node selection.** A native host change selects Embedded alone. The four files that left the
  embedded job read only `embedded/`, `packages/`, `tools/`, `package.json` and `pnpm-lock.yaml`, all inside the Node
  selection, so such a change cannot change their result. Running the shards for it would cost about four shard jobs
  without catching anything new.
- **Shards own the control-panel files; the public build job keeps two guards.** `prerequisite-producer.test.ts` must
  run on every pull request, drafts included, because Node tests skip native-only changes. `user-prerequisite.test.ts`
  runs ungated as the contract check for `docs/user-prerequisites.md`. The ownership test names these as the only
  exceptions outside the shards and the native lane.
- **Proof captures run in the shards, per shard.** Setting `XRB_PROOF_DIR` there enables capture code that never ran
  in CI before. The gear-menu branch of the postprocessing capture is removed, because the mesh editor no longer has a
  menu, and the proof folder is created before each write.
