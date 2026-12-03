## Why

Pinned upstream native dependencies can contain publisher build paths that the delivery gate currently reports as author-machine leaks. Core has an exact-hash browser-runtime precedent, but private dependency reviews must remain with their owning plugin rather than becoming public hard-coded exceptions.

## What Changes

- Add a bounded, data-only plugin payload declaration for reviewed upstream path findings, binding dependency identity, exact destination, per-file SHA-256, exact finding count/digest and a review reason; provide an explicit real-scan generator and full occurrence audit for review.
- Admit only independently pin-verified third-party dependency files through a resolver-issued capability; ordinary app, source, authored binary and prepared-runtime entries gain no privilege.
- Match individual upstream path candidates instead of suppressing a whole file's path scan. Reject invalid, stale, unused or partially matching declarations before target execution.
- Preserve all existing credential, key, hidden-path, containment, author-path, branding, integrity and import checks, including source-export's stricter branding policy.
- Retain the current built-in browser-runtime behavior unchanged; reuse its exact path/hash approach without extending its blanket path suppression to plugins.
- Keep public implementation and fixtures generic. Actual supplier reviews, paths and hashes belong only in the owning workspace repository.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: scoped reviewed upstream-path relief for exact pinned dependency bytes, with fail-closed provenance and exception lifecycle checks.

## Impact

Primary implementation surface: delivery gate, a new review/provenance helper, plugin payload validation and focused tests. Documentation describes the declaration and trust boundary. No native host, target or packaging-consumer files owned by PR 111 are edited in this task.

Consumer integration is an explicit coordination dependency: existing gate calls carry only staged path/hash inventories and cannot establish third-party provenance. The approved gate API must receive a resolver-issued, build-scoped review context through the consumer work, with equivalent exact mapping for native source exports. Until that integration is present, missing context grants no relief and existing behavior remains in force. The coordinator approved implementing the gate API now and wiring consumers in this same task after PR 111 merges; integration remains explicitly unfinished until then, rather than replaced with a global hash registry or staged self-authorizing manifest.

The supplied external report contains coarse path findings but not the six requested vendor hashes or individual embedded path strings. Obtaining and reviewing those private inputs is required for downstream adoption, not a reason to invent public exception data.
