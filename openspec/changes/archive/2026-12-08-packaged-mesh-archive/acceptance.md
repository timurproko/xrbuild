# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A target declaring `meshArchive` version 1 gets `runtime/hand-mesh/runtime.zip` and a `mesh.json` with its SHA-256 instead of the loose runtime.
- The same mesh closure always produces a byte-identical archive, and Build refuses over 32,768 members or 4 GiB with the limit named.
- The verify gate checks every archive member for inventory hash, build-tool names and reviewed vendor paths as the loose file.
- The host unpacks a hard-linked archive install into a single-link private copy, verifies it and reaches Ready from the copy.
- Unpack and copy verification fill the page loading bar with step `runtime` while Verifying; failures clear it.
- A changed, malformed or incomplete archive, an extra install file, low disk space or a cancelled unpack publishes no copy.
- Later starts reuse the verified copy without reading the archive; loose-file packages run exactly as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "packaged-mesh-archive",
  "sourcePr": 150,
  "archive": "openspec/changes/archive/2026-12-08-packaged-mesh-archive/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-packaged-mesh-archive/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "52509f43e049ce0faf81776aeea7b9a65fa1a3c4",
  "acceptanceScenarios": [
    "A target declaring `meshArchive` version 1 gets `runtime/hand-mesh/runtime.zip` and a `mesh.json` with its SHA-256 instead of the loose runtime.",
    "The same mesh closure always produces a byte-identical archive, and Build refuses over 32,768 members or 4 GiB with the limit named.",
    "The verify gate checks every archive member for inventory hash, build-tool names and reviewed vendor paths as the loose file.",
    "The host unpacks a hard-linked archive install into a single-link private copy, verifies it and reaches Ready from the copy.",
    "Unpack and copy verification fill the page loading bar with step `runtime` while Verifying; failures clear it.",
    "A changed, malformed or incomplete archive, an extra install file, low disk space or a cancelled unpack publishes no copy.",
    "Later starts reuse the verified copy without reading the archive; loose-file packages run exactly as before."
  ],
  "archiveDigest": "1c71da373f367ec3a5087a995112be98089f3e622233830c107f36efcdb5a08f",
  "specDigest": "89d465c73ebd20942d2c83a2b2316c50ba2d24f75718e9ab10598da12f6bfdb0",
  "tasksDigest": "75f0f5186926649bd719890ffd0a9c2ab0b8da02cc341eab97592511e8009424",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
