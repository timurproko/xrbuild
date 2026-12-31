# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A headset photo is a stereo still whose viewer offers Left, Right and Compare and says App scene only.
- A frame that gives the same view for both eyes saves nothing and tells the person why.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-stereo-photos",
  "sourcePr": 741,
  "archive": "openspec/changes/archive/2026-12-31-headset-stereo-photos/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-headset-stereo-photos/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "54439b9a1367da6b0446bf2c405f6b787f5f9b06",
  "acceptanceScenarios": [
    "A headset photo is a stereo still whose viewer offers Left, Right and Compare and says App scene only.",
    "A frame that gives the same view for both eyes saves nothing and tells the person why."
  ],
  "archiveDigest": "5b53e9628e6add99144b0d7768b72bcdeb1f460d5f365ba6cd5425207ca166ea",
  "specDigest": "bb4806f9dcf8b8790f0e38ec1a530651242030683f49c3e6cdc8b06b99541f04",
  "tasksDigest": "3ad4fbf5d7b54ed58cdeb5c9df007ebbd3681bc49d45c49b9129199149f10cb5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
