## 1. Last good copy

- [x] 1.1 Keep naming the last complete generation when a rebuild fails,
- [x] 1.2 List and load plugins from that copy while components are out of date, rebuilding, failed or cancelled
- [x] 1.3 Show a new copy in one step, with no empty list during the swap

## 2. Safety kept

- [x] 2.1 Keep Build, Publish and Run waiting for a fresh rebuild, and every integrity check on the copy

## 3. Tests

- [x] 3.1 Cover changed sources, running, failed and cancelled rebuilds, restart with and without a copy, and a plugin that fails to load beside a healthy one
- [x] 3.2 Cover what 3.1 does not, through the real routes and restart, in `service-artifacts.test.ts`, `rebuild-components.test.ts` and `headset-run.test.ts`: (a) a ready restart held back by a real running job, rechecked after source edits and then not taken; (b) a Rebuild that leaves newer panel code, finished while a real job runs, owes its restart and takes it by its own retry once the job ends; (c) a deferred ready restart overtaken by source edits; (d) completed cold recovery that lists the rebuilt plugins; (e) a warm replacement with no usable copy, started from a finished Update job, that rebuilds and hands over with a second restart request; (f) keeper recovery forwarded to the rebuild it starts; (g) a plugin that loads in the old copy and fails only in the replacement, beside a healthy one, across the degraded swap and a rescan; (h) Plugins list, platforms, names and settings over HTTP before, in the middle of and after a held swap, with a save admitted before the commit refused after it; (i) the real Build, Publish and Run routes asked for during a held Rebuild: Build and Publish refused, Run waiting and then starting once, no plugin code of the old copy called; (k) a failed scan followed by a scan of the same sources, also while out of date, lists the very instances that stayed loaded, so a shutdown still closes the originals; (m) the cold and warm recovery tests end on the verified copy the panel's own Rebuild job left, and the replacement panel started on it lists ready plugins and starts no rebuild; (n) a save already past its arrival check and held at the write lock is refused with 409, and stores nothing, when a swap commits other fields meanwhile; (l) Publish refused on the real route while out of date with no rebuild running; (j) the Headset device poll through `GET /api/headset/device` with the stand-in adb: a poll in flight at the commit keeps the last verified runtime only for the same adb device. Not covered: the Wi-Fi transport session and the real Headset packager plugin, whose runtime callback the poll test stands in for.
