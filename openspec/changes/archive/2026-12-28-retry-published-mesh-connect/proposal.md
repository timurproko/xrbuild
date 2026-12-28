## Why

A published Desktop app can stay skeleton-only when its selected local mesh handles the first connect but its reply misses the SDK's two-second deadline. The SDK already tries the same epoch again, but the native bridge and packaged gateway treat the retry as a second consumer, and the startup handshake can lose its worker to the active-consumer watchdog before a retry arrives.

## What changes

- Let the same admitted document retry its unfinished mesh negotiation with a fresh request sequence and the same epoch, without adding a consumer.
- Treat a native connect deadline as a missing reply, not as a refusal from the gateway.
- Keep negotiation within the existing initial-consumer budget and retain the active-consumer watchdog once the bridge starts receiving valid frames.
- Keep the exact document, route, epoch and sequence fences, and leave loopback, skeleton input and mesh processing unchanged.

## Capabilities

### Modified Capabilities

- `hand-postprocessing`: A published mesh retry can complete an unfinished negotiation for the same document and epoch; replays and attempts to attach another consumer still fail.

## Impact

Published Desktop packages and the SDK page transport, the hand mesh protocol documentation, and the packaged CEF fixture. The audited host producer fingerprint moves with the native changes; the prerequisite admission policy, build recipe and dependency pins do not change. No device, plugin install, production publication or public HTTPS probe is needed to exercise the fix.
