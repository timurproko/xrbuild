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
  "specBaseSha": "b79f8cecec3df7297db1b00d61d6fd6b1e406440",
  "acceptanceScenarios": [
    "Headset, WebXR and Station stay listed with platforms and settings while components are out of date or rebuilding.",
    "A failed or cancelled rebuild leaves the last complete verified copy in use for listing and loading.",
    "A complete replacement takes over in one step and one broken plugin never removes the others.",
    "Build and Publish still refuse outdated code and wait for or start a rebuild."
  ],
  "archiveDigest": "ec50bcd90461ed98974425a71f6c4bb4d018ccadc2f2c9c074a2a1a3653e9e97",
  "specDigest": "18be76ca94431f0f086eb0fd373c155bf8cd3682faad57934bc9f85a21bf0abf",
  "tasksDigest": "8e3b4ca3f16eb3d1c8997298c19ba0273c2b359ac63d8774277a67a7ce8b40a1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": [
    "Not proven: a delayed device read across a real Headset packager swap that reuses a Wi-Fi address with another session, and a public platform read that spans a swap commit with distinct status values.",
    "Not covered: the Wi-Fi transport session and the real Headset packager plugin, whose runtime callback the device poll test stands in for."
  ]
}
```
