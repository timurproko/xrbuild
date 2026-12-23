# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Fullscreen and Camera share the column under Display and wrap without clipping the mode text when narrow
- Overlay and Close button share the column beside Presets, and an app's Sound effects and Ambient sound share the column beside Master volume
- The Adaptive FPS steppers keep a third of the column each and wrap the third under the first when the column is too narrow
- Four switches in a row make two pairs, and a lone switch keeps its column

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "compact-fields",
  "sourcePr": 423,
  "archive": "openspec/changes/archive/2026-12-23-compact-fields/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-compact-fields/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "971ac0d5a01cc2309ddd990f0371ee215c214c73",
  "acceptanceScenarios": [
    "Fullscreen and Camera share the column under Display and wrap without clipping the mode text when narrow",
    "Overlay and Close button share the column beside Presets, and an app's Sound effects and Ambient sound share the column beside Master volume",
    "The Adaptive FPS steppers keep a third of the column each and wrap the third under the first when the column is too narrow",
    "Four switches in a row make two pairs, and a lone switch keeps its column"
  ],
  "archiveDigest": "36bda72baff26eb5e97c179b496985bd253b7da994b2564181d7351901ecbc15",
  "specDigest": "479623a4578d98fb14ad7b4cc3c15f4fa3d454f568abb4dd45e76b1adc44985e",
  "tasksDigest": "de0fbec211e15c22a012dbdfa2baca929efecbf9a839afe51437f5e7658e7c24",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
