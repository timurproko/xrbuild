## 1. Last good copy

- [x] 1.1 Keep naming the last complete generation when a rebuild fails,
- [x] 1.2 List and load plugins from that copy while components are out of date, rebuilding, failed or cancelled
- [x] 1.3 Show a new copy in one step, with no empty list during the swap

## 2. Safety kept

- [x] 2.1 Keep Build, Publish and Run waiting for a fresh rebuild, and every integrity check on the copy

## 3. Tests

- [x] 3.1 Cover changed sources, running, failed and cancelled rebuilds, restart with and without a copy, and a plugin that fails to load beside a healthy one
- [ ] 3.2 Cover what 3.1 does not, through the real routes and restart: the swap itself, completed automatic recovery (cold and warm), a ready restart deferred by activity and rechecked at admission, public platform, settings and status values across a swap commit, real Build, Publish and Run admission, a failed swap followed by a rescan, and a Headset status read in flight during a swap. Covered so far: a deferred ready restart overtaken by source edits, a plugin that loads in the old copy and fails only in the replacement, beside a healthy one, across the degraded swap and a rescan, and a Headset read in flight while a newer generation completes. Still open: completed cold and warm recovery with a real Update handoff, public platform/settings/status over HTTP across the commit, real Build, Publish and Run admission routes, keeper job forwarding, and saves crossing the commit
