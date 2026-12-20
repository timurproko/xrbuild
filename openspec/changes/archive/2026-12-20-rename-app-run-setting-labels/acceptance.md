# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Run control is labeled Camera and its saved selection remains intact.
- The first collapsed tabs identify the Runtime and Application cards.
- The first expanded section in each card has no General subheading.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "rename-app-run-setting-labels",
  "sourcePr": 302,
  "archive": "openspec/changes/archive/2026-12-20-rename-app-run-setting-labels/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-rename-app-run-setting-labels/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "bdca4fe4ece431de585bfb485c5a887ad7dfe6ae",
  "acceptanceScenarios": [
    "The Run control is labeled Camera and its saved selection remains intact.",
    "The first collapsed tabs identify the Runtime and Application cards.",
    "The first expanded section in each card has no General subheading."
  ],
  "archiveDigest": "a9c8f7c37b42cd59f7217231f852dea57609b0eeb2e8239183ac7a210d6c4ac4",
  "specDigest": "fb51815c806d9590c3e6e945acdacd5c2a967d70a7eb1bd6552562760ed56f31",
  "tasksDigest": "08cb1b110465a1266211ab4afeef30b841d66ba58461c69b7e171b0e388f1c0c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
