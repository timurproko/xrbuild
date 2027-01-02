# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A change under a folder that a test reads runs that test in the pull request's first run.
- A folder-listing test without a reads entry fails the plan before any test runs.
- A change under a folder read only by a cheap test no longer runs the whole Node tests job.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ci-folder-reads",
  "sourcePr": 932,
  "archive": "openspec/changes/archive/2027-01-02-ci-folder-reads/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-ci-folder-reads/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "74d12e90ca927e25a5e93fced64ef30222c9b987",
  "acceptanceScenarios": [
    "A change under a folder that a test reads runs that test in the pull request's first run.",
    "A folder-listing test without a reads entry fails the plan before any test runs.",
    "A change under a folder read only by a cheap test no longer runs the whole Node tests job."
  ],
  "archiveDigest": "e238aaf3ef159bf778d742944eba872691e80e7fe7b2ca7312f41696a5559c55",
  "specDigest": "054f634c1181acefd64b0e59c5199ca9799d8a17d53341ea5d06d518e7e457d5",
  "tasksDigest": "7ee41625b8512af2cee98cdc676adab8203e11efe3b95265c88c18f72d6a8c67",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
