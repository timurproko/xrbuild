# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The host publishes core.machine once a second only while watched, with CPU, GPU, memory and video memory and totals.
- An unreadable machine counter is omitted and logged once; the other values keep updating.
- The host publishes core.system once after start and again on a 2D/3D switch, replayed to later watchers.
- The SDK publishes core.renderer with draw calls and triangles summed over both eye passes, never changing renderer settings.
- With automatic counter reset turned off by the app, core.renderer reports per-frame differences.
- The machine card shows four meters with totals, unavailable fields and a shared history in light and dark themes.
- Reset to defaults gives Performance frame, session, machine, renderer and system; saved presets keep their cards.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-machine-renderer",
  "sourcePr": 86,
  "archive": "openspec/changes/archive/2026-11-29-debug-machine-renderer/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-debug-machine-renderer/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "8f04820b931f3b75e217f3a18901c0eba5d1b8ad",
  "acceptanceScenarios": [
    "The host publishes core.machine once a second only while watched, with CPU, GPU, memory and video memory and totals.",
    "An unreadable machine counter is omitted and logged once; the other values keep updating.",
    "The host publishes core.system once after start and again on a 2D/3D switch, replayed to later watchers.",
    "The SDK publishes core.renderer with draw calls and triangles summed over both eye passes, never changing renderer settings.",
    "With automatic counter reset turned off by the app, core.renderer reports per-frame differences.",
    "The machine card shows four meters with totals, unavailable fields and a shared history in light and dark themes.",
    "Reset to defaults gives Performance frame, session, machine, renderer and system; saved presets keep their cards."
  ],
  "archiveDigest": "c13dc5ce865bc0c9eabbccf1a35cb584ee4b01a81dcc7dda242230bdadff9139",
  "specDigest": "8f6c2504cb22436fcf05f6236fbf985ac354d6238d414d6c798751eff76b6cd3",
  "tasksDigest": "4be68073b86b4fed48b52dd6cf1d03a47c515da3e1e1cc8f2d4ca3fe13e8b68f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
