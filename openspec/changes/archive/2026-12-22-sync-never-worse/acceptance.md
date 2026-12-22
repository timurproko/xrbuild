# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Sync on with a proxy tracker tracks at least as fast as Sync off in the three tunings tested.
- A Tracking value above 58 fps is reached at 58 fps, so a steady 58.5 fps tracker triggers no cut.
- A cut or following mode that ends below the full-rate baseline is undone by the host.
- The Render and Tracking tooltips say Render is a floor and Tracking is where Sync acts.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "sync-never-worse",
  "sourcePr": 400,
  "archive": "openspec/changes/archive/2026-12-22-sync-never-worse/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-sync-never-worse/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "549dad34dbdf53c7494b7aa7e615271e7460e93e",
  "acceptanceScenarios": [
    "Sync on with a proxy tracker tracks at least as fast as Sync off in the three tunings tested.",
    "A Tracking value above 58 fps is reached at 58 fps, so a steady 58.5 fps tracker triggers no cut.",
    "A cut or following mode that ends below the full-rate baseline is undone by the host.",
    "The Render and Tracking tooltips say Render is a floor and Tracking is where Sync acts."
  ],
  "archiveDigest": "76ce4aac4fd32db5f89852fa8654c371bb704a81960e181375b62b41845ad878",
  "specDigest": "09179b59e13feae9e03b367873cb94a7924f8e314de13cacab444d0948661eb7",
  "tasksDigest": "074b1bd1240a4415bca76fbe1ae1ab7715c1f19ff51e7ab0a0b8727c118ab050",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
