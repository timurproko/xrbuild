# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Core plans its changes with a recorded approval of the approved plan before code, as the shared policy describes.
- Small changes open as separate pull requests, and no batch pull request is selected.
- The shared delivery check reads recorded-approval and separate for core on the default branch.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "adopt-recorded-plan-approval",
  "sourcePr": 383,
  "archive": "openspec/changes/archive/2026-12-22-adopt-recorded-plan-approval/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-adopt-recorded-plan-approval/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "34a05f7de585260fc745726687d60b9f20712f8b",
  "acceptanceScenarios": [
    "Core plans its changes with a recorded approval of the approved plan before code, as the shared policy describes.",
    "Small changes open as separate pull requests, and no batch pull request is selected.",
    "The shared delivery check reads recorded-approval and separate for core on the default branch."
  ],
  "archiveDigest": "69547c14de3d27204bd317d7867f8e982b80b3ce1b1f26376d1e2fa79387aade",
  "specDigest": "f2dbe72158d2153ecbe5457eb5232d9c36d8b78a6d353f14b1ab0be8fcf4d75a",
  "tasksDigest": "3be5a7260e43422fa74e4760016d496614bce08e9c51a0930b019036fbc4e5a7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
