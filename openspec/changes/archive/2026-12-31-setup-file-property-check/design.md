# Design

## Decision

The setup files are checked by what they hold, in `refuseUnsafeSetupResource` and `refuseSetupInputs` of
`prerequisite-resources.ts`, called from `buildPrerequisiteResources`. The leak gate's own `holdsBuildToolName` decides
whether a file names the build tool, so the build and the package gate agree on the rule.

## Why not pins

Exact byte pins forced a second read of the shipped bytes on every shared UI change, and pull requests conflicted on
them. With no build-tool name left to admit after the `ds-` rename, the pins reviewed nothing the content check misses,
except that nobody re-reads the shipped bytes any more.

## Kept

The bundle authority, the bind and check steps, the inventory and sidecar hashes and the native digest check do not
read the removed constants. The reviewed producer pin is a separate guard for native source and is unchanged.
