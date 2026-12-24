# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Station on Build and Browser on Run, the Runtime card shows Desktop's tabs from its first frame
- A Station or Desktop build packages the Desktop record's values, including the Debug overlay
- Choosing a platform on Run leaves Build's platform unchanged, and the reverse

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "build-owns-its-platform",
  "sourcePr": 448,
  "archive": "openspec/changes/archive/2026-12-23-build-owns-its-platform/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-build-owns-its-platform/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "53dd4f82979b24adb71325dd58f65e35e23cf69a",
  "acceptanceScenarios": [
    "With Station on Build and Browser on Run, the Runtime card shows Desktop's tabs from its first frame",
    "A Station or Desktop build packages the Desktop record's values, including the Debug overlay",
    "Choosing a platform on Run leaves Build's platform unchanged, and the reverse"
  ],
  "archiveDigest": "e93bfcb91ecc37997e4757c99a5d4afc2580e72997c157f74e8e1125c68887c4",
  "specDigest": "01b4c64faaa343d3db63c496bf4050482e3c6b61dff0745aa5059b833246233a",
  "tasksDigest": "ff365ce591196f3f0cf28ad76824cf897bc9e8a65f5dabd68702bdf82bcf391a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
