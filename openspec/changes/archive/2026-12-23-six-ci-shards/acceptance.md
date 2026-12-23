# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Each control-panel test file runs once per ready pull request, in one of the six shards.
- The six shards run the same test results as the four shards on the same base.
- The slowest shard takes less time than the slowest of the four shards on main.
- CI required passes on the pushed head.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "six-ci-shards",
  "sourcePr": 420,
  "archive": "openspec/changes/archive/2026-12-23-six-ci-shards/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-six-ci-shards/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "8813658b7baf0cace74e7b756a782dceb0c466d5",
  "acceptanceScenarios": [
    "Each control-panel test file runs once per ready pull request, in one of the six shards.",
    "The six shards run the same test results as the four shards on the same base.",
    "The slowest shard takes less time than the slowest of the four shards on main.",
    "CI required passes on the pushed head."
  ],
  "archiveDigest": "754b7a8d663d797f7b73e0d493e1c3911ca22cc7a2b124b9e36172a86f4760d0",
  "specDigest": "964f80acb9ad2cd24c67b6ac91864ef1e97ebf6f077b12710c93c60b5a7a9a0a",
  "tasksDigest": "eeb04f8757a4c0979d7d5561dee2b472f877d352931753a28aceeecaf2aef83d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
