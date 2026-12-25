## 1. Receipt fingerprint

- [x] 1.1 Fingerprint an app's build inputs, with launch-only manifest fields left out, and reuse file hashes while path, size and time are unchanged
- [x] 1.2 Record the fingerprint in the build receipt, with tests for a saved launch-only setting, a same-bytes rewrite, a source edit, componentLibraries and a package change

## 2. One check

- [x] 2.1 Use the fingerprint check in Run, preview, Build, Publish, export and Rebuild, and adopt a receipt without a fingerprint once

## 3. Install only what changed

- [x] 3.1 Install packages in an app Rebuild only when the package graph, a core copy or a local dependency changed

## 4. Native plugins

- [x] 4.1 Judge native plugin freshness by a source fingerprint recorded at build time, with a test for a rewrite with the same bytes and for an edit

## 5. Rebuild reason

- [x] 5.1 Name the file, setting or package files that changed in the rebuild reason
