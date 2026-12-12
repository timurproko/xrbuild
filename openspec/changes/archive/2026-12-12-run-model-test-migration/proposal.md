# Proposal

## Why

Run behavior still has expensive browser combinations despite the pure models delivered by PR #191. Move that coverage to deterministic unit tables without losing page wiring or assertions.

## What Changes

- Re-express the archived 16 U suites' behavior and relevant P/M logic in existing pure model suites.
- Remove only cases whose consumer wiring and equivalent assertions are proven; retain genuine page checks and explicitly defer unwired decisions.
- Record every removed browser case's named replacement and comparable before/after counts and timings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is test-only coverage relocation for existing behavior; `skip_specs: true` applies.

## Impact

Implementation touches only `packages/control-panel/test/` and, if needed, package.json test scripts. No shipped modules, APIs, dependencies or CI workflow changes. Planning artifacts live in this change; the migration table belongs in the PR body. Coordinate overlapping tests with the parallel page migration rather than editing app.js or removing still-needed integration coverage.
