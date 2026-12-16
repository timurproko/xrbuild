## 1. Compositor and presentation timing

- [x] 1.1 Qualify compositor-token propagation; the pinned CEF capture metadata and trace do not expose the exact join, so the trace must mark draw-to-paint unavailable.
- [x] 1.2 Associate shared-texture copy submission, nonblocking observed GPU completion, Present results and supported DXGI sync with exact IDs and generations.
- [x] 1.3 Cover partial-image attribution and bounded native record loss with focused presenter-model checks; exercise supported accelerated timing separately in the public hosted run.

## 2. Hand production and sampled-pose timing

- [ ] 2.1 Add an optional provider timing interface for camera arrival, frame sets and inference; connect set IDs to the existing before-drop callback sequence and propagate the actual live publication ID across the channel.
- [ ] 2.2 Record actual page admission, sampled input dependencies and target time on the same draw identity, with checked page/QPC clocks and source/document retirement.
- [ ] 2.3 Add focused native and runtime tests with a public two-camera timing fixture, latest-wins gaps, empty observations, held and predicted sample anchors, direct prediction inputs and older filter state, old providers and retired sources/documents.

## 3. Bounded panel capture and export

- [ ] 3.1 Wire explicit per-run opt-in, bounded capture on launch until expiry or Stop and local download to the owning managed native run and Debug surface, leaving other launches and packages unchanged.
- [ ] 3.2 Bound all capture/transport/join paths; report drops, unavailable stages and incomplete tails independently of record capacity. Export only the checked timing schema and summarize rates and p50/p95 ages and gaps.
- [ ] 3.3 Add focused default-off, bounds/drop, ownership and export/summary tests; document operation, scope and interpretation in Debug docs.
- [ ] 3.4 Run and record identical-workload off/on A/A overhead and public hosted correlation checks for the supported stages in the isolated public workload; document any remaining unavailable evidence and stop any disposable instances.
