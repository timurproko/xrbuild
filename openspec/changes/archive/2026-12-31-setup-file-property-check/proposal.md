# Check the setup files by their content, not by fixed hashes

## Why

The first-run setup dialog ships the panel's shared stylesheets and a bundle of shared UI modules. Their exact bytes were
pinned in `prerequisite-resources.ts`, so every change to a shared UI file re-recorded a pin, and pull requests that did so
conflicted on the same lines (27 of 54 replayed merge conflicts in two weeks). The marker relief the pins were built for has
nothing left to admit since the `ds-` rename, yet the leak gate still skipped the build-tool marker rule for these files.

## What changes

- `buildPrerequisiteResources` no longer compares hashes or marker counts. It refuses a setup file that names the build tool
  by the leak gate's own rule, reaches an outside address, or (in the bundle) loads code, makes a network call or uses the
  panel's `/api/` transport, and refuses a bundle input outside the setup's own folders.
- The package leak gate no longer skips the build-tool marker rule for these resources.
- Kept: the bundle authority, bind and check steps, inventory and sidecar hashes, and the native digest check.

## Impact

A change to the shared modules or stylesheets that passes the check reaches the dialog with only ordinary review and tests.
The forced re-read of the shipped setup bytes is gone.
