# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Name guard blocks on types, temporary-folder usage, file size and module boundaries even when the planner skips Node and Embedded.
- Node and Embedded are planned from their own test coverage, and the control-panel groups use no smoke list.
- New pull request runs still cancel older runs of the same branch, and the nightly still plans every job.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "adopt-short-ci-first-run",
  "sourcePr": 784,
  "archive": "openspec/changes/archive/2026-12-31-adopt-short-ci-first-run/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-adopt-short-ci-first-run/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "c7fb787415a204f4c353fa3966317559f1decd05",
  "acceptanceScenarios": [
    "Name guard blocks on types, temporary-folder usage, file size and module boundaries even when the planner skips Node and Embedded.",
    "Node and Embedded are planned from their own test coverage, and the control-panel groups use no smoke list.",
    "New pull request runs still cancel older runs of the same branch, and the nightly still plans every job."
  ],
  "archiveDigest": "6b6d94f42b94a1d507e9a10e9b1617790ba6f32ec66cf64ddf458728be8a58c1",
  "specDigest": "2c34d2d72215a76a63370f9e81a25d787ab1172a08477c00c5480d687afe8c44",
  "tasksDigest": "cb77939379a453bb8d267ff4c32865c4dd565bdc6315eca3df8bdd6dff446cf4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
