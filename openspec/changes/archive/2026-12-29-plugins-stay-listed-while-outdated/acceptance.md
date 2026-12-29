# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Headset, WebXR and Station stay listed with platforms and settings while components are out of date or rebuilding.
- A failed or cancelled rebuild leaves the last complete verified copy in use for listing and loading.
- A complete replacement takes over in one step and one broken plugin never removes the others.
- Build and Publish still refuse outdated code and wait for or start a rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "plugins-stay-listed-while-outdated",
  "sourcePr": 621,
  "archive": "openspec/changes/archive/2026-12-29-plugins-stay-listed-while-outdated/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-plugins-stay-listed-while-outdated/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "576b490de8410752f47266844c43e6f4ae5beeaa",
  "acceptanceScenarios": [
    "Headset, WebXR and Station stay listed with platforms and settings while components are out of date or rebuilding.",
    "A failed or cancelled rebuild leaves the last complete verified copy in use for listing and loading.",
    "A complete replacement takes over in one step and one broken plugin never removes the others.",
    "Build and Publish still refuse outdated code and wait for or start a rebuild."
  ],
  "archiveDigest": "c6ca34b6bdaf8a5ac016b1f2bc49af0c12f5e85c397def2e25a1d1a96cde148d",
  "specDigest": "a1bc73f4b072ccf201088cb6a01c7a6e6b860baae164b9cafdca92f7b613ef87",
  "tasksDigest": "5112e094fd3ad08d7a6068741b77d67574e76aeecc4f075a4164e564a7179427",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": [
    "Not yet covered through the real routes: completed automatic cold and warm recovery, a ready restart deferred by activity and rechecked at admission, public platform, settings and status values across a swap commit, real Build, Publish and Run admission, a failed swap followed by a rescan, and a Headset read in flight during a swap."
  ]
}
```
