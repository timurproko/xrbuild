# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Headset Build accepts Run settings that differ from saved settings while detecting saved edits during the build.
- Packaging library installation does not independently require Rebuild before a Headset package request.
- Failed package job output is redacted and preserved in the Debug Test log and saved failure archive.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "repair-headset-package-build",
  "sourcePr": 892,
  "archive": "openspec/changes/archive/2027-01-01-repair-headset-package-build/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-repair-headset-package-build/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "d0c5aaf766a17c9864f5444921f206d3bbb2c347",
  "acceptanceScenarios": [
    "Headset Build accepts Run settings that differ from saved settings while detecting saved edits during the build.",
    "Packaging library installation does not independently require Rebuild before a Headset package request.",
    "Failed package job output is redacted and preserved in the Debug Test log and saved failure archive."
  ],
  "archiveDigest": "ccad14a45a7b6d21a9b39bee3584b5062fc7b9a6b1fdbacaaf68b7bd7bda16c3",
  "specDigest": "807385e6b53bc1b54827ad81f7a903fcd5db92786771d0f6c7f46d9428cc957a",
  "tasksDigest": "1125a5839df7adcec8c98a501813aba3044b12ff2ac40a20f9fee7e60ecad09e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
