## Why

The shared delivery workflow can now read explicit repository policy instead of relying solely on shared defaults. Adopt the approved core policy so authorized live work can commit its own files and independent plan-free fixes can share a draft batch.

## What Changes

- Refresh the managed agent instructions with the shared delivery CLI.
- Adopt the exact documented core manifest: version 1, live agent commits enabled, and small changes batched. Do not select any app default folders or catalog any project skills.
- Keep adoption blocked until the maintainer has turned off repository auto-merge and the prerequisite delivery caller update has landed on the default branch separately.

## Capabilities

### New Capabilities

- `repository-delivery-rules`: accepted delivery-policy selections for the core repository.

### Modified Capabilities

None.

## Impact

Only the repository policy and managed instruction files change in the opt-in. The prerequisite caller update adds only the two auto-merge events without changing permissions or check names. App, runtime, and build behavior are unaffected.
