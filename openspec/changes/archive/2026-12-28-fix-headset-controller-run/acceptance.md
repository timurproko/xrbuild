# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Controller-enabled headset runs expose their staged manifest and model files until Stop.
- Controller hit dots retain their existing size and colours without depth occlusion.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-headset-controller-run",
  "sourcePr": 599,
  "archive": "openspec/changes/archive/2026-12-28-fix-headset-controller-run/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-fix-headset-controller-run/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "afce83d71cdbfbfd0f1dceeb3868c81cf958c59a",
  "acceptanceScenarios": [
    "Controller-enabled headset runs expose their staged manifest and model files until Stop.",
    "Controller hit dots retain their existing size and colours without depth occlusion."
  ],
  "archiveDigest": "8ae211664e984da845f80a23b288d951c2640721e5d7222b0460320968b56b8d",
  "specDigest": "434f337a553393d2f9fc23d93cb89ff07e32931fe89ac4d5e8ec00cfc74831d1",
  "tasksDigest": "a8e6425db300ae280f09d09806fd76403e6a13c9ee309be9c3e1d0ecb69661f2",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
