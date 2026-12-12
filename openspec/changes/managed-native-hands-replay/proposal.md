# Proposal

## Why

The shared managed-native lane now delivers mouse replay, but running apps still cannot consume a recorded hands track through their normal hand pipeline. Add that single outcome using the existing hand source and shared fail-open cleanup, before the separate mixed mouse-and-hands transport delivery.

## What Changes

- Register `hands/provider-hands-v1/raw` only for an authorized managed app with Hand selected and a matching implemented runtime adapter; stereo remains supported.
- Reuse shared processing, silent causal seek reconstruction, input time, interaction re-arm and mesh seams; fence live observations without changing acquisition.
- Negotiate an additive next-unconsumed input frontier so managed sampling cannot overtake the next observation; preserve standalone Hands and the strict shared source check.
- Extend the existing lane interruption/receipt table to hands, including runtime cleanup and fresh-live return after every unverified ending.
- Admit one representable hands track through the existing v3 writer/sole-reader/backend fixture, still refusing mixed supported kinds.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `recorded-input`: managed hands delivery, shared bounded fail-open hand cleanup, ordered frontier negotiation and single-hand-track projection.
- `app-runtime`: automatic managed hands binding, live fencing and reuse of the current hand processing and contact seams.

## Impact

Native host lane/registration and CEF fixtures; runtime native bridge, hand ingress binding and focused unit tests; broker optional consumer fields; recorder normalization and owner tests; reviewed prerequisite-producer fingerprint and recorded-input documentation. No new UI, keyboard delivery, mixed-kind transport, alternate reader, hardware startup or standalone Hands behavior change.
