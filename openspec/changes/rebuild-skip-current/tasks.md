## 1. Rebuild compiles native output only when it is outdated

- [x] 1.1 Drop `force` from the `host-rebuild` request so the `native` entry uses `nativeRebuildNeeded()`, and write the skipped line to the job log, with tests for current, outdated and missing output.
- [x] 1.2 Keep the restart-after-rebuild and working-copy refresh behaviour when the native step is skipped, with tests.

## 2. Rebuild all prepares everything from zero

- [x] 2.1 Accept `all` on `POST host/rebuild`, keep `force` for it and rebuild application components even when their fingerprint matches, with tests.
- [x] 2.2 Add Rebuild all to the app menu and the design gallery, sharing the Rebuild dialog, guards and cancel path.

## 3. An unchanged host output keeps its runtime

- [x] 3.1 Compare the compiled release folder's portable fingerprint with the current receipt and reuse the runtime when both it and the runtime's recorded output match, with tests for equal output, changed output and a damaged runtime.

## 4. Component installs share a package store per lock file

- [ ] 4.1 Place the store at `store-<lock key>` in the embedded state root for every `prepareEmbeddedSnapshot` caller, with the complete marker and offline install.
- [ ] 4.2 Remove the store and install online once when an offline install fails, with tests for a missing package and a damaged stored file.
- [ ] 4.3 List `store-*` folders in cache cleanup: keep the current one, offer the others, with tests.

## 5. Docs describe the new Rebuild

- [ ] 5.1 Run the rebuild benchmark before and after and record the five cases in `design.md`.
- [ ] 5.2 Update `docs/development.md` and the README's Rebuild description.
