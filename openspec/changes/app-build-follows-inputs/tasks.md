## 1. Build inputs fingerprint

- [x] 1.1 Fingerprint an app's build inputs, with launch-only manifest fields left out, and reuse file hashes while path, size and time are unchanged
- [x] 1.2 Record the fingerprint in the build receipt, adopt an older receipt once, and use the one check in Run, preview, Build, Publish, export and Rebuild
- [x] 1.3 Install packages in an app Rebuild only when the package graph, a core copy or a local dependency changed
- [x] 1.4 Judge native plugin freshness by a source fingerprint recorded at build time
- [x] 1.5 Name what changed in the rebuild reason
- [x] 1.6 Tests for a saved launch-only setting, a same-bytes rewrite, a source edit, componentLibraries, a package change, adoption, install gating and plugin content
