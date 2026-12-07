# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The host contains none of the former compatibility names and loads only app_ plugin files with app_ exports.
- Build rejects any build-tool name in the host or a plugin DLL, with the same rule as source export and no warning path.
- Source export no longer renames xrb_ plugin files; a plugin with former names fails verification.
- A native source export of the core sample project with the rnd4 tracker passes verify source and writes a ZIP whose host and tracker DLL are clean.
- A Desktop build of the core sample project with the tracker passes verification and its job output has no warning or deprecated-name line.
- The hand-mesh runtime receipt is .app-hand-mesh-runtime.json; runtimes prepared before this must be prepared again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "neutral-names-export",
  "sourcePr": 143,
  "archive": "openspec/changes/archive/2026-12-07-neutral-names-export/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-07-neutral-names-export/acceptance.md",
  "finalizedDate": "2026-12-07",
  "specBaseSha": "468a3b2aff192a3712eb33cf4532ba233542dd23",
  "acceptanceScenarios": [
    "The host contains none of the former compatibility names and loads only app_ plugin files with app_ exports.",
    "Build rejects any build-tool name in the host or a plugin DLL, with the same rule as source export and no warning path.",
    "Source export no longer renames xrb_ plugin files; a plugin with former names fails verification.",
    "A native source export of the core sample project with the rnd4 tracker passes verify source and writes a ZIP whose host and tracker DLL are clean.",
    "A Desktop build of the core sample project with the tracker passes verification and its job output has no warning or deprecated-name line.",
    "The hand-mesh runtime receipt is .app-hand-mesh-runtime.json; runtimes prepared before this must be prepared again."
  ],
  "archiveDigest": "96bb8c4a92c80e987ee6558defae30b3a7818725267b7e8b9464aa058349e5f8",
  "specDigest": "1a76fdfde0a5abac460d91839c162bbc9eb16f0e0a41b914555484b7c6b1f137",
  "tasksDigest": "de486488653a4f68d70283e76e89b244decce6c055d4150f3765774c7c0ccd8c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
