# Design

## Reading the list

Per checkout, never while an Update job runs and one read at a time: `git ls-remote --symref origin HEAD`, a fetch of `refs/heads/<default>:refs/remotes/origin/<default>` (the fetch Update itself performs), then `git log --first-parent HEAD..<tip>` for hash, tree, commit date, subject and body. The tip that was read is the commit Update is pinned to.

A pull request number comes from `(#N)` at the end of the subject, or from `Merge pull request #N from`. Otherwise Git proves it: heads listed by `git ls-remote origin 'refs/pull/*/head'` (open pull requests, which have a `/merge` ref, are skipped) are fetched newest first without writing `FETCH_HEAD`, and `git merge-tree --write-tree --stdin` on the commit's parent and a head names the pull request whose result tree equals the commit's tree. Proven numbers and "no pull request found" answers are kept by commit, so a proof runs once. The read changes no branch, index, working file or update marker.

## Pinning

`POST /api/update` takes `reviewed`, one commit per checkout. `fastForward` fetches as before, requires the reviewed commit to be an ancestor of the fetched tip (a rewritten history fails with the existing message), and moves to the reviewed commit. A queued Update and Retry keep the pin. A checkout that could not be read is not pinned.

## Dialog

The review reuses the Update progress dialog: its status header, a plain scroll area in the log's place and at its height, and the buttons. Nothing new offers only Close, except Update when an earlier update has not finished its setup and rebuild. A server that does not serve the list updates at once, as before.
