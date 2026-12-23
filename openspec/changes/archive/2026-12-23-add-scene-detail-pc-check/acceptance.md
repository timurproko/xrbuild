# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Typing 8 runs Ascendis at High, Medium and Low for 40 s each with nothing switched by hand and its saved Scene detail unchanged.
- The log gives page fps, hand fps, hand delay and GPU load per level and a verdict naming how much each level sped hands up.
- An app without a sceneDetail App setting ends the check with a message naming Ascendis, and the check starts and switches nothing.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-scene-detail-pc-check",
  "sourcePr": 437,
  "archive": "openspec/changes/archive/2026-12-23-add-scene-detail-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-add-scene-detail-pc-check/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "2e93306b2b9a618b0399c03bf1066c1442d57d0d",
  "acceptanceScenarios": [
    "Typing 8 runs Ascendis at High, Medium and Low for 40 s each with nothing switched by hand and its saved Scene detail unchanged.",
    "The log gives page fps, hand fps, hand delay and GPU load per level and a verdict naming how much each level sped hands up.",
    "An app without a sceneDetail App setting ends the check with a message naming Ascendis, and the check starts and switches nothing."
  ],
  "archiveDigest": "5d8fb6b21f008523854edf302fd48e90e5e0ef6e8bfc7cd76d3d4d3e73e937d8",
  "specDigest": "aa253f926507304646949ffaebb67058d0a5d33834709a3824d4cb8342afcde7",
  "tasksDigest": "46a11e322e297e9c9a266651d7bdb11fdbda6118a33c587aa38d98945e4deefd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
