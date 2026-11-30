# Proposal

## Why

Existing recorded-hand replay measures fingertip jitter and display-time error, but cannot quantify whole-skeleton stability or recovery from short corrupt observations. An offline, repeatable comparison is needed before introducing a provider-independent skeleton corrector.

## What Changes

- Add a test-side stability benchmark beside `packages/sdk/test/replay.ts` and `tune.ts`, defaulting to the existing rig and touch recordings.
- Compare unchanged provider coordinates with today's SDK defaults (One Euro filtering and prediction), with an explicit pure frame/state correction seam for later variants.
- Measure existing second-difference still jitter and display-time lag error, all 20 bone-length coefficients of variation, speed-qualified joint-angle jumps, and recovery against clean recordings after seeded injected faults.
- Print a readable comparison table and versioned JSON carrying settings, units, coverage, fault schedules and per-variant results.
- Add focused metric/injection/adapter/output tests and document invocation and baseline interpretation.

## Capabilities

### New Capabilities

None. This is offline developer tooling, not a new runtime capability.

### Modified Capabilities

None. `skip_specs: true` explicitly records that production requirements, runtime hand behavior, protocol, plugin discovery and mesh processing are unchanged.

## Impact

Implementation is limited to SDK replay/test tooling and developer documentation; SDK compatibility imports already resolve to the standalone runtime implementation. Existing `.hands` fixtures are reused without rewriting them. No new dependency, device, server, model, native build or private workspace is required. No parallel corrector implementation or live pipeline integration is included.
