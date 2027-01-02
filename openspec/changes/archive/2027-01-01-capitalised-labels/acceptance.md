# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Every label a person reads starts with a capital letter, while ids, file names and units keep their spelling.
- Running is green in Jobs, and each state reads one word wherever it is shown.
- Output, Report and Details open with the same chevron, size and colour.
- Debug Tests Prerequisites badges end where the Tests and Results badges end.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "capitalised-labels",
  "sourcePr": 899,
  "archive": "openspec/changes/archive/2027-01-01-capitalised-labels/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-capitalised-labels/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "4e6fb650d8a1c8e71f7b6588196d515bac239628",
  "acceptanceScenarios": [
    "Every label a person reads starts with a capital letter, while ids, file names and units keep their spelling.",
    "Running is green in Jobs, and each state reads one word wherever it is shown.",
    "Output, Report and Details open with the same chevron, size and colour.",
    "Debug Tests Prerequisites badges end where the Tests and Results badges end."
  ],
  "archiveDigest": "26692b1a34b8fc472197d3c0b331787fe9197910e2f4038328e053bfd30b71b4",
  "specDigest": "aac3a0c9813bc1d2bc71e5b26d4ef767a5ee1a7ce989976277e7b8a2801ea8c7",
  "tasksDigest": "e9bf2676666f5eba9e45f2c0230e8bad185952c7c265d0c087d065f421d108d7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
