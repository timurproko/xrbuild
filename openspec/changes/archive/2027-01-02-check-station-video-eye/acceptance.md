# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A matching left-eye frame passes, a matching right-eye frame fails, and an unclear or unread marker leaves eye identity Incomplete.
- The marker stays out of ordinary app runs and packages; size, codec, cadence and seek are checked independently.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "check-station-video-eye",
  "sourcePr": 952,
  "archive": "openspec/changes/archive/2027-01-02-check-station-video-eye/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-check-station-video-eye/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "5aa1aac427001ef0aad42227cfa8ef9502a0a99e",
  "acceptanceScenarios": [
    "A matching left-eye frame passes, a matching right-eye frame fails, and an unclear or unread marker leaves eye identity Incomplete.",
    "The marker stays out of ordinary app runs and packages; size, codec, cadence and seek are checked independently."
  ],
  "archiveDigest": "166ebbef82736548de2d4c09d43057bc2d139ff6a33d76f41f50b2832f66549f",
  "specDigest": "9bbf70d40a78d8768e2e923f95c384e411ea88d6c49198f2b6181ea8cfe4cb2f",
  "tasksDigest": "afe8c55a02ffe81a1cae03b2ea02b61d43c4540c2bc8c936fc0c92e98c82b454",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
