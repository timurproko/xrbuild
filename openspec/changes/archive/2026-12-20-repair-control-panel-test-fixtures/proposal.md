# Proposal

## Why

Running the control-panel browser journeys on Windows exposes tests that fail before reaching their intended assertion, tests that observe intermediate page states, and a workspace journey that exceeds its deadline. Leaving those failures unresolved prevents the required control-panel shards from exercising browser coverage reliably.

## What Changes

- Restore the existing Calibration, publication, console and shared panel journeys against real rendered states and their intended server boundaries.
- Keep every workspace-onboarding root and route covered without increasing the 60-second timeout.
- Exercise the real Launcher card against its declared build dependencies in a writable embedded test workspace.
- Account for the remaining confirmed Windows baseline failures and validate fixes at the layer that owns each failure.

## Capabilities

None. This change repairs tests for existing behavior. It does not change application behavior or introduce a new skip, retry policy, deadline or coverage removal.
