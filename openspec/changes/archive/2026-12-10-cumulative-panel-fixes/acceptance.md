# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A development snapshot relaunched after source plugin edits runs the new plugin code and keeps its own settings.
- Prepared runtime generations copied into a snapshot keep every file, including lock-named ones.
- After a successful Update that needs a restart, no dialog appears and the panel restarts once it is idle.
- A finished Update dialog shows Restart as its only button whenever a restart is still needed.
- Pressing Install never shows a second Install button while the setup plan is read.
- Saving plugin settings at their defaults writes nothing for those fields.
- The library version the last run loaded shows after the tracker setting's dropdown and in the app's Hands section.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "cumulative-panel-fixes",
  "sourcePr": 176,
  "archive": "openspec/changes/archive/2026-12-10-cumulative-panel-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-10-cumulative-panel-fixes/acceptance.md",
  "finalizedDate": "2026-12-10",
  "specBaseSha": "634d5c192ebdf4326a3662ddda1e03c57f4f9558",
  "acceptanceScenarios": [
    "A development snapshot relaunched after source plugin edits runs the new plugin code and keeps its own settings.",
    "Prepared runtime generations copied into a snapshot keep every file, including lock-named ones.",
    "After a successful Update that needs a restart, no dialog appears and the panel restarts once it is idle.",
    "A finished Update dialog shows Restart as its only button whenever a restart is still needed.",
    "Pressing Install never shows a second Install button while the setup plan is read.",
    "Saving plugin settings at their defaults writes nothing for those fields.",
    "The library version the last run loaded shows after the tracker setting's dropdown and in the app's Hands section."
  ],
  "archiveDigest": "ae81f10061b869f447f8999a509982add9e7f9d10c55f4d983e6509d4bcc57a4",
  "specDigest": "96ade42865bb0ca0701eb75c3e61c41d144db702b3394a24f65b5a7c21d34543",
  "tasksDigest": "6678442c17f5b0a326f231a689f3583943f4d2bfb0d8c1e9093a0860e89b3b19",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
