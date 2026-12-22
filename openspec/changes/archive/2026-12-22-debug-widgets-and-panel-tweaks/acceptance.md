# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- At Opacity 32 the overlay cards and a Camera widget's empty image area are translucent while the toolbar stays solid.
- At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.
- The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.
- With no app running, every widget number and the Apps and Hands fps badges read --.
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
  "specBaseSha": "ae7357405a5bcd1c818d9ca7987f749136b85707",
  "acceptanceScenarios": [
    "At Opacity 32 the overlay cards and a Camera widget's empty image area are translucent while the toolbar stays solid.",
    "At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.",
    "The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.",
    "With no app running, every widget number and the Apps and Hands fps badges read --.",
    "The Custom dot is the accent blue on the Apps, Hands and Debug pages.",
    "While the panel reloads, the spinner is centered where the Update dot was and Reloading... starts where Update did.",
    "With no app running, the Hands chip reads TensorRT or CUDA for the selected backend."
  ],
  "archiveDigest": "e7b2f504545bb3d8bab70c7ac233f903931d740835e945ee87e2913cebc5f589",
  "specDigest": "632a0a866b4c7aed438c4fec1a9cd0e3f66bf4819eddd5cb1da9f713e4b05afe",
  "tasksDigest": "254f58f8a5794bd6b4d274f67effde8dc42ae4aa0c12acde3bdc8fba1a66981f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
