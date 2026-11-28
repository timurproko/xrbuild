# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Package targets receive a verified neutral tree containing only the built app, host runtime and selected provider payloads.
- Version 2 plugin payloads resolve pinned runtime libraries, models and configuration; older inventories warn during migration.
- Missing imports, changed or undeclared files, author paths and non-exempt branding stop delivery before target output.
- Desktop formats verified inventories, preserves existing package versions and includes a hand provider dependency fixture.
- Target filesystem boundaries reject external reads and input writes while keeping unrelated panel jobs isolated.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-build-pipeline",
  "sourcePr": 78,
  "archive": "openspec/changes/archive/2026-11-28-app-build-pipeline/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-28-app-build-pipeline/acceptance.md",
  "finalizedDate": "2026-11-28",
  "specBaseSha": "529875ad5a1752ad3b01858e5406313fd52f3fb5",
  "acceptanceScenarios": [
    "Package targets receive a verified neutral tree containing only the built app, host runtime and selected provider payloads.",
    "Version 2 plugin payloads resolve pinned runtime libraries, models and configuration; older inventories warn during migration.",
    "Missing imports, changed or undeclared files, author paths and non-exempt branding stop delivery before target output.",
    "Desktop formats verified inventories, preserves existing package versions and includes a hand provider dependency fixture.",
    "Target filesystem boundaries reject external reads and input writes while keeping unrelated panel jobs isolated."
  ],
  "archiveDigest": "799127e9e1f9082055c8503e7afa4f220de6fe5d72bd26c4a38b5d5c29e276ee",
  "specDigest": "45b744086ed177273cd8e47a854094d26047eb4d27641a3e0be117c8251dc90c",
  "tasksDigest": "3d5a5c2a7b532d2e2b5b0034ad8e65e527155e2ed180ff26b3439a8fdcf9b212",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
