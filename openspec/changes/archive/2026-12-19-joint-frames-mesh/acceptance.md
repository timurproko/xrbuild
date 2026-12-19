# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A plugin that declares joint-frames-v1 receives 21 unit quaternions per hand.
- A plugin that does not declare joint-frames-v1 receives nothing new.
- Frames come from the layer chain's final output and never name a layer.
- A left and a right hand agree on a straight finger's knuckle frame.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "joint-frames-mesh",
  "sourcePr": 260,
  "archive": "openspec/changes/archive/2026-12-19-joint-frames-mesh/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-joint-frames-mesh/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "4507ef0a3df31fa9598c4e5720e36bf24117eb05",
  "acceptanceScenarios": [
    "A plugin that declares joint-frames-v1 receives 21 unit quaternions per hand.",
    "A plugin that does not declare joint-frames-v1 receives nothing new.",
    "Frames come from the layer chain's final output and never name a layer.",
    "A left and a right hand agree on a straight finger's knuckle frame."
  ],
  "archiveDigest": "3c43ce0e2133a9908b87b9353a362b5eb0dde123ba92161d602b1794cb7b4384",
  "specDigest": "27d3ab2f81ebdfd65d1c06f68b0482bc82a5b6dfa86385f03d1e07877d9b7cea",
  "tasksDigest": "0eee2a41f1f415f845e3db48dfe546689dcb8eedb94debe2d7d701c379fe8316",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
