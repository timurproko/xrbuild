# Tasks

## 1. Generation publication, reuse and launch

- [ ] 1.1 Resolve a validated current receipt or legacy snapshot under the same group lease, then prepare first launches and refreshes directly at unique final paths. Exercise final path rebasing, legacy adoption without copying, and ordinary reuse of edits in `dev-workspace.test.ts`.
- [ ] 1.2 Include required runtime preparation in the pre-publication boundary and atomically publish current and recovery selection together. Inject a directory rename refusal and separate copy/runtime/publication failures; assert no tree swap and no change to the prior selection on failure.
- [ ] 1.3 Keep the port, lease and restart behavior; pass the actual generation to the serving child and bind signing to the stable group identity. Cover group lease contention and signing continuity and exclusions in focused tests. Update launcher help, README and the workspace/refresh instructions in `docs/development.md`.
- [ ] 1.4 Resolve the shortcut's matched workspace through the current selection on each probe, with no switch offer for the selected child. Cover first startup from a missing pointer, reopening, and rejection of another group or obsolete generation.
- [ ] 1.5 Preserve the current legacy identity through the durable store commit without writing the old migration receipt during refresh. Inject a held migration receipt separately from directory-rename refusal and check the new generation and original signing binding.

## 2. Generation retention and cleanup

- [ ] 2.1 Recognize managed generations, the selection receipt and exact legacy siblings in cleanup and pending retries; keep ownership, no-follow, lease and identity-preservation guards. Cover mixed layouts and explicit wipe, including live-lease and unrelated-entry protection, in `dev-sandbox-cleanup.test.ts`.
- [ ] 2.2 Expire obsolete copies after readiness without gating launch; retain only the designated recovery generation on its creating invocation. Simulate an older directory refusing deletion, assert independent cleanup and useful reporting, and retry after release. Cover failed starts, restart and legacy signing preservation; document the retention and cleanup behavior in `docs/development.md` and the cleanup help as applicable.
