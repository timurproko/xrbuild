# Proposal

## Why

Reviewed supplier-path exceptions currently exclude independently pinned single-file dependencies, forcing consumers toward unnecessarily broad directory aliases. Review IDs also impose a narrower spelling rule than dependency declarations, rejecting versioned IDs containing dots.

## What Changes

- Admit independently locked `file` dependencies through candidate generation, payload selection, review resolution and existing delivery gates, without directory aliases or sibling discovery.
- Bind single-file reviews to the exact declared destination and its own SHA-256 lock entry; preserve every existing finding, provenance and protected-content check.
- Align review/dependency identity handling with the actual dependency declaration and lock contract, including dotted IDs, without granting authority to undeclared identities.
- Document the exact single-file mapping and add real Build-staging regressions for valid and rejected cases, including independently pinned redistributable runtime libraries copied into two loader locations.
- Require one review record per exact destination when reusing one supplier pin; investigate common-component backstop false positives without weakening scalar-identity protection, retaining the current backstop if safety cannot be established.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: Explicitly support exact independently pinned single-file supplier reviews and dependency-contract-compatible identities while retaining fail-closed delivery.

## Impact

Control-panel supplier review generator/resolver, plugin payload resolution, existing Build/native-source review consumers, focused tests and `docs/vendor-path-reviews.md`. No private plugin data, dependency fetching expansion, new waiver kind, gate relaxation or desktop target permission is introduced.
