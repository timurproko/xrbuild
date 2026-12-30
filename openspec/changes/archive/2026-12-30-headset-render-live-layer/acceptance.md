# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Render scale change during a headset session draws the next frames at the new layer size in the same session.
- Anti-aliasing Off and On during a session give layers without and with multisampling on projection and base layers.
- The reference space, Foveation and the app's session start listeners stay unchanged when the layer is made again.
- During a Headset run only the changed Render control shows Refreshing, and the run's values are never saved.
- The Headset Render variants log names the layer reported after each change and how many changes reached the layer.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-render-live-layer",
  "sourcePr": 689,
  "archive": "openspec/changes/archive/2026-12-30-headset-render-live-layer/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-headset-render-live-layer/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "79e14d0a32f9fb855f06b81d4fc83c9b4c68c697",
  "acceptanceScenarios": [
    "A Render scale change during a headset session draws the next frames at the new layer size in the same session.",
    "Anti-aliasing Off and On during a session give layers without and with multisampling on projection and base layers.",
    "The reference space, Foveation and the app's session start listeners stay unchanged when the layer is made again.",
    "During a Headset run only the changed Render control shows Refreshing, and the run's values are never saved.",
    "The Headset Render variants log names the layer reported after each change and how many changes reached the layer."
  ],
  "archiveDigest": "b65ee346109229e18c28d0b8d5c066d0308f224f78724227cb9b909d4c12be4f",
  "specDigest": "80fdc2360102d01e6a6bddf5c99ec9d8218a1cd16ac9d9e9e7df8db3aee860b9",
  "tasksDigest": "caa57761ca256d0cb59338efc018ea24f857e0acb0ff484c8d0ff31008a5bdcd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
