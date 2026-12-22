# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- At Opacity 32 the toolbar, the overlay cards and a Camera widget's empty image area are translucent, while the toolbar's dropdowns and number field stay solid.
- At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.
- The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.
- With no app running, every widget number and the Apps and Hands fps badges read --, the badges' in their fps label's grey.
- With an app running at 59.94 fps and hands at 28.2 fps, the header badges read 60 and 28.
- The Custom dot is the accent blue on the Apps, Hands and Debug pages.
- While the panel reloads, the spinner is centered where the Update dot was and Reloading... starts where Update did.
- With no app running, the Hands chip reads TensorRT or CUDA for the selected backend.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-widgets-and-panel-tweaks",
  "sourcePr": 405,
  "archive": "openspec/changes/archive/2026-12-22-debug-widgets-and-panel-tweaks/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-debug-widgets-and-panel-tweaks/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "0a8682ab472cb0559126c78c6b4357ee004353fd",
  "acceptanceScenarios": [
    "At Opacity 32 the toolbar, the overlay cards and a Camera widget's empty image area are translucent, while the toolbar's dropdowns and number field stay solid.",
    "At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.",
    "The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.",
    "With no app running, every widget number and the Apps and Hands fps badges read --, the badges' in their fps label's grey.",
    "With an app running at 59.94 fps and hands at 28.2 fps, the header badges read 60 and 28.",
    "The Custom dot is the accent blue on the Apps, Hands and Debug pages.",
    "While the panel reloads, the spinner is centered where the Update dot was and Reloading... starts where Update did.",
    "With no app running, the Hands chip reads TensorRT or CUDA for the selected backend."
  ],
  "archiveDigest": "f64257cc1659130b27120dac8dead49ecfbc8d444f8f48ec5653265fa903c808",
  "specDigest": "e2c9312605df214f9f59c00ddfb017986ebb9a7cc58f84535184fa7add0a6dc7",
  "tasksDigest": "17f8d13e102e304f76e4ea9d8dcbc18abd19e0f473c0d0ecc472c975c988a1ca",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
