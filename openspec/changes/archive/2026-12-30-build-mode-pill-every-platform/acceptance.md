# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Switching Run, Build or Publish by pointer or keyboard eases the app card with the same transition as the Runtime card's tabs.
- Rapid tab switches end at the last tab's natural height, and reduced motion switches without in-between heights.
- Desktop, Station and Headset Build show the package mode dropdown with Embedded first and Published second.
- Saved choices keep their meaning without migration, and each platform keeps its own choice when another changes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "build-mode-pill-every-platform",
  "sourcePr": 695,
  "archive": "openspec/changes/archive/2026-12-30-build-mode-pill-every-platform/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-build-mode-pill-every-platform/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "03c1c4c9290530670d6eed63d664741a0b37da97",
  "acceptanceScenarios": [
    "Switching Run, Build or Publish by pointer or keyboard eases the app card with the same transition as the Runtime card's tabs.",
    "Rapid tab switches end at the last tab's natural height, and reduced motion switches without in-between heights.",
    "Desktop, Station and Headset Build show the package mode dropdown with Embedded first and Published second.",
    "Saved choices keep their meaning without migration, and each platform keeps its own choice when another changes."
  ],
  "archiveDigest": "480f6fe7c8789ae12f1939e16f69a4f4e19599661b5abc692bceba75280b6ab2",
  "specDigest": "df1b25823f45c1f06d801e0fa0a0bfb6ce34c58027ac03dba178b29d6b680646",
  "tasksDigest": "7eb7aac511d7c18f5b3700add8ad7185cb716ac717b245542b213c02620d958b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
