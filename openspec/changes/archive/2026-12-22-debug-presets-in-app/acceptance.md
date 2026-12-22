# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With only Performance chosen for an app, the running app's Preset list offers Performance alone.
- An app's Debug settings label the preset field Presets.
- Choosing another preset in the app fades the old cards out and the new ones in under the same toolbar.
- The show or hide shortcut fades the overlay, and with reduced motion every overlay change is immediate.
- At Opacity 0 the toolbar has no background and every overlay text is white, with state colors kept.
- A Hands layer card's chevron, title, grip, color, switch and remove share one row, with long titles cut by an ellipsis.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-presets-in-app",
  "sourcePr": 394,
  "archive": "openspec/changes/archive/2026-12-22-debug-presets-in-app/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-debug-presets-in-app/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "493f27f7ff74654c9f67c82da8c68116d83f983f",
  "acceptanceScenarios": [
    "With only Performance chosen for an app, the running app's Preset list offers Performance alone.",
    "An app's Debug settings label the preset field Presets.",
    "Choosing another preset in the app fades the old cards out and the new ones in under the same toolbar.",
    "The show or hide shortcut fades the overlay, and with reduced motion every overlay change is immediate.",
    "At Opacity 0 the toolbar has no background and every overlay text is white, with state colors kept.",
    "A Hands layer card's chevron, title, grip, color, switch and remove share one row, with long titles cut by an ellipsis."
  ],
  "archiveDigest": "16433bc1d3cfcf70b0801fc4130e75ffb4de98881e54d8b1f971c7e8e188dbf0",
  "specDigest": "8dbd82d6808d6615602fe6e1de78537b04e1a0515e9ead51ce43b7c218c71be9",
  "tasksDigest": "b6959440979aac132ce72abae607b44376c1b875aa654af873e263f02d35017e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
