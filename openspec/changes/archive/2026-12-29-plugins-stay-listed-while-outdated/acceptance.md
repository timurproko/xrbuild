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
  "specBaseSha": "5e96ff63038e30c95ba073f2688433cafc07f72a",
  "acceptanceScenarios": [
    "Headset, WebXR and Station stay listed with platforms and settings while components are out of date or rebuilding.",
    "A failed or cancelled rebuild leaves the last complete verified copy in use for listing and loading.",
    "A complete replacement takes over in one step and one broken plugin never removes the others.",
    "Build and Publish still refuse outdated code and wait for or start a rebuild."
  ],
  "archiveDigest": "278e612fa7b3fbba4c27fd3d0818458e76b8ed38541a0ee9233ad5da5feaeb70",
  "specDigest": "47961f13d467e9afb9179fa996897e1495e0a6a8cdfebfc164454341eda4ca7e",
  "tasksDigest": "2cbb45bc765104882835b23f07c11b9f327bee6adf4f36ffef20bd72738b9b71",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": [
    "Not proven: a delayed device read across a real Headset packager swap that reuses a Wi-Fi address with another session, and a public platform read that spans a swap commit with distinct status values.",
    "Not covered: the Wi-Fi transport session and the real Headset packager plugin, whose runtime callback the device poll test stands in for."
  ]
}
```
