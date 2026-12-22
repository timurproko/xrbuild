# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Debug page's Overlay tab shows Bar position after Position, reading Top in a workspace saved before it existed.
- Choosing Bottom saves it with the other shared overlay options, and apps showing Performance, Cameras or both get it.
- With Bottom, an app's toolbar ends 8 px above the bottom edge of a 1280 by 720 output, and bottom cards end 16 px above it.
- With Bottom, the toolbar's Position list opens upward inside the output, and cards moved to the top start 8 px below the top edge.
- In 3D, with or without a mouse that spans the panel, both eyes show the toolbar at their bottom edge.
- Presets and package debug configs refuse a toolbar edge other than top or bottom.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-overlay-bar-position",
  "sourcePr": 417,
  "archive": "openspec/changes/archive/2026-12-22-debug-overlay-bar-position/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-debug-overlay-bar-position/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "0a8682ab472cb0559126c78c6b4357ee004353fd",
  "acceptanceScenarios": [
    "The Debug page's Overlay tab shows Bar position after Position, reading Top in a workspace saved before it existed.",
    "Choosing Bottom saves it with the other shared overlay options, and apps showing Performance, Cameras or both get it.",
    "With Bottom, an app's toolbar ends 8 px above the bottom edge of a 1280 by 720 output, and bottom cards end 16 px above it.",
    "With Bottom, the toolbar's Position list opens upward inside the output, and cards moved to the top start 8 px below the top edge.",
    "In 3D, with or without a mouse that spans the panel, both eyes show the toolbar at their bottom edge.",
    "Presets and package debug configs refuse a toolbar edge other than top or bottom."
  ],
  "archiveDigest": "25aca5b6375fed7fd2617b907c468a840cf6761c3e77f7745efe5d3497f4b56d",
  "specDigest": "2be3c57b756a00a39b3f534c23f2e672e4ee6955e685df12ed26a6e2c50cf2ed",
  "tasksDigest": "585976245bf1917476f93b6eb755bfe95ac07ec5bca639d9568cbcf94badd740",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
