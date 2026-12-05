## 1. One preparation list

- [ ] 1.1 Define the preparation entry contract and an ordered registry with check and prepare per entry.
- [ ] 1.2 Register workspace packages, services, native host and plugins and prepared runtimes as entries.
- [ ] 1.3 Move the Rebuild needed notice, Rebuild and the Run and Build preflights onto the registry, with tests.

## 2. Plugin dependencies and prerequisites

- [ ] 2.1 Register plugin-declared dependencies and package prerequisites as entries that report size and source before downloading.
- [ ] 2.2 Check them before Build starts and prepare them through the plugin's declared preparation, with tests.

## 3. Location-independent receipts

- [ ] 3.1 Add the shared receipt reader and writer with root-relative paths and an input hash, reading version 1 receipts.
- [ ] 3.2 Move each receipt kind to the shared format, with tests that a copied workspace is ready when inputs match and stale when they do not.

## 4. Snapshot without kind-specific code

- [ ] 4.1 Remove the snapshot's rewrites of native receipts, prepared runtimes, saved paths and package metadata.
- [ ] 4.2 Prove a fresh snapshot reports the same readiness as its source workspace and becomes ready after one Rebuild, with tests.
