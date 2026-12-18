# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The core manifest selects own-file agent commits for authorized live folders and batching for eligible independent small changes.
- App default folders and project skills retain their empty shared defaults.
- The default-branch Delivery caller forwards both auto-merge events and repository auto-merge is disabled for a serialized manual merge.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "opt-in-core-delivery-policy",
  "sourcePr": 237,
  "archive": "openspec/changes/archive/2026-12-18-opt-in-core-delivery-policy/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-opt-in-core-delivery-policy/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "03897161498a7236d75f67c145264669217af4e3",
  "acceptanceScenarios": [
    "The core manifest selects own-file agent commits for authorized live folders and batching for eligible independent small changes.",
    "App default folders and project skills retain their empty shared defaults.",
    "The default-branch Delivery caller forwards both auto-merge events and repository auto-merge is disabled for a serialized manual merge."
  ],
  "archiveDigest": "21bfcdd61f7cad35db8f662630f56b5f8c648e90dc13db17552afae1ac32c14f",
  "specDigest": "bf0e0bcd48a051d1d55e1c43f56ed6240527de9becebcc8ef6b003dc8cdb1d20",
  "tasksDigest": "5a3512a1e20e903ac08ee14096c64c8ed72774fc6d3c7d1e7e8a5f20b60a1c7e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
