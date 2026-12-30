# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Hand appearance runs both parts in a workspace with no Hands presets, using the default hands, and logs the name Default.
- With presets listed and none chosen for the app, the run uses the first listed preset and logs its name.
- An app's saved Headset Hands preset is kept for the run, and no other preset is substituted.
- The preset's name stays in the local log; the shareable report keeps only its hashed identity.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "handlook-uses-app-hands-preset",
  "sourcePr": 681,
  "archive": "openspec/changes/archive/2026-12-30-handlook-uses-app-hands-preset/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-handlook-uses-app-hands-preset/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "7118e1546a589af8e6823ad8477c8bfa4a362efa",
  "acceptanceScenarios": [
    "Hand appearance runs both parts in a workspace with no Hands presets, using the default hands, and logs the name Default.",
    "With presets listed and none chosen for the app, the run uses the first listed preset and logs its name.",
    "An app's saved Headset Hands preset is kept for the run, and no other preset is substituted.",
    "The preset's name stays in the local log; the shareable report keeps only its hashed identity."
  ],
  "archiveDigest": "c83020859d3b401f43719624da7cc6a3edd4b75f2f68675991e0430d280ef1a1",
  "specDigest": "e4ebd30402ff6522f2ff088c9976cd4e92467c0cd3e382b032f5e03db85e1647",
  "tasksDigest": "2f8dcd6066ad63c4ec576231dedbe36ed2bd6aad614d962878bdd8052bdf1ca3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
