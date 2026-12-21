# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.
- The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed.
- With a slow preset request, clicking the disabled Hands Presets icon opens nothing. Once the list arrives, the next click opens the loaded menu.
- Opening Anti-aliasing shows Off, Auto, MSAA 2x, MSAA 4x, MSAA 8x, FXAA and SMAA, in that order. Ambient Occlusion stays Off, Half and Full.
- On Build, Embedded sits on the Platform row’s right edge, matching Dev server on Run.
- Render shows Off, Off and 100% when the app provides none of those values. Saved or reported values still take precedence.
- The expanded app settings card shows App, and the compact app settings tab remains App.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "polish-panel-titles-and-reload-status",
  "sourcePr": 334,
  "archive": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "5a289801b45a646b7dbde216cf9ec56dc2e10026",
  "acceptanceScenarios": [
    "Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.",
    "The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed.",
    "With a slow preset request, clicking the disabled Hands Presets icon opens nothing. Once the list arrives, the next click opens the loaded menu.",
    "Opening Anti-aliasing shows Off, Auto, MSAA 2x, MSAA 4x, MSAA 8x, FXAA and SMAA, in that order. Ambient Occlusion stays Off, Half and Full.",
    "On Build, Embedded sits on the Platform row’s right edge, matching Dev server on Run.",
    "Render shows Off, Off and 100% when the app provides none of those values. Saved or reported values still take precedence.",
    "The expanded app settings card shows App, and the compact app settings tab remains App."
  ],
  "archiveDigest": "31daa6bff72c537299f60780f5ae1f66abfa1f899ff2732c00aa1e9c1c559baa",
  "specDigest": "418d9822557851946733b596f0b30539c604e7a8954cfa9469f643fbee43f607",
  "tasksDigest": "2bdca659c232b23128f2dc4f766ad3764735af3a090e0b217f61760f49b39eee",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
