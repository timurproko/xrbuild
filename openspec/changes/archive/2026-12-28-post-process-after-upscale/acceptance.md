# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Post-processing registered with the runtime always runs after Upscale, at output resolution.
- Film grain at Upscale 50% shows single-pixel variation and none without a request.
- Direct draws add no post-processing and appliedIn(eye) reports false for them.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "post-process-after-upscale",
  "sourcePr": 591,
  "archive": "openspec/changes/archive/2026-12-28-post-process-after-upscale/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-post-process-after-upscale/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "e33d440f9324e15db9efebfe5f311c182280e227",
  "acceptanceScenarios": [
    "Post-processing registered with the runtime always runs after Upscale, at output resolution.",
    "Film grain at Upscale 50% shows single-pixel variation and none without a request.",
    "Direct draws add no post-processing and appliedIn(eye) reports false for them."
  ],
  "archiveDigest": "6d370497023372ccc8147727c1614ccbac3f854eadeaa64c3df399e44534ac20",
  "specDigest": "58b0bce58a8d7c04a7311c51aa292ee0c9c929706f5f5818112a885a258f9b0a",
  "tasksDigest": "06fb6734006ed73f8040ec175d7fcc6cb04363e73289b650b2afd1d81149f9ee",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
