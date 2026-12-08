## 1. Reproducible stored mesh archive at Build

- [x] 1.1 Add a stored, fixed-time, sorted mode to the ZIP writer with the zip-stored-v1 limits and tests for reproducibility.
- [x] 1.2 Check in a small writer-made fixture archive and a test that the writer reproduces it byte for byte.

## 2. Packager opt-in staging

- [x] 2.1 Accept `meshArchive: { version: 1 }` on a target, refuse other versions, and pass the choice to staging.
- [x] 2.2 Stage `runtime.zip` and a manifest with the archive block instead of the loose tree for opted-in targets.

## 3. Gates read archive members

- [x] 3.1 Let the verify gate read stored members as the files they replace for inventory, leak gate and vendor reviews.
- [x] 3.2 Test that a reserved name planted in a mesh member is refused in archive mode.

## 4. Host unpacks the archive into the private verified copy

- [ ] 4.1 Validate the manifest archive block and require exactly the manifest and archive in the install's hand-mesh folder.
- [ ] 4.2 Read and check the stored archive layout and unpack it in one hashing pass into the private copy work folder.
- [ ] 4.3 Check free disk space first, report unpack and verification progress, and keep reuse, repair, retirement and logging.

## 5. Native archive tests

- [ ] 5.1 Cover Ready from a hard-linked archive install, reuse without reading the archive, repair and every refusal case.
- [ ] 5.2 Unpack the writer-made fixture and keep the loose single-link and hard-linked install tests passing.

## 6. Documentation and producer pin

- [ ] 6.1 Document the archive format, host behaviour and the packager contract in the mesh and packager docs.
- [ ] 6.2 Re-pin `REVIEWED_PREREQUISITE_PRODUCER` and run its test.
