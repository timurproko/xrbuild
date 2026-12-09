# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- control-panel's tests run in four jobs named Node tests (control-panel i/4), fail-fast off, each test file in exactly one shard.
- CI required fails when the control-panel shard matrix failed, was cancelled, was skipped or is missing while Node tests is selected.
- Node tests runs every other package's tests and no longer runs the embedded suite.
- Embedded public boundaries is selected for every path that selects Node tests, plus native/host.
- update-publication's 66 cases run from three files, one per layout, with the case body unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ci-faster",
  "sourcePr": 164,
  "archive": "openspec/changes/archive/2026-12-09-ci-faster/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-ci-faster/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "2e516239556cce6c01023d1e4aad41d292369fa5",
  "acceptanceScenarios": [
    "control-panel's tests run in four jobs named Node tests (control-panel i/4), fail-fast off, each test file in exactly one shard.",
    "CI required fails when the control-panel shard matrix failed, was cancelled, was skipped or is missing while Node tests is selected.",
    "Node tests runs every other package's tests and no longer runs the embedded suite.",
    "Embedded public boundaries is selected for every path that selects Node tests, plus native/host.",
    "update-publication's 66 cases run from three files, one per layout, with the case body unchanged."
  ],
  "archiveDigest": "f108d0626138f0173ffead7ba79678851089c196cdaca543b2e3663d7661517e",
  "specDigest": "5d26a1f1211b8bafdadf1a4d327ffe9f7cd72c1b66c13f43e5154e91ca81ae27",
  "tasksDigest": "50719a22e0c0ed4ba66b402f14073c55cf9003bb898a4d9599ce27425b5f029a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
