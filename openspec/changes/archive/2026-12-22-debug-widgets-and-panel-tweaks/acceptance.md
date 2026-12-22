# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- At Opacity 32 the overlay cards and a Camera widget's empty image area are translucent while the toolbar stays solid.
- At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.
- The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.
- With no app running, every widget number and the Apps and Hands fps badges read --.
- The Custom dot is the accent blue on the Apps, Hands and Debug pages.
- While the panel reloads, the spinner is centered where the Update dot was and Reloading... starts where Update did.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-widgets-and-panel-tweaks",
  "sourcePr": 405,
  "archive": "openspec/changes/archive/2026-12-22-debug-widgets-and-panel-tweaks/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-debug-widgets-and-panel-tweaks/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "98ab6e1cb56bf72ca048cda6aee65b16516b94ff",
  "acceptanceScenarios": [
    "At Opacity 32 the overlay cards and a Camera widget's empty image area are translucent while the toolbar stays solid.",
    "At Opacity 0 every widget text is white and fully shown, including Camera labels and a widget waiting for readings.",
    "The FPS widget shows five reading rows, label left and value right, at the Session widget's text size.",
    "With no app running, every widget number and the Apps and Hands fps badges read --.",
    "The Custom dot is the accent blue on the Apps, Hands and Debug pages.",
    "While the panel reloads, the spinner is centered where the Update dot was and Reloading... starts where Update did."
  ],
  "archiveDigest": "a938dd6ded2f58bb0b5678ea7e13c93990146dacfb5b2750802f65e654253896",
  "specDigest": "c071d361465b929764bdb635d0a732444742ed2adad6ec7187e132fa21ceb499",
  "tasksDigest": "c85049ca6fa3781fe52342f73be1b391f6031f3d94c513e013222e9e0cf006d4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
