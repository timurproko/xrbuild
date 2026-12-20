## 1. Warm handoff

- [x] Prepare replacement workers without creating their plugin services.
- [x] Keep the public loopback port and forward HTTP, event streams and WebSocket upgrades.
- [x] Drain admitted work and transfer exclusive services only after the old worker releases them.
- [x] Retain the old worker and report a replacement preparation failure.
- [x] Preserve startup recovery, snapshot identity and Quit behavior.
- [x] Measure the switch gap in the Rebuild benchmark.
- [x] Verify the completed handoff and affected launch paths.
