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

Implementation surface: delivery gate, review/provenance helper, plugin payload validation, generator and ordinary package/native-source consumers. Documentation describes the declaration, trust boundary and exact adoption commands. Native host and target behavior remain unchanged.

PR 111 is now merged; its consumer base is integrated without rewriting published task history. Ordinary Build receives fresh contexts from original resolver plans; native-source export retains those plans and explicitly maps its final native destinations into a separate context. No source path/proof metadata enters target options or portable output. Missing context never discovers an ambient allowlist. Contained, stamped 1 MiB sidecars support hundreds of per-file reviews while ordinary payload manifests retain their 64 KiB limit; the generator can rescan a coarse packaged-file catalogue against independent pins.

The supplied external report contains coarse path findings but not the six requested vendor hashes or individual embedded path strings. Obtaining and reviewing those private inputs is required for downstream adoption, not a reason to invent public exception data.
