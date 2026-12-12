## Why

The approved managed-playback umbrella (PR 178) needs a first independently reviewable slice on the merged common coordinator. Run/document authority and atomic per-kind adoption must exist before native ordered delivery or individual kind adapters can safely register.

## What Changes

- Pin shared semantics to revision 4 of `docs/recorded-input-contract.md`; reuse its coordinator, codecs, identities, activity exclusion and conformance fixtures.
- Add core-only managed run/document/Launcher-child registration, with exact native browser/main-frame/document fences and revocation on navigation, renderer loss and run retirement.
- Add a browser-safe serialized consumer gate that adopts the complete broker-selected track set, rolls back partial acquisition and produces role-separated applied receipts.
- Derive enabled kinds from core launch policy and support only from registered adapters, never host flags, URL claims or codec presence.
- Keep PR 178 unchanged. Slice B supplies the ordered native lane and connects these authority/gate seams; E/C/D supply actual kind sinks. This slice registers no production target and proves no native event/text delivery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `recorded-input`: managed consumer authority and atomic kind-set gate adoption.

## Impact

Core-only panel registration, native CEF lifecycle hooks/policy, runtime consumer and shared request/ACK types, focused synthetic tests and integration documentation. No recorder files/parser, hardware acquisition, UI, consent gate or input-policy changes.
