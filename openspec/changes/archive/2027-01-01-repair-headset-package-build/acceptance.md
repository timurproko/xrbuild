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
  "specBaseSha": "5546b8425a74718e6e234a6a379711d68a8735fe",
  "acceptanceScenarios": [
    "Headset Build accepts Run settings that differ from saved settings while detecting saved edits during the build.",
    "Packaging library installation does not independently require Rebuild before a Headset package request.",
    "Failed package job output is redacted and preserved in the Debug Test log and saved failure archive."
  ],
  "archiveDigest": "ccad14a45a7b6d21a9b39bee3584b5062fc7b9a6b1fdbacaaf68b7bd7bda16c3",
  "specDigest": "c3acedd5f23d6f71ef172efdd1255b53dee4edc8bf175e26e0c05655151c3f3f",
  "tasksDigest": "1125a5839df7adcec8c98a501813aba3044b12ff2ac40a20f9fee7e60ecad09e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
