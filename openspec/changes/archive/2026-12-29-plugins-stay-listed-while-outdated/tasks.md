## 1. Last good copy

- [x] 1.1 Keep naming the last complete generation when a rebuild fails,
- [x] 1.2 List and load plugins from that copy while components are out of date, rebuilding, failed or cancelled
- [x] 1.3 Show a new copy in one step, with no empty list during the swap

## 2. Safety kept

- [x] 2.1 Keep Build, Publish and Run waiting for a fresh rebuild, and every integrity check on the copy

## 3. Tests

- [x] 3.1 Cover changed sources, running, failed and cancelled rebuilds, restart with and without a copy, and a plugin that fails to load beside a healthy one
- [ ] 3.2 Cover what 3.1 does not, through the real routes and restart: the swap itself, completed automatic recovery (cold and warm), a ready restart deferred by activity and rechecked at admission, public platform, settings and status values across a swap commit, real Build, Publish and Run admission, a failed swap followed by a rescan, and a Headset status read in flight during a swap. Covered: a ready restart held back by a real running job, rechecked after source edits and then not taken; a ready restart deferred by activity and overtaken by edits; completed cold recovery that lists the rebuilt plugins; a warm replacement with no usable copy that rebuilds and hands over with one restart; keeper recovery forwarded to the rebuild it starts; a plugin that loads in the old copy and fails only in the replacement, beside a healthy one, across the degraded swap and a rescan; a Headset read in flight while a newer generation completes; Plugins version, fields, revision and status read in process through a held swap, then a save made from the old fields refused after the commit. Still open: real Build and Publish routes and the Run route admitting during a rebuild (admission is asserted through its checks only), and the delayed ADB read through the real Headset packager with two same-model devices
