# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.
- The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed.
- With a slow preset request, clicking the disabled Hands Presets icon opens nothing. Once the list arrives, the next click opens the loaded menu.
- Opening Anti-aliasing shows Off, Auto, MSAA 2x, MSAA 4x, MSAA 8x, FXAA and SMAA, in that order. Ambient Occlusion stays Off, Half and Full.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "polish-panel-titles-and-reload-status",
  "sourcePr": 334,
  "archive": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-polish-panel-titles-and-reload-status/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "72f815227f1bed38f3b305dd4959b4db60a35518",
  "acceptanceScenarios": [
    "Expanding with Hands first puts Hands in the card title and labels Runtime above its own fields.",
    "The status bar shows Reloading during the handoff but never shows a Restart badge. More offers manual Restart only when needed.",
    "With a slow preset request, clicking the disabled Hands Presets icon opens nothing. Once the list arrives, the next click opens the loaded menu.",
    "Opening Anti-aliasing shows Off, Auto, MSAA 2x, MSAA 4x, MSAA 8x, FXAA and SMAA, in that order. Ambient Occlusion stays Off, Half and Full."
  ],
  "archiveDigest": "6b37e4764c44add5cedfaab53eb115b2ef8a2eeeb5e661aed64c0f8c225679e3",
  "specDigest": "dece857f1505c7dcafaddbcc6135702a610d6031125996c3a02874199982b5ee",
  "tasksDigest": "b1df0d0a2b07908ded5ecca2f79d4641103abdbac90a9c17051e15eb999f95c0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
