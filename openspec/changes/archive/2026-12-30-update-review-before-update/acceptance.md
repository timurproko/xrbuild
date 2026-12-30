# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The dialog lists Core then Workspace changes with number, name and folded details, and offers one primary Update.
- The corner close and Escape close the review without starting a job or changing a checkout.
- A commit merged after the review is not applied and is named in the update log.
- Nothing new offers only Close, and a failed read offers a primary Retry.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-review-before-update",
  "sourcePr": 697,
  "archive": "openspec/changes/archive/2026-12-30-update-review-before-update/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-update-review-before-update/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "e5217aedf34b54501a038adcd467bb2819476251",
  "acceptanceScenarios": [
    "The dialog lists Core then Workspace changes with number, name and folded details, and offers one primary Update.",
    "The corner close and Escape close the review without starting a job or changing a checkout.",
    "A commit merged after the review is not applied and is named in the update log.",
    "Nothing new offers only Close, and a failed read offers a primary Retry."
  ],
  "archiveDigest": "dab4524c8885d836dbbbcd2224269e59b749d44250f4aa4052f506818f57f127",
  "specDigest": "f37329b8cea27eaf5618212220973d015bbf42eae8ae556562d5a2b1e8feefc9",
  "tasksDigest": "d6b59d90308c9491b486ec04f8bc0b0035e9de6bc0bd476fd310fcaeca1d415e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
