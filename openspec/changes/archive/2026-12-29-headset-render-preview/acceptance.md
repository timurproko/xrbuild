# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Headset Render tab shows a live eye preview in a second column that follows each choice before it is saved.
- Moving Foveation from 0 to 1 coarsens the preview's edges and leaves its centre unchanged.
- Render scale moves a dashed outline and never changes the picture's detail.
- Pressing the preview shows Foveation 0 until release.
- Where the headset browser cannot change foveation, the preview stays drawn with no coarser edges.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-render-preview",
  "sourcePr": 628,
  "archive": "openspec/changes/archive/2026-12-29-headset-render-preview/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-headset-render-preview/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "b634633690564e76565fc996844016761a8efd73",
  "acceptanceScenarios": [
    "The Headset Render tab shows a live eye preview in a second column that follows each choice before it is saved.",
    "Moving Foveation from 0 to 1 coarsens the preview's edges and leaves its centre unchanged.",
    "Render scale moves a dashed outline and never changes the picture's detail.",
    "Pressing the preview shows Foveation 0 until release.",
    "Where the headset browser cannot change foveation, the preview stays drawn with no coarser edges."
  ],
  "archiveDigest": "02de1c0fa747fac619e1c68e959fbbec134425ac3277730900cf8a593c69887a",
  "specDigest": "fca46ad06c7926f5c4df00f2affa24527f7a906982e27fc30f1959a9c4c99df2",
  "tasksDigest": "288f8cf385857985d5fd562eae750f2879ca09be7564d440aa26cca36dcefd78",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
