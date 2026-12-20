## 1. Warm handoff

- [x] 1.1 Prepare replacement workers without creating their plugin services.
- [x] 1.2 Keep the public loopback port and forward HTTP, event streams and WebSocket upgrades.
- [x] 1.3 Drain admitted work and transfer exclusive services only after the old worker releases them.
- [x] 1.4 Retain the old worker and report a replacement preparation failure.
- [x] 1.5 Preserve startup recovery, snapshot identity and Quit behavior.
- [x] 1.6 Measure the switch gap in the Rebuild benchmark.
- [x] 1.7 Verify the completed handoff and affected launch paths.
