# Tasks

## 1. Hold a ready pull request that adds an unarchived change

- [x] 1.1 Changes computes `hold` from the change directories the pull request adds, excluding `archive`.
- [x] 1.2 Node, control-panel and embedded skip on `hold`; Name guard and Public build still run.
- [x] 1.3 `required.mjs` reports `waiting for OpenSpec finalization` when Changes holds.

## 2. Skip a main push whose tree passed on its pull request

- [x] 2.1 Pull requests upload `tested-tree.txt` from the checked-out merge commit.
- [x] 2.2 `tested-tree.mjs decide` finds the merged pull request's newest qualifying run and skips on an equal tree; any lookup failure runs everything.
- [x] 2.3 `required.mjs` reports `tree passed in run N` for a skipped push.

## 3. Manual lanes

- [x] 3.1 `ci-lanes.yml` is dispatch-only with `lane`, `files` and `rounds` (1 to 10).
- [x] 3.2 The native lane mirrors the host job's single-line commands; the policy test guards it.

## 4. Fold jobs

- [x] 4.1 Readiness is folded into Changes.
- [x] 4.2 OpenSpec validation is a step of Name guard.

## 5. Cache the mesh supervisor build

- [x] 5.1 Each shard restores the build with `actions/cache` keyed on `native/mesh-supervisor/**` and `native/cmake/**`.

## 6. Documentation and proof

- [x] 6.1 Update `docs/ci-build-gates.md` and `docs/development.md`.
- [ ] 6.2 Prove the hold on a real finalize pair, the native lane dispatch, and the tree skip after merge on this pull request's CI.
