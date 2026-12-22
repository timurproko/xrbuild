# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Each control-panel test file runs once per ready pull request, in one of the four shards.
- Draft pull requests run no Chrome browser test except the producer pin, user-prerequisite and public-build checks.
- The set of test names run across all CI jobs loses none against the latest main run.
- The policy tests fail when a control-panel test file is named outside the shards, except the native lane and the two guards.
- The ci-build-gate capability describes one CI owner per control-panel test file.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "one-owner-per-test",
  "sourcePr": 410,
  "archive": "openspec/changes/archive/2026-12-22-one-owner-per-test/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-one-owner-per-test/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "ae7357405a5bcd1c818d9ca7987f749136b85707",
  "acceptanceScenarios": [
    "Each control-panel test file runs once per ready pull request, in one of the four shards.",
    "Draft pull requests run no Chrome browser test except the producer pin, user-prerequisite and public-build checks.",
    "The set of test names run across all CI jobs loses none against the latest main run.",
    "The policy tests fail when a control-panel test file is named outside the shards, except the native lane and the two guards.",
    "The ci-build-gate capability describes one CI owner per control-panel test file."
  ],
  "archiveDigest": "7d00f7e79e90c7ebbf85bc1f04f6349ad1f4f78d4d8548b7ffc02ac13134f63e",
  "specDigest": "4825468ef9d2f9b8a9857079ab43ced1d492466819089662368fc04936383d2d",
  "tasksDigest": "16cfea9fd6d7d323d3d45fc866d57e6761c0095ad2e01b5e9866bae07a8e61b6",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
