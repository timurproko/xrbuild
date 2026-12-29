## 1. Last good copy

- [x] 1.1 Keep naming the last complete generation when a rebuild fails,
- [x] 1.2 List and load plugins from that copy while components are out of date, rebuilding, failed or cancelled
- [x] 1.3 Show a new copy in one step, with no empty list during the swap

## 2. Safety kept

- [x] 2.1 Keep Build, Publish and Run waiting for a fresh rebuild, and every integrity check on the copy

## 3. Tests

- [x] 3.1 Cover changed sources, running, failed and cancelled rebuilds, the swap, restart with and without a copy, and one broken plugin
- [ ] 3.2 Cover through the real routes and restart: completed automatic recovery (cold and warm), a ready restart deferred by activity and rechecked at admission, public platform, settings and status values across a swap commit, real Build, Publish and Run admission, a failed swap followed by a rescan, and a Headset status read in flight during a swap
