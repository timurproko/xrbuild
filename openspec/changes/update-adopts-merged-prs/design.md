## Context

After a squash merge, local commits and origin's default each hold commits the other lacks, though nothing local is missing upstream.

## Decisions

- Git only, no GitHub sign-in: `(#N)` in the squash subject, else `ls-remote` of pull request heads that have no `/merge` ref (newest 20), fetched together.
- Proof: for an incoming commit S, `merge-tree --write-tree S^1 <head>` equals S's tree; only non-merge local commits inside such a head are adopted.
- The hidden backup ref is written inside the journaled checkout, only when the branch moves, and is never pruned. The journal (version 4) carries it; it is the only non-fast-forward the journal accepts.
- Same rules for core and live branches; the quiet result is in Logs.
- Leftover commits replay with `merge-tree --merge-base` and `commit-tree`, skipping ones the fetched tree already holds.
