## Why

The shared validator needs both auto-merge state events to recheck a repository-policy pull request when someone arms or disarms auto-merge. The core caller must forward those events before a separate policy opt-in can land.

## What Changes

- Add the two auto-merge state events to the delivery caller and update the test that pins its event list.
- Refresh the managed agent instructions with the shared delivery CLI.
- Leave the policy manifest and repository settings unchanged. The policy belongs in a separate draft, gated on this prerequisite landing and the maintainer disabling repository auto-merge.

## Capabilities

### New Capabilities

- `repository-delivery-rules`: prerequisites for adopting shared repository delivery policy.

### Modified Capabilities

None.

## Impact

Only the caller subscription, its test, and the managed instruction files change. Permissions, required check names, app behavior, and build behavior are unaffected.
