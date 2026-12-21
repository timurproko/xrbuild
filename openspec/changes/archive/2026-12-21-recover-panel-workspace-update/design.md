## Context

The explicit updater already captures the advertised origin default and the exact fetched commit. It currently rejects any mismatch in branch name or tracking before examining whether recovery is safe. Passive discovery separately caches each repository's result; it runs only while idle and retains old results on a failed or deferred query. The terminal job event can therefore reach the browser while that cache still offers the just-applied commit.

## Decisions

1. Scope branch recovery to the selected independent workspace, and only to explicit Update. Detached HEAD, in-progress Git operations, unsuitable running core checkouts, and development snapshots retain their existing protections. The default comes from origin, not a hard-coded name, cached origin HEAD, or the branch's configured upstream.
2. Before switching or changing tracking, prove that the current workspace has no staged, unstaged, or untracked work and that its HEAD is contained in the exact fetched history. If the local default exists, prove that selecting it will neither disturb separate local history nor alter protected workspace files. Use Git's no-overwrite handling for ignored paths and respect branches checked out elsewhere. Recheck the state at mutation time. Never force, stash, delete branches, rewrite refs, or overwrite protected files. Keep the existing LFS and recoverable fast-forward path for incoming commits.
3. For refusals, name the reason in the attention dialog, distinguishing uncommitted changes from commits absent from the fetched default. Keep the detailed Git diagnosis in the job output. This restriction applies to branch recovery; it does not change ordinary local-change handling on a correctly tracked default branch.
4. Reconcile cached availability using each repository's verified result before the completed Update is published to the UI. A failed or unverified repository does not clear an outstanding offer. A later successful discovery may offer a different remote tip as usual. Keep idle-only discovery, offline silence and maintenance priority, and prevent an older status response from superseding a newer Update result.

## Verification

Use disposable Git repos to verify a recovered branch, preserved refs and files on refusal, and ordinary updates on an already tracked default. Exercise the real panel in Chrome with disposable data: the attention dialog explains why local work stayed put, a safe recovery completes, and Start does not bring back the consumed Update offer while the next passive check is unavailable. A newly advertised commit can still produce an offer. Use the hosted maintenance Chrome lane.
