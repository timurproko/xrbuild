# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A headset photo is a stereo still whose viewer offers Left, Right and Compare and says App scene only.
- When the app cannot give two eyes, the photo is still taken as the single system photo, labelled Mono with the case, and carries no Stereo mark.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-stereo-photos",
  "sourcePr": 741,
  "archive": "openspec/changes/archive/2026-12-31-headset-stereo-photos/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-headset-stereo-photos/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "bf4a9a9264d235274fbf8097313926ece2e9de4c",
  "acceptanceScenarios": [
    "A headset photo is a stereo still whose viewer offers Left, Right and Compare and says App scene only.",
    "When the app cannot give two eyes, the photo is still taken as the single system photo, labelled Mono with the case, and carries no Stereo mark."
  ],
  "archiveDigest": "d1115bb368cfa1d06d02d1bda83cadb3c2db3d79577aee31dd7c7ab1913872ca",
  "specDigest": "0d2c5610db191f64fdd77767dd89e95fc932f4c6d6ce9a35fda173bc6dee9cfe",
  "tasksDigest": "efb27115e298d420f5c014f3e770692336c59ff47be8ed379319b86753aed91e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
