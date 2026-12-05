## 1. One preparation list

- [x] 1.1 Define the preparation entry contract and an ordered registry with check and prepare per entry.
- [ ] 1.2 Register workspace packages, services, native host and plugins, prepared runtimes and plugin dependencies as entries.
- [x] 1.3 Move the Rebuild needed notice, Rebuild and the Run and Build preflights onto the registry, with tests.

## 2. Location-independent receipts

- [ ] 2.1 Add the shared receipt reader and writer with root-relative paths and an input hash, reading version 1 receipts.
- [ ] 2.2 Move each receipt kind to the shared format, with tests that a copied workspace is ready when inputs match and stale when they do not.

## 3. Snapshot without kind-specific code

- [ ] 3.1 Remove the snapshot's rewrites of native receipts, prepared runtimes, saved paths and package metadata.
- [ ] 3.2 Prove a fresh snapshot reports the same readiness as its source workspace and becomes ready after one Rebuild, with tests.
