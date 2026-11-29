# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The primary menu offers Debug at /debug/ only while the Debug plugin is enabled.
- The host keeps the newest declaration and value per debug topic and forwards values only to clients watching them.
- Nothing samples or sends frame statistics, session values or camera images while no client watches those topics.
- The frame card shows fps, frame time, average and the 1% and 0.1% lows of the last 1024 frames, coloured by thresholds.
- Debug presets live in config/plugins/debug/presets.json with Performance, Cameras and Everything defaults and atomic saves.
- The board adds, removes and reorders cards, and the library lists cards by source with reasons when unavailable.
- Each app picks the default, a preset or None, and its page shows that preset live in place of Analytics and Cameras.
- Graph, bars and meter charts come from packages/charts, served at /charts/ and usable without the Debug plugin.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-module",
  "sourcePr": 84,
  "archive": "openspec/changes/archive/2026-11-28-debug-module/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-28-debug-module/acceptance.md",
  "finalizedDate": "2026-11-28",
  "specBaseSha": "c921fcafbb03c02e8ca11d486e2c528194c259b6",
  "acceptanceScenarios": [
    "The primary menu offers Debug at /debug/ only while the Debug plugin is enabled.",
    "The host keeps the newest declaration and value per debug topic and forwards values only to clients watching them.",
    "Nothing samples or sends frame statistics, session values or camera images while no client watches those topics.",
    "The frame card shows fps, frame time, average and the 1% and 0.1% lows of the last 1024 frames, coloured by thresholds.",
    "Debug presets live in config/plugins/debug/presets.json with Performance, Cameras and Everything defaults and atomic saves.",
    "The board adds, removes and reorders cards, and the library lists cards by source with reasons when unavailable.",
    "Each app picks the default, a preset or None, and its page shows that preset live in place of Analytics and Cameras.",
    "Graph, bars and meter charts come from packages/charts, served at /charts/ and usable without the Debug plugin."
  ],
  "archiveDigest": "2c3ad263dc8898c728e8abfb8cdb2ebaa42251a2705f7b2d911d0f3adbf5f436",
  "specDigest": "4ad1b9e26d7b775ee71ca41be653362217581287ad4a306002eb1a16af5248f6",
  "tasksDigest": "b65a667571f14d4d89eaeb1d9372150d64a70b7551f2fba2ed0052a50aa41f7e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
