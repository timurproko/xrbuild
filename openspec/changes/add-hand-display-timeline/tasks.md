## 1. Compositor and presentation timing

- [ ] 1.1 Qualify exact compositor-token propagation through the pinned CEF's accelerated capture path and add the run-gated draw/paint join; resolve any dependency-provisioning decision before changing shipped defaults.
- [ ] 1.2 Associate shared-texture copy submission, nonblocking observed GPU completion, Present results and supported DXGI sync with exact IDs and generations.
- [ ] 1.3 Add focused accelerated OSR and presenter checks for coalesced draws, reused images, failed operations, missing tokens and unsupported or disjoint timing.

## 2. Hand production and sampled-pose timing

- [ ] 2.1 Add an optional provider timing interface for camera arrival, frame sets and inference; connect set IDs to the existing before-drop callback sequence and propagate the actual live publication ID across the channel.
- [ ] 2.2 Record actual page admission, sampled input dependencies and target time on the same draw identity, with checked page/QPC clocks and source/document retirement.
- [ ] 2.3 Add focused native and runtime tests with a public two-camera timing fixture, latest-wins gaps, empty observations, held/interpolated sample provenance, old providers and retired sources/documents.

## 3. Bounded panel capture and export

- [ ] 3.1 Wire explicit per-run opt-in, bounded start/finish and local download to the owning managed native run and Debug surface, leaving other launches and packages unchanged.
- [ ] 3.2 Bound all capture/transport/join paths; report drops, unavailable stages and incomplete tails independently of record capacity. Export only the checked timing schema and summarize rates and p50/p95 ages and gaps.
- [ ] 3.3 Add focused default-off, bounds/drop, ownership and export/summary tests; document operation, scope and interpretation in Debug docs.
- [ ] 3.4 Run and record identical-workload off/on A/A overhead and end-to-end accelerated correlation checks in the isolated public workload; document any remaining unavailable evidence and stop any disposable instances.
