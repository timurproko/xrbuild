# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Source ZIPs contain only selected app packages, pinned registry dependencies, launchers and optional native payloads.
- Source trees expose a frozen root, file hashes and membership/content fingerprint for read-only target consumption.
- Leak and completeness findings leave existing outputs untouched and name the offending staged paths.
- Windows launchers select browser or native mode; shell launchers provide browser mode without the panel.
- The gear menu preserves Open JSON and runs Export as a logged job that opens its output folder.
- Native branding has no exception; legacy branded binaries are refused until genuinely neutral payloads are supplied.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "source-export",
  "sourcePr": 80,
  "archive": "openspec/changes/archive/2026-11-29-source-export/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-source-export/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "32b4b44f164023e148835ac9ce0de32be1281062",
  "acceptanceScenarios": [
    "Source ZIPs contain only selected app packages, pinned registry dependencies, launchers and optional native payloads.",
    "Source trees expose a frozen root, file hashes and membership/content fingerprint for read-only target consumption.",
    "Leak and completeness findings leave existing outputs untouched and name the offending staged paths.",
    "Windows launchers select browser or native mode; shell launchers provide browser mode without the panel.",
    "The gear menu preserves Open JSON and runs Export as a logged job that opens its output folder.",
    "Native branding has no exception; legacy branded binaries are refused until genuinely neutral payloads are supplied."
  ],
  "archiveDigest": "f8b331899a7088b85e727939430dc4280af9c747a4408b5c88f6b61f301b8f81",
  "specDigest": "8574d406e28f1daea46712c4a0c378c40d14eb089fbbbd4b9cd06a9366d9956e",
  "tasksDigest": "bd056f3e539764af4e14c23d49c5e892c55bfc24e155999a4f451334566944fc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
